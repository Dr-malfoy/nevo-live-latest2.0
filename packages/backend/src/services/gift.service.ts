import mongoose from 'mongoose';
import crypto from 'crypto';
import { Gift, GiftCategory, GiftEconomyConfig, LuckyPayout, PkBattle, Room, User, Transaction, PlatformWallet, Agency, LiveStream } from '../models';
import { AppError } from '../middleware/errorHandler';
import { getIO } from '../socket';
import { notificationService } from './notification.service';
import { calculateWealthLevel, calculateLiveLevel } from '../utils/userLevels';
import {
  getAgencyCommissionByLevel,
  getCurrentMonthCycle,
  getAgencyCommissionByMonthlyCoins,
} from '../utils/agencyTiers';
import { calculateAgencyLevel } from './agency.service';
import { referralService } from './referral.service';
import { calculateRevenueSplit } from './revenueSplit.service';
import { ensureGiftEconomySeeded } from './giftMigration.service';
import { luckyGiftService, type LuckyEvaluationResult } from './luckyGift.service';
import { roomFeedService } from './roomFeed.service';
import { roomOverlayService } from './roomOverlay.service';

export interface SendGiftOptions {
  idempotencyKey?: string;
  roomType?: 'live' | 'party' | 'pk' | 'other';
  roomId?: string;
  pkBattleId?: string;
  comboCount?: number;
}

const inFlightGiftKeys = new Set<string>();

export const giftService = {
  async listActiveGifts() {
    return Gift.find({ isActive: true, deletedAt: null }).sort({ priceDiamonds: -1, order: 1, createdAt: -1 });
  },

  async getCatalog(): Promise<any> {
    await ensureGiftEconomySeeded();
    const [categories, gifts, economyConfig, globalLucky] = await Promise.all([
      GiftCategory.find({ isActive: true }).sort({ sortOrder: 1, createdAt: 1 }).lean(),
      Gift.find({ isActive: true, deletedAt: null })
        .populate('categoryId', 'slug name isLuckyCategory isActive')
        .sort({ priceDiamonds: -1, order: 1, createdAt: -1 })
        .lean(),
      GiftEconomyConfig.getConfig(),
      luckyGiftService.getGlobalConfig(),
    ]);

    return {
      categories,
      gifts: gifts.map((g: any) => ({ ...g, isNew: Boolean(g.isNewGift) })),
      quantityPresets: economyConfig.quantityPresets || [1, 10, 55, 99],
      maxComboBurst: economyConfig.maxComboBurst || 50,
      luckyEnabled: !globalLucky.killSwitch,
    };
  },

  async sendGift(
    senderId: string,
    receiverId: string,
    giftId: string,
    quantity: number = 1,
    /** §4.1 — which surface the gift came from, so income can split live vs party. */
    sourceType: 'live' | 'party' | 'call' | 'other' = 'other',
    options: SendGiftOptions = {}
  ): Promise<any> {
    const cleanIdemKey = options.idempotencyKey ? String(options.idempotencyKey).trim() : '';
    const scopedIdemKey = cleanIdemKey ? `gift:${senderId}:${cleanIdemKey}` : '';

    if (scopedIdemKey) {
      if (inFlightGiftKeys.has(scopedIdemKey)) {
        throw new AppError('Duplicate gift request in progress', 409);
      }
      const existingTx = await Transaction.findOne({ idempotencyKey: scopedIdemKey }).lean();
      if (existingTx) {
        const [senderDoc, receiverDoc, giftDoc, existingLucky] = await Promise.all([
          User.findById(senderId).select('coins diamonds').lean(),
          User.findById(receiverId).select('coins diamonds').lean(),
          Gift.findById(giftId).lean(),
          LuckyPayout.findOne({ idempotencyKey: scopedIdemKey }).lean(),
        ]);
        return {
          gift: giftDoc,
          quantity,
          totalCost: existingTx.amount,
          payCurrency: 'diamond',
          senderCoins: senderDoc?.coins ?? 0,
          senderDiamonds: senderDoc?.diamonds ?? 0,
          senderBalance: senderDoc?.coins ?? 0,
          receiverEarned: existingTx.split?.hostShare ?? 0,
          receiverCoins: receiverDoc?.coins ?? 0,
          receiverDiamonds: receiverDoc?.diamonds ?? 0,
          agencyEarned: existingTx.split?.agencyShare ?? 0,
          adminEarned: existingTx.split?.platformShare ?? 0,
          hostPercent: existingTx.split?.hostPercent ?? 70,
          agencyPercent: existingTx.split?.agencyPercent ?? 20,
          adminPercent: existingTx.split?.platformPercent ?? 10,
          split: existingTx.split,
          idempotentReplay: true,
          luckyWin: existingLucky
            ? {
                drops: existingLucky.drops,
                totalPayout: existingLucky.totalPayout,
                currency: existingLucky.payoutCurrency || 'diamond',
                isBigWin: existingLucky.isBigWin,
                jackpotHit: existingLucky.totalPayout >= 5000 || existingLucky.isBigWin,
              }
            : null,
        };
      }
      inFlightGiftKeys.add(scopedIdemKey);
    }

    try {
    const receiverObjId = mongoose.Types.ObjectId.isValid(receiverId) ? new mongoose.Types.ObjectId(receiverId) : receiverId;

    // Auto-detect if receiver is currently live hosting a live stream
    if (!sourceType || sourceType === 'other') {
      const activeStream = await LiveStream.findOne({
        hostId: { $in: [receiverObjId, receiverId] },
        status: 'live',
      }).select('_id').lean();
      if (activeStream) {
        sourceType = 'live';
      }
    }

    const gift = await Gift.findById(giftId);
    if (!gift || !gift.isActive || gift.deletedAt) throw new AppError('Gift not found', 404);

    const sender = await User.findById(senderId);
    if (!sender) throw new AppError('Sender not found', 404);

    const receiver = await User.findById(receiverId);
    if (!receiver) throw new AppError('Receiver not found', 404);

    const totalCost = gift.priceDiamonds * quantity;
    if ((sender.diamonds || 0) < totalCost) {
      throw new AppError('Insufficient diamonds to send gift', 400);
    }

    // Evaluate Lucky gift rules (kill switch, per-gift enabled, server RNG) BEFORE deducting
    let luckyEval: LuckyEvaluationResult | null = null;
    if (gift.isLucky) {
      luckyEval = await luckyGiftService.evaluateForSend({
        senderId,
        giftId: gift._id.toString(),
        totalCost,
        unitPrice: gift.priceDiamonds,
        quantity,
      });
    }

    const payCurrency: 'diamond' = 'diamond';

    // Atomic deduction from sender + Wealth EXP gain — prevents double-spend
    const updatedSender = await User.findOneAndUpdate(
      { _id: senderId, diamonds: { $gte: totalCost } },
      { $inc: { diamonds: -totalCost, wealthExp: totalCost } },
      { new: true }
    );
    if (!updatedSender) {
      throw new AppError('Insufficient diamonds to send gift', 400);
    }
    const oldSenderLevel = sender.level || Math.max(sender.wealthLevel || 1, sender.liveLevel || 1, 1);
    const senderNewWealthLevel = calculateWealthLevel(updatedSender.wealthExp || 0).level;
    const senderNewLevel = Math.max(senderNewWealthLevel, updatedSender.liveLevel || 1, 1);
    if (senderNewWealthLevel !== updatedSender.wealthLevel || senderNewLevel !== updatedSender.level) {
      await User.updateOne(
        { _id: senderId },
        { $set: { wealthLevel: senderNewWealthLevel, level: senderNewLevel } }
      );
      if (senderNewLevel > oldSenderLevel) {
        const lvlRoomType = options.roomType === 'live' || options.roomType === 'party' || options.roomType === 'pk'
          ? options.roomType
          : sourceType === 'live' || sourceType === 'party' ? sourceType : undefined;
        roomFeedService.announceLevelUp(sender.nickname, senderNewLevel, lvlRoomType, options.roomId).catch(() => {});
      }
    }
    sender.coins = updatedSender.coins;
    sender.diamonds = updatedSender.diamonds;
    sender.wealthExp = updatedSender.wealthExp;
    sender.wealthLevel = senderNewWealthLevel;
    sender.level = senderNewLevel;

    // Resolve agency & agent if receiver is associated with an agency
    let agency: any = null;
    let agentUser: any = null;

    if (receiver.agencyId) {
      agency = await Agency.findOne({ _id: receiver.agencyId, isBanned: { $ne: true } });
    }
    if (!agency) {
      agency = await Agency.findOne({ hosts: receiver._id, isBanned: { $ne: true } });
    }
    if (!agency) {
      agency = await Agency.findOne({ agentId: receiver._id, isBanned: { $ne: true } });
    }

    if (agency && agency.agentId) {
      agentUser = await User.findById(agency.agentId);
      // Auto-link agencyId on receiver and ensure receiver._id is in agency.hosts
      if (!receiver.agencyId) {
        await User.updateOne({ _id: receiver._id }, { $set: { agencyId: agency._id } });
        receiver.agencyId = agency._id;
      }
      if (agency.hosts && !agency.hosts.some((h: any) => h.toString() === receiver._id.toString())) {
        await Agency.updateOne({ _id: agency._id }, { $addToSet: { hosts: receiver._id } });
      }
      if (agentUser && !agentUser.isAgent) {
        await User.updateOne({ _id: agentUser._id }, { $set: { isAgent: true, role: 'agent' } });
        agentUser.isAgent = true;
      }
    }

    if (agency) {
      const currentCycle = getCurrentMonthCycle();
      if (agency.monthlyCommissionCycle !== currentCycle) {
        agency.monthlyCommissionCycle = currentCycle;
        agency.monthlyLiveGiftCoins = 0;
        agency.commission = 4;
        await Agency.updateOne(
          { _id: agency._id },
          { $set: { monthlyCommissionCycle: currentCycle, monthlyLiveGiftCoins: 0, commission: 4 } }
        );
      }
    }

    // Configurable integer-math revenue split (default Host 70%, Agency 20%, Platform 10%)
    // For Lucky gifts ONLY, host receives a flat 50 coins per gift unit (capped at totalCost).
    const economyConfig = await GiftEconomyConfig.getConfig();
    const splitResult = calculateRevenueSplit(totalCost, Boolean(agency && agentUser), economyConfig.revenueSplit);
    const hostCoins = gift.isLucky ? Math.min(totalCost, 50 * quantity) : splitResult.hostShare;
    const agencyCoins = splitResult.agencyShare;
    const adminCoins = gift.isLucky
      ? Math.max(0, totalCost - hostCoins - agencyCoins)
      : splitResult.platformShare;
    const agencyTier = agency?.tier;
    const tierConfig = null as { label?: string } | null;
    const agencyShareRate = splitResult.agencyPercent / 100;
    const adminShareRate = totalCost > 0 ? adminCoins / totalCost : splitResult.platformPercent / 100;
    const splitMetadata = {
      grossAmount: splitResult.grossAmount,
      hostShare: hostCoins,
      agencyShare: agencyCoins,
      platformShare: adminCoins,
      hostPercent: gift.isLucky && totalCost > 0 ? Number(((hostCoins / totalCost) * 100).toFixed(2)) : splitResult.hostPercent,
      agencyPercent: splitResult.agencyPercent,
      platformPercent: gift.isLucky && totalCost > 0 ? Number(((adminCoins / totalCost) * 100).toFixed(2)) : splitResult.platformPercent,
      agencyId: agency?._id,
    };

    // 1. Host receives coins (1 diamond = 1 coin, 70% share) + Live EXP (70% received amount)
    const updatedReceiver = await User.findOneAndUpdate(
      { _id: receiverId },
      {
        $inc: { coins: hostCoins, liveExp: hostCoins },
      },
      { new: true }
    );
    if (updatedReceiver) {
      const oldReceiverLiveLevel = receiver.liveLevel || 1;
      const receiverNewLiveLevel = calculateLiveLevel(updatedReceiver.liveExp || 0).level;
      const receiverNewLevel = Math.max(updatedReceiver.wealthLevel || 1, receiverNewLiveLevel, 1);
      if (receiverNewLiveLevel !== updatedReceiver.liveLevel || receiverNewLevel !== updatedReceiver.level) {
        await User.updateOne(
          { _id: receiverId },
          { $set: { liveLevel: receiverNewLiveLevel, level: receiverNewLevel } }
        );
        if (receiverNewLiveLevel > oldReceiverLiveLevel) {
          const lvlRoomType = options.roomType === 'live' || options.roomType === 'party' || options.roomType === 'pk'
            ? options.roomType
            : sourceType === 'live' || sourceType === 'party' ? sourceType : undefined;
          roomFeedService.announceLevelUp(receiver.nickname, receiverNewLevel, lvlRoomType, options.roomId).catch(() => {});
          try {
            getIO().emit('global_level_up', {
              id: `lvlup-host-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              userId: receiverId,
              nickname: receiver.nickname,
              avatar: receiver.avatar,
              level: receiverNewLiveLevel,
              type: 'host',
              text: `🎉 ${receiver.nickname} reached Host Live Level ${receiverNewLiveLevel}!`,
            });
          } catch {}
        }
      }
      receiver.coins = updatedReceiver.coins;
      receiver.liveExp = updatedReceiver.liveExp;
      receiver.liveLevel = receiverNewLiveLevel;
      receiver.level = receiverNewLevel;
    }

    // 1b. If gift is sent in a live stream, increment live stream earnings (70%) and giftCount
    if (sourceType === 'live') {
      LiveStream.findOneAndUpdate(
        { hostId: { $in: [receiverObjId, receiverId] }, status: 'live' },
        { $inc: { earningsCoins: hostCoins, giftCount: quantity } },
        { new: true, sort: { startedAt: -1 } }
      ).then(async (updated) => {
        if (!updated) {
          const recentStream = await LiveStream.findOne({
            hostId: { $in: [receiverObjId, receiverId] },
          }).sort({ startedAt: -1 });
          if (recentStream && Date.now() - new Date(recentStream.startedAt).getTime() < 86400000) {
            recentStream.earningsCoins = (recentStream.earningsCoins || 0) + hostCoins;
            recentStream.giftCount = (recentStream.giftCount || 0) + quantity;
            await recentStream.save();
          }
        }
      }).catch((err) => console.warn('Failed to update live stream earningsCoins/giftCount:', err));
    }

    // 2. Agency's coin share flows directly into the Agent's account
    let updatedAgentCoins = agentUser?.coins || 0;
    if (agentUser && agencyCoins > 0) {
      const updatedAgent = await User.findOneAndUpdate(
        { _id: agentUser._id },
        { $inc: { coins: agencyCoins } },
        { new: true }
      );
      if (updatedAgent) {
        updatedAgentCoins = updatedAgent.coins;
        agentUser.coins = updatedAgent.coins;
        if (receiverId.toString() === agentUser._id.toString()) {
          receiver.coins = updatedAgent.coins;
        }
      }
    }

    // Increment agency total contribution and sync monthly live gift coins & commission
    if (agency) {
      const currentCycle = getCurrentMonthCycle();
      const isNewCycle = agency.monthlyCommissionCycle !== currentCycle;
      const liveGiftAdd = (sourceType === 'live') ? totalCost : 0;
      const updatedMonthlyLiveCoins = (isNewCycle ? 0 : (agency.monthlyLiveGiftCoins || 0)) + liveGiftAdd;
      const newCommission = getAgencyCommissionByMonthlyCoins(updatedMonthlyLiveCoins);

      const newContrib = (agency.totalContribution || 0) + totalCost;
      const levelInfo = calculateAgencyLevel(newContrib, agency.totalLiveHours || 0);
      const newLevel = Math.max(agency.level || 1, levelInfo.level);

      await Agency.updateOne(
        { _id: agency._id },
        {
          $inc: {
            totalContribution: totalCost,
            ...(!isNewCycle && liveGiftAdd > 0 ? { monthlyLiveGiftCoins: liveGiftAdd } : {})
          },
          $set: {
            level: newLevel,
            commission: newCommission,
            monthlyCommissionCycle: currentCycle,
            ...(isNewCycle ? { monthlyLiveGiftCoins: updatedMonthlyLiveCoins } : {})
          }
        }
      );
      agency.level = newLevel;
      agency.commission = newCommission;
      agency.monthlyLiveGiftCoins = updatedMonthlyLiveCoins;
      agency.monthlyCommissionCycle = currentCycle;
    }

    // 3. Platform wallet receives admin cut in coins
    const platform = await PlatformWallet.getWallet();
    await PlatformWallet.updateOne({ _id: platform._id }, { $inc: { coins: adminCoins } });

    let adminUserId = platform.adminId;
    if (!adminUserId) {
      const adminUser = await User.findOne({ role: 'admin' }).select('_id');
      if (adminUser) adminUserId = adminUser._id as any;
    }

    // Build transactions
    const roomType = options.roomType || (sourceType === 'live' || sourceType === 'party' ? sourceType : 'other');
    const roomId = options.roomId;

    // Credit Lucky gift diamond cashback atomically to SENDER's Main Balance (diamonds)
    if (gift.isLucky && luckyEval) {
      if (luckyEval.totalPayout > 0) {
        const creditedSender = await User.findByIdAndUpdate(
          senderId,
          { $inc: { diamonds: luckyEval.totalPayout } },
          { new: true }
        );
        if (creditedSender) {
          sender.diamonds = creditedSender.diamonds;
        }
      }
    }

    const transactionsToCreate: any[] = [
      {
        userId: senderId,
        type: 'gift_send',
        amount: totalCost,
        currency: payCurrency,
        sourceType,
        targetId: receiverId,
        targetModel: 'User',
        giftId: gift._id,
        status: 'completed',
        idempotencyKey: scopedIdemKey || undefined,
        roomType,
        roomId,
        split: splitMetadata,
        luckyPayout: luckyEval ? { drops: luckyEval.drops, totalPayout: luckyEval.totalPayout } : undefined,
        description: `Sent ${quantity}x ${gift.name} to ${receiver.nickname} (${totalCost} ${payCurrency}s)`,
      },
      {
        userId: receiverId,
        type: 'gift_receive',
        amount: hostCoins,
        currency: 'coin',
        sourceType,
        targetId: senderId,
        targetModel: 'User',
        giftId: gift._id,
        status: 'completed',
        split: splitMetadata,
        description: `Received ${quantity}x ${gift.name} from ${sender.nickname} (${splitResult.hostPercent}% host share: ${hostCoins} coins)`,
      },
    ];

    if (agentUser && agencyCoins > 0) {
      const tierLabel = tierConfig?.label || (agencyTier ? String(agencyTier).toUpperCase() : 'Agency');
      transactionsToCreate.push({
        userId: agentUser._id,
        type: 'commission',
        amount: agencyCoins,
        currency: 'coin',
        sourceType,
        targetId: receiverId,
        targetModel: 'User',
        giftId: gift._id,
        status: 'completed',
        split: splitMetadata,
        description: `Agency commission (${tierLabel} ${(agencyShareRate * 100).toFixed(0)}%): ${agencyCoins} coins from ${sender.nickname}'s gift to ${receiver.nickname}`,
      });
    }

    transactionsToCreate.push({
      userId: adminUserId || receiverId,
      type: 'gift_cut',
      amount: adminCoins,
      currency: 'coin',
      sourceType,
      targetId: senderId,
      targetModel: 'User',
      giftId: gift._id,
      status: 'completed',
      split: splitMetadata,
      description: `Admin cut (${(adminShareRate * 100).toFixed(0)}% share: ${adminCoins} coins) from ${quantity}x ${gift.name}`,
    });

    const createdTransactions = await Transaction.create(transactionsToCreate);
    const sendTx = createdTransactions[0];

    // Record Lucky win transaction + immutable LuckyPayout log for RTP reporting
    if (gift.isLucky && luckyEval) {
      if (luckyEval.totalPayout > 0) {
        await Transaction.create({
          userId: senderId,
          type: 'lucky_gift_win',
          amount: luckyEval.totalPayout,
          currency: 'diamond',
          sourceType,
          targetId: receiverId,
          targetModel: 'User',
          giftId: gift._id,
          status: 'completed',
          roomType,
          roomId,
          luckyPayout: { drops: luckyEval.drops, totalPayout: luckyEval.totalPayout },
          description: `Lucky gift cashback: won ${luckyEval.totalPayout} diamonds from ${gift.name}`,
        });
      }

      const dateKey = new Date().toISOString().slice(0, 10);
      await LuckyPayout.create({
        idempotencyKey: scopedIdemKey || `lucky:${sendTx?._id || crypto.randomUUID()}`,
        giftTransactionId: sendTx?._id,
        senderId,
        receiverId,
        giftId: gift._id,
        roomType,
        roomId,
        quantity,
        wagerAmount: totalCost,
        drops: luckyEval.drops,
        totalPayout: luckyEval.totalPayout,
        payoutCurrency: 'diamond',
        targetRtpPercent: luckyEval.targetRtpPercent,
        isBigWin: luckyEval.isBigWin,
        dateKey,
      });
    }

    // Distribute 10% Lifetime Referral Commission to inviter if qualified (25+ invites)
    referralService.distributeInviterLifetimeCommission(
      receiverId.toString(),
      hostCoins,
      `Stream gift: ${quantity}x ${gift.name}`
    ).catch((err) => console.error('[Referral] Lifetime commission distribution error:', err));

    // If party gift to a seated user, increment seat giftValue (70% host share) and broadcast
    if (roomType === 'party' && roomId && mongoose.Types.ObjectId.isValid(roomId)) {
      try {
        const updatedRoom = await Room.findOneAndUpdate(
          { _id: roomId, 'seats.userId': receiverObjId },
          { $inc: { 'seats.$.giftValue': hostCoins } },
          { new: true }
        )
          .select('seats')
          .lean();

        const updatedSeat = updatedRoom?.seats?.find(
          (s: any) => s.userId && s.userId.toString() === receiverObjId.toString()
        );
        if (updatedSeat) {
          getIO().to(`room:${roomId}`).emit('party:seat_updated', {
            roomId,
            recipientId: String(receiverObjId),
            seatIndex: updatedSeat.index,
            giftIncrement: hostCoins,
            seatGiftTotal: updatedSeat.giftValue ?? hostCoins,
          });
        }
      } catch (err) {
        console.warn('[GiftService] Failed to increment party seat giftValue:', err);
      }

      // Accumulate 70% gift valuation into active Party PK battle score
      try {
        const activePk = options.pkBattleId && mongoose.Types.ObjectId.isValid(options.pkBattleId)
          ? await PkBattle.findById(options.pkBattleId)
          : await PkBattle.findOne({
              status: 'active',
              $or: [
                { partyRoomId: roomId },
                { 'participants.roomId': String(roomId) },
              ],
            });

        if (activePk && activePk.status === 'active') {
          const recStr = receiverObjId.toString();
          let targetSide: 'A' | 'B' = 'A';
          const inTeamB = (activePk.teamB || []).some((t: any) => t.toString() === recStr);
          const partMatch = (activePk.participants || []).find(
            (p: any) => p.userId && p.userId.toString() === recStr
          );
          if (inTeamB || partMatch?.side === 'B') {
            targetSide = 'B';
          } else {
            const sideBPart = (activePk.participants || []).find((p: any) => p.side === 'B' && p.roomId);
            if (sideBPart?.roomId && mongoose.Types.ObjectId.isValid(sideBPart.roomId)) {
              const roomBDoc: any = await Room.findById(sideBPart.roomId).select('ownerId seats.userId').lean();
              if (
                roomBDoc &&
                (roomBDoc.ownerId?.toString() === recStr ||
                  (roomBDoc.seats || []).some((s: any) => s.userId && s.userId.toString() === recStr))
              ) {
                targetSide = 'B';
              }
            }
          }

          const { pkService } = await import('./pk.service');
          await pkService.addLivePkScore({
            battleId: activePk._id.toString(),
            targetSide,
            amount: hostCoins,
            senderName: sender.nickname,
            senderAvatar: sender.avatar,
            giftName: gift.name,
            giftIcon: gift.icon,
          });
        }
      } catch (pkErr) {
        console.warn('[GiftService] Failed to add Party PK score:', pkErr);
      }
    }

    // Push real-time balance updates & room gift pop-ups
    try {
      const io = getIO();
      const isSelfAgent = agentUser && receiverId.toString() === agentUser._id.toString();

      // Emit server-authoritative gift:popup and gift:lucky-win to the room
      if (roomId && (roomType === 'live' || roomType === 'party' || roomType === 'pk')) {
        const targetRooms: string[] = [roomType === 'party' ? `room:${roomId}` : `stream:${roomId}`];
        if (options.pkBattleId && mongoose.Types.ObjectId.isValid(options.pkBattleId)) {
          const battle = await PkBattle.findById(options.pkBattleId).select('streamIdA streamIdB').lean();
          if (battle) {
            const sA = battle.streamIdA ? `stream:${battle.streamIdA}` : '';
            const sB = battle.streamIdB ? `stream:${battle.streamIdB}` : '';
            if (sA && !targetRooms.includes(sA)) targetRooms.push(sA);
            if (sB && !targetRooms.includes(sB)) targetRooms.push(sB);
          }
        }

        const nowTs = Date.now();
        const popupPayload = {
          id: `gp_${sendTx?._id || crypto.randomUUID()}`,
          clientGiftId: options.idempotencyKey,
          roomType,
          roomId,
          sender: {
            _id: String(sender._id),
            nickname: sender.nickname,
            avatar: sender.avatar,
            level: sender.level,
          },
          receiver: {
            _id: String(receiver._id),
            nickname: receiver.nickname,
          },
          gift: {
            _id: String(gift._id),
            giftId: gift.giftId,
            name: gift.name,
            icon: gift.icon,
            priceDiamonds: gift.priceDiamonds,
            isLucky: Boolean(gift.isLucky),
          },
          quantity,
          comboCount: options.comboCount || quantity,
          totalCost,
          timestamp: nowTs,
        };

        for (const r of targetRooms) {
          io.to(r).emit('gift:popup', popupPayload);
        }

        // Update Room Level XP, Wish Progress, and Top Gifters in real time
        roomOverlayService
          .addRoomLevelXp({
            hostId: String(receiver._id),
            roomType,
            roomId,
            xpDelta: hostCoins,
          })
          .catch(() => {});
        roomOverlayService
          .incrementWishIfMatched({
            roomType,
            roomId,
            giftId: String(gift._id),
            quantity,
          })
          .catch(() => {});
        roomOverlayService.recordTopGifter({
          roomType,
          roomId,
          sender: {
            userId: String(sender._id),
            nickname: sender.nickname,
            avatar: sender.avatar,
            level: sender.level,
          },
          diamonds: hostCoins,
        });

        if (gift.isLucky && luckyEval && luckyEval.totalPayout > 0) {
          const isJackpot = Boolean(luckyEval.jackpotHit || luckyEval.totalPayout >= 5000);
          const luckyPayload = {
            id: `lw_${sendTx?._id || crypto.randomUUID()}`,
            roomType,
            roomId,
            sender: {
              _id: String(sender._id),
              nickname: sender.nickname,
              avatar: sender.avatar,
            },
            gift: {
              _id: String(gift._id),
              name: gift.name,
              icon: gift.icon,
            },
            drops: luckyEval.drops,
            totalWin: luckyEval.totalPayout,
            maxSingleWin: luckyEval.maxSingleWin,
            currency: 'diamond' as const,
            isBigWin: luckyEval.isBigWin,
            jackpotHit: isJackpot,
            timestamp: nowTs,
          };
          for (const r of targetRooms) {
            io.to(r).emit('gift:lucky-win', luckyPayload);
          }

          // Room tab system event
          roomFeedService.emitRoomSystemEvent(roomType, roomId, {
            kind: 'lucky_win',
            userId: String(sender._id),
            nickname: sender.nickname,
            avatar: sender.avatar,
            level: calculateLiveLevel(sender.liveExp || 0).level,
            amount: luckyEval.totalPayout,
            giftName: gift.name,
            giftIcon: gift.icon,
            count: quantity,
            recipientName: receiver.nickname,
            message: isJackpot
              ? `🏆 MEGA JACKPOT! ${sender.nickname} won ${luckyEval.totalPayout.toLocaleString()} 💎 from ${gift.name}!`
              : `${sender.nickname} sent ${receiver.nickname} ${gift.name}, won ${luckyEval.totalPayout.toLocaleString()} 💎!`,
          });

          // Global "All" tab announcement for lucky jackpot / payback wins
          const luckyThreshold = economyConfig.globalFeed?.luckyGiftWinThreshold ?? 1;
          if (isJackpot || luckyEval.totalPayout >= luckyThreshold) {
            roomFeedService.emitGlobalFeedEvent({
              source: 'lucky_gift',
              highlightName: sender.nickname,
              amount: luckyEval.totalPayout,
              message: isJackpot
                ? `🏆 MEGA JACKPOT! ${sender.nickname} hit ${luckyEval.totalPayout.toLocaleString()} 💎 on ${gift.name}!`
                : `${sender.nickname} sent ${receiver.nickname} ${gift.name}, won ${luckyEval.totalPayout.toLocaleString()} 💎.`,
              ctaLabel: 'Send gifts>>>',
              ctaTarget: roomType === 'party' ? `/party/${roomId}` : `/live/${roomId}`,
              roomType,
              roomId,
              giftId: String(gift._id),
            });
          }
        } else {
          // Normal gift event in Room tab
          roomFeedService.emitRoomSystemEvent(roomType, roomId, {
            kind: 'gift',
            userId: String(sender._id),
            nickname: sender.nickname,
            avatar: sender.avatar,
            level: calculateLiveLevel(sender.liveExp || 0).level,
            amount: totalCost,
            giftName: gift.name,
            giftIcon: gift.icon,
            count: quantity,
            recipientName: receiver.nickname,
            message: `${sender.nickname} sent ${quantity}x ${gift.name} to ${receiver.nickname}`,
          });
        }
      }

      // Mega Gift Milestone (> 100,000 Diamonds) global announcement
      if (totalCost > 100_000) {
        const megaRoomType = roomType === 'live' || roomType === 'party' || roomType === 'pk' ? roomType : undefined;
        roomFeedService.announceMegaGift(sender.nickname, totalCost, receiver.nickname, megaRoomType, roomId).catch(() => {});
      }

      // Receiver (Host) balance update
      io.to(`user:${receiverId}`).emit('balance:update', {
        coins: receiver.coins,
        diamonds: receiver.diamonds,
        wealthExp: receiver.wealthExp,
        wealthLevel: receiver.wealthLevel,
        liveExp: receiver.liveExp,
        liveLevel: receiver.liveLevel,
        deltaCoins: isSelfAgent ? hostCoins + agencyCoins : hostCoins,
      });

      // Sender balance update
      io.to(`user:${senderId}`).emit('balance:update', {
        coins: sender.coins,
        diamonds: sender.diamonds,
        wealthExp: sender.wealthExp,
        wealthLevel: sender.wealthLevel,
        liveExp: sender.liveExp,
        liveLevel: sender.liveLevel,
      });

      // Agency Agent balance update (when distinct from host)
      if (agentUser && agencyCoins > 0 && !isSelfAgent) {
        io.to(`user:${agentUser._id}`).emit('balance:update', {
          coins: updatedAgentCoins,
          diamonds: agentUser.diamonds,
          deltaCoins: agencyCoins,
        });
      }
    } catch {
      // Socket not initialized — balances already persisted
    }

    // Real-time notifications
    try {
      await notificationService.createNotification(
        receiverId,
        'gift',
        'New Gift Received!',
        `${sender.nickname} sent you ${quantity}x ${gift.name} (+${hostCoins} Coins)`,
        { giftId: gift._id, quantity, coinsEarned: hostCoins }
      );

      if (agentUser && agencyCoins > 0) {
        const isSelfAgent = receiverId.toString() === agentUser._id.toString();
        await notificationService.createNotification(
          agentUser._id.toString(),
          'system',
          'Agency Commission Received',
          isSelfAgent
            ? `You earned ${agencyCoins} Coins (${(agencyShareRate * 100).toFixed(0)}% agency commission) from your stream gift!`
            : `Your agency earned ${agencyCoins} Coins (${(agencyShareRate * 100).toFixed(0)}% commission) from ${sender.nickname}'s gift to host ${receiver.nickname}`,
          { giftId: gift._id, quantity, agencyCoins, hostId: receiverId }
        );
      }
    } catch {
      // Notification failure must not block the gift
    }

    return {
      gift,
      quantity,
      totalCost,
      payCurrency,
      senderCoins: sender.coins,
      senderDiamonds: sender.diamonds,
      senderBalance: sender.coins, // backwards compatible
      receiverEarned: hostCoins,
      receiverCoins: receiver.coins,
      receiverDiamonds: receiver.diamonds,
      agencyEarned: agencyCoins,
      adminEarned: adminCoins,
      agencyTier,
      agencyPercent: splitResult.agencyPercent,
      adminPercent: splitResult.platformPercent,
      hostPercent: splitResult.hostPercent,
      split: splitMetadata,
      luckyWin: luckyEval
        ? {
            drops: luckyEval.drops,
            totalPayout: luckyEval.totalPayout,
            currency: 'diamond',
            isBigWin: luckyEval.isBigWin,
            jackpotHit: luckyEval.jackpotHit,
            maxSingleWin: luckyEval.maxSingleWin,
          }
        : null,
    };
    } finally {
      if (scopedIdemKey) {
        inFlightGiftKeys.delete(scopedIdemKey);
      }
    }
  },
};
