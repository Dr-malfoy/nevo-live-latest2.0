import mongoose from 'mongoose';
import {
  Agency,
  GiftEconomyConfig,
  Guardian,
  LiveStream,
  PlatformWallet,
  Room,
  Transaction,
  User,
} from '../models';
import { AppError } from '../middleware/errorHandler';
import {
  GUARDIAN_DURATIONS,
  GUARDIAN_TIERS,
  GUARDIAN_TIER_LIST,
  calculateGuardianDiamonds,
  isValidGuardianDuration,
  isValidGuardianTier,
  type GuardianDurationMonths,
  type GuardianTierKey,
} from '../constants/guardianConfig';
import { calculateRevenueSplit } from './revenueSplit.service';
import { calculateLiveLevel, calculateWealthLevel } from '../utils/userLevels';
import { calculateAgencyLevel } from './agency.service';
import { getIO, isUserSocketOnline } from '../socket';
import { notificationService } from './notification.service';

const TIER_RANK: Record<GuardianTierKey, number> = {
  silver: 1,
  gold: 2,
  diamond: 3,
};

const USER_SUMMARY_FIELDS =
  '_id uid nickname avatar cover level wealthLevel liveLevel wealthExp liveExp hostBadge role sellerType isDiamondSeller diamondSellerBadge verification lastActiveAt online';

function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  result.setMonth(result.getMonth() + months);
  return result;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serializeGuardianRecord(doc: any) {
  const now = Date.now();
  const expiresAt = doc.expiresAt ? new Date(doc.expiresAt) : new Date();
  const remainingMs = Math.max(0, expiresAt.getTime() - now);
  const remainingDays = Math.ceil(remainingMs / (1000 * 60 * 60 * 24));
  const isExpired = expiresAt.getTime() <= now || doc.status === 'expired';

  const decorateUser = (u: any) => {
    if (!u || typeof u !== 'object') return u;
    const idStr = String(u._id || '');
    return {
      ...u,
      online: Boolean(isUserSocketOnline(idStr) || (u.lastActiveAt && now - new Date(u.lastActiveAt).getTime() < 5 * 60 * 1000)),
    };
  };

  return {
    _id: String(doc._id),
    tier: doc.tier as GuardianTierKey,
    tierName: GUARDIAN_TIERS[doc.tier as GuardianTierKey]?.name || doc.tier,
    durationMonths: doc.durationMonths,
    totalDiamonds: doc.totalDiamonds,
    startedAt: doc.startedAt,
    expiresAt: doc.expiresAt,
    remainingDays,
    status: isExpired ? 'expired' : 'active',
    renewCount: doc.renewCount || 0,
    guardianUser: decorateUser(doc.guardianUserId),
    targetUser: decorateUser(doc.targetUserId),
  };
}

async function resolveUserByIdOrUid(idOrUid: string) {
  const trimmed = String(idOrUid || '').trim();
  if (!trimmed) return null;
  let user = mongoose.Types.ObjectId.isValid(trimmed)
    ? await User.findById(trimmed)
    : null;
  if (!user) {
    user = await User.findOne({ uid: trimmed });
  }
  return user;
}

const inFlightGuardianKeys = new Set<string>();

export const guardianService = {
  async getConfig() {
    const economyConfig = await GiftEconomyConfig.getConfig();
    return {
      currency: 'diamond',
      durations: GUARDIAN_DURATIONS,
      tiers: GUARDIAN_TIER_LIST,
      revenueSplit: economyConfig.revenueSplit || {
        hostPercent: 70,
        agencyPercent: 20,
        platformPercent: 10,
        noAgencyFallback: 'platform',
      },
    };
  },

  async getUserGuardians(targetIdOrUid: string) {
    const targetUser = await resolveUserByIdOrUid(targetIdOrUid);
    if (!targetUser || targetUser.isDeleted) {
      throw new AppError('User not found', 404);
    }

    const now = new Date();
    // Mark outdated records expired lazily
    await Guardian.updateMany(
      { targetUserId: targetUser._id, status: 'active', expiresAt: { $lte: now } },
      { $set: { status: 'expired' } }
    ).catch(() => {});

    const activeRecords = await Guardian.find({
      targetUserId: targetUser._id,
      status: 'active',
      expiresAt: { $gt: now },
    })
      .populate('guardianUserId', USER_SUMMARY_FIELDS)
      .lean();

    const validRecords = activeRecords
      .filter((r: any) => r.guardianUserId && !r.guardianUserId.isDeleted)
      .sort((a: any, b: any) => {
        const rankDiff = (TIER_RANK[b.tier as GuardianTierKey] || 0) - (TIER_RANK[a.tier as GuardianTierKey] || 0);
        if (rankDiff !== 0) return rankDiff;
        const diamondDiff = (b.totalDiamonds || 0) - (a.totalDiamonds || 0);
        if (diamondDiff !== 0) return diamondDiff;
        return new Date(b.expiresAt).getTime() - new Date(a.expiresAt).getTime();
      });

    const serialized = validRecords.map(serializeGuardianRecord);
    const primaryGuardian = serialized[0] || null;
    const alternateMembers = serialized.slice(1);

    return {
      targetUserId: String(targetUser._id),
      highestTier: primaryGuardian ? primaryGuardian.tier : null,
      primaryGuardian,
      alternateMembers,
      totalCount: serialized.length,
    };
  },

  async getMyGuarding(userId: string) {
    const now = new Date();
    await Guardian.updateMany(
      { guardianUserId: userId, status: 'active', expiresAt: { $lte: now } },
      { $set: { status: 'expired' } }
    ).catch(() => {});

    const records = await Guardian.find({ guardianUserId: userId })
      .populate('targetUserId', USER_SUMMARY_FIELDS)
      .sort({ status: 1, expiresAt: -1 })
      .lean();

    return records
      .filter((r: any) => r.targetUserId && !r.targetUserId.isDeleted)
      .map(serializeGuardianRecord);
  },

  async getGuardMe(userId: string) {
    const now = new Date();
    await Guardian.updateMany(
      { targetUserId: userId, status: 'active', expiresAt: { $lte: now } },
      { $set: { status: 'expired' } }
    ).catch(() => {});

    const records = await Guardian.find({
      targetUserId: userId,
      status: 'active',
      expiresAt: { $gt: now },
    })
      .populate('guardianUserId', USER_SUMMARY_FIELDS)
      .lean();

    return records
      .filter((r: any) => r.guardianUserId && !r.guardianUserId.isDeleted)
      .sort((a: any, b: any) => (TIER_RANK[b.tier as GuardianTierKey] || 0) - (TIER_RANK[a.tier as GuardianTierKey] || 0))
      .map(serializeGuardianRecord);
  },

  async getPickerUsers(currentUserId: string, query?: string) {
    const q = String(query || '').trim();
    const baseFilter: Record<string, any> = {
      _id: { $ne: currentUserId },
      isDeleted: { $ne: true },
      isBanned: { $ne: true },
    };

    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      const users = await User.find({
        ...baseFilter,
        $or: [{ nickname: regex }, { uid: regex }],
      })
        .select(USER_SUMMARY_FIELDS)
        .sort({ lastActiveAt: -1 })
        .limit(30)
        .lean();

      return users.map((u: any) => ({
        ...u,
        source: 'search',
        online: Boolean(
          isUserSocketOnline(String(u._id)) ||
            (u.lastActiveAt && Date.now() - new Date(u.lastActiveAt).getTime() < 5 * 60 * 1000)
        ),
      }));
    }

    // No search query: pull following + active live/party hosts + recent active users
    const me = await User.findById(currentUserId).select('following').lean();
    const followingIds = (me?.following || []).map((id: any) => String(id));

    const [activeStreams, activeRooms, followingUsers, recentUsers] = await Promise.all([
      LiveStream.find({ status: 'live' }).select('hostId').limit(15).lean(),
      Room.find({ status: 'active' }).select('ownerId').limit(15).lean(),
      followingIds.length
        ? User.find({ ...baseFilter, _id: { $in: followingIds } })
            .select(USER_SUMMARY_FIELDS)
            .sort({ lastActiveAt: -1 })
            .limit(20)
            .lean()
        : Promise.resolve([]),
      User.find(baseFilter)
        .select(USER_SUMMARY_FIELDS)
        .sort({ lastActiveAt: -1 })
        .limit(25)
        .lean(),
    ]);

    const liveHostIds = new Set(activeStreams.map((s: any) => String(s.hostId)));
    const partyOwnerIds = new Set(activeRooms.map((r: any) => String(r.ownerId)));
    const roomHostIds = Array.from(new Set([...liveHostIds, ...partyOwnerIds])).filter(
      (id) => id && id !== String(currentUserId)
    );

    const roomHosts = roomHostIds.length
      ? await User.find({ ...baseFilter, _id: { $in: roomHostIds } })
          .select(USER_SUMMARY_FIELDS)
          .lean()
      : [];

    const seen = new Set<string>();
    const combined: any[] = [];

    const pushUsers = (list: any[], source: string) => {
      for (const u of list) {
        const id = String(u._id);
        if (seen.has(id) || id === String(currentUserId)) continue;
        seen.add(id);
        combined.push({
          ...u,
          source,
          isLive: liveHostIds.has(id),
          isInParty: partyOwnerIds.has(id),
          online: Boolean(
            isUserSocketOnline(id) ||
              liveHostIds.has(id) ||
              partyOwnerIds.has(id) ||
              (u.lastActiveAt && Date.now() - new Date(u.lastActiveAt).getTime() < 5 * 60 * 1000)
          ),
        });
      }
    };

    pushUsers(roomHosts, 'room');
    pushUsers(followingUsers, 'following');
    pushUsers(recentUsers, 'recent');

    return combined.slice(0, 40);
  },

  async activateGuardian(params: {
    guardianUserId: string;
    targetUserId: string;
    tier: string;
    durationMonths: number;
    idempotencyKey?: string;
  }) {
    const { guardianUserId, targetUserId: rawTargetId, tier, durationMonths, idempotencyKey } = params;

    if (!isValidGuardianTier(tier)) {
      throw new AppError('Invalid guardian tier. Choose silver, gold, or diamond.', 400);
    }
    const parsedDuration = Number(durationMonths);
    if (!isValidGuardianDuration(parsedDuration)) {
      throw new AppError('Invalid duration. Choose 1, 3, 6, or 12 months.', 400);
    }

    const targetUser = await resolveUserByIdOrUid(rawTargetId);
    if (!targetUser || targetUser.isDeleted) {
      throw new AppError('Target user not found', 404);
    }

    const targetIdStr = String(targetUser._id);
    if (targetIdStr === String(guardianUserId)) {
      throw new AppError('You cannot guard yourself. Please select another user.', 400);
    }

    const cleanIdem = idempotencyKey ? String(idempotencyKey).trim() : '';
    const scopedIdemKey = cleanIdem ? `guardian:${guardianUserId}:${cleanIdem}` : '';

    if (scopedIdemKey) {
      if (inFlightGuardianKeys.has(scopedIdemKey)) {
        throw new AppError('Duplicate guardian activation in progress', 409);
      }
      const existingTx = await Transaction.findOne({ idempotencyKey: scopedIdemKey }).lean();
      if (existingTx) {
        const [senderDoc, existingGuardian] = await Promise.all([
          User.findById(guardianUserId).select('diamonds coins wealthLevel liveLevel level').lean(),
          Guardian.findOne({ guardianUserId, targetUserId: targetUser._id, status: 'active' })
            .populate('guardianUserId', USER_SUMMARY_FIELDS)
            .populate('targetUserId', USER_SUMMARY_FIELDS)
            .lean(),
        ]);
        return {
          guardian: existingGuardian ? serializeGuardianRecord(existingGuardian) : null,
          totalDiamonds: existingTx.amount,
          senderDiamonds: senderDoc?.diamonds ?? 0,
          senderCoins: senderDoc?.coins ?? 0,
          split: existingTx.split,
          idempotentReplay: true,
        };
      }
      inFlightGuardianKeys.add(scopedIdemKey);
    }

    try {
      const sender = await User.findById(guardianUserId);
      if (!sender || sender.isDeleted) {
        throw new AppError('User account not found', 404);
      }

      const totalDiamonds = calculateGuardianDiamonds(tier, parsedDuration);
      if ((sender.diamonds || 0) < totalDiamonds) {
        throw new AppError(
          `Insufficient Diamonds. You need ${totalDiamonds.toLocaleString()} Diamonds to activate ${GUARDIAN_TIERS[tier].name}.`,
          402
        );
      }

      // 1. Atomic diamond deduction from sender + Wealth EXP gain (matches gift flow)
      const updatedSender = await User.findOneAndUpdate(
        { _id: guardianUserId, diamonds: { $gte: totalDiamonds } },
        {
          $inc: { diamonds: -totalDiamonds, wealthExp: totalDiamonds },
          $addToSet: { guardians: targetUser._id },
        },
        { new: true }
      );
      if (!updatedSender) {
        throw new AppError('Insufficient Diamonds to activate Guardian', 402);
      }

      const senderNewWealthLevel = calculateWealthLevel(updatedSender.wealthExp || 0).level;
      const senderNewLevel = Math.max(senderNewWealthLevel, updatedSender.liveLevel || 1, 1);

      const senderExtraSet: Record<string, any> = {};
      if (senderNewWealthLevel !== updatedSender.wealthLevel || senderNewLevel !== updatedSender.level) {
        senderExtraSet.wealthLevel = senderNewWealthLevel;
        senderExtraSet.level = senderNewLevel;
      }
      // Equip Guardian prestige badge if no custom non-guardian badge is equipped (or upgrade guardian badge)
      const currentBadge = updatedSender.equippedBadge as any;
      if (!currentBadge || currentBadge.isGuardianBadge || !currentBadge.name) {
        senderExtraSet.equippedBadge = {
          _id: `guardian_${tier}`,
          name: GUARDIAN_TIERS[tier].name,
          image: `/assest/gurdian_element/${tier === 'silver' ? 'silver%20gurdian_avater_fram.png' : `${tier}_gurdian_avater_fram.png`}`,
          rarity: tier,
          isGuardianBadge: true,
        };
      }
      if (Object.keys(senderExtraSet).length > 0) {
        await User.updateOne({ _id: guardianUserId }, { $set: senderExtraSet });
      }

      // 2. Resolve target user's agency & agent (identical to gift.service.ts)
      let agency: any = null;
      let agentUser: any = null;

      if (targetUser.agencyId) {
        agency = await Agency.findOne({ _id: targetUser.agencyId, isBanned: { $ne: true } });
      }
      if (!agency) {
        agency = await Agency.findOne({ hosts: targetUser._id, isBanned: { $ne: true } });
      }
      if (!agency) {
        agency = await Agency.findOne({ agentId: targetUser._id, isBanned: { $ne: true } });
      }

      if (agency && agency.agentId) {
        agentUser = await User.findById(agency.agentId);
        if (!targetUser.agencyId) {
          await User.updateOne({ _id: targetUser._id }, { $set: { agencyId: agency._id } });
          targetUser.agencyId = agency._id;
        }
        if (agency.hosts && !agency.hosts.some((h: any) => h.toString() === targetUser._id.toString())) {
          await Agency.updateOne({ _id: agency._id }, { $addToSet: { hosts: targetUser._id } });
        }
      }

      // 3. Revenue split (70% Host, 20% Agency, 10% Admin) using GiftEconomyConfig
      const economyConfig = await GiftEconomyConfig.getConfig();
      const splitResult = calculateRevenueSplit(
        totalDiamonds,
        Boolean(agency && agentUser),
        economyConfig.revenueSplit
      );
      const hostCoins = splitResult.hostShare;
      const agencyCoins = splitResult.agencyShare;
      const adminCoins = splitResult.platformShare;

      const splitMetadata = {
        grossAmount: splitResult.grossAmount,
        hostShare: splitResult.hostShare,
        agencyShare: splitResult.agencyShare,
        platformShare: splitResult.platformShare,
        hostPercent: splitResult.hostPercent,
        agencyPercent: splitResult.agencyPercent,
        platformPercent: splitResult.platformPercent,
        agencyId: agency?._id,
      };

      // 4. Credit Host (70% coins + liveExp)
      const updatedTarget = await User.findOneAndUpdate(
        { _id: targetUser._id },
        {
          $inc: { coins: hostCoins, liveExp: hostCoins },
          $addToSet: { guardedBy: sender._id },
        },
        { new: true }
      );
      if (updatedTarget) {
        const targetNewLiveLevel = calculateLiveLevel(updatedTarget.liveExp || 0).level;
        const targetNewLevel = Math.max(updatedTarget.wealthLevel || 1, targetNewLiveLevel, 1);
        if (targetNewLiveLevel !== updatedTarget.liveLevel || targetNewLevel !== updatedTarget.level) {
          await User.updateOne(
            { _id: targetUser._id },
            { $set: { liveLevel: targetNewLiveLevel, level: targetNewLevel } }
          );
        }
      }

      // 5. Credit Agency (20% coins)
      let updatedAgentCoins = agentUser?.coins || 0;
      if (agentUser && agencyCoins > 0) {
        const updatedAgent = await User.findOneAndUpdate(
          { _id: agentUser._id },
          { $inc: { coins: agencyCoins } },
          { new: true }
        );
        if (updatedAgent) {
          updatedAgentCoins = updatedAgent.coins;
        }
      }
      if (agency) {
        const newContrib = (agency.totalContribution || 0) + totalDiamonds;
        const levelInfo = calculateAgencyLevel(newContrib, agency.totalLiveHours || 0);
        await Agency.updateOne(
          { _id: agency._id },
          {
            $inc: { totalContribution: totalDiamonds },
            $set: { level: Math.max(agency.level || 1, levelInfo.level) },
          }
        );
      }

      // 6. Credit Platform Admin Wallet (10% coins)
      const platform = await PlatformWallet.getWallet();
      await PlatformWallet.updateOne({ _id: platform._id }, { $inc: { coins: adminCoins } });
      let adminUserId = platform.adminId;
      if (!adminUserId) {
        const adminUser = await User.findOne({ role: 'admin' }).select('_id');
        if (adminUser) adminUserId = adminUser._id as any;
      }

      // 7. Create or Extend/Upgrade Guardian record
      const now = new Date();
      let guardianDoc = await Guardian.findOne({
        guardianUserId: sender._id,
        targetUserId: targetUser._id,
        status: 'active',
        expiresAt: { $gt: now },
      });

      if (guardianDoc) {
        const nextExpiry = addMonths(new Date(guardianDoc.expiresAt), parsedDuration);
        const currentRank = TIER_RANK[guardianDoc.tier as GuardianTierKey] || 1;
        const nextRank = TIER_RANK[tier];
        guardianDoc.tier = nextRank >= currentRank ? tier : guardianDoc.tier;
        guardianDoc.durationMonths = parsedDuration;
        guardianDoc.totalDiamonds = (guardianDoc.totalDiamonds || 0) + totalDiamonds;
        guardianDoc.hostCoins = (guardianDoc.hostCoins || 0) + hostCoins;
        guardianDoc.agencyCoins = (guardianDoc.agencyCoins || 0) + agencyCoins;
        guardianDoc.adminCoins = (guardianDoc.adminCoins || 0) + adminCoins;
        guardianDoc.expiresAt = nextExpiry;
        guardianDoc.renewCount = (guardianDoc.renewCount || 0) + 1;
        await guardianDoc.save();
      } else {
        guardianDoc = await Guardian.create({
          guardianUserId: sender._id,
          targetUserId: targetUser._id,
          tier,
          durationMonths: parsedDuration,
          totalDiamonds,
          hostCoins,
          agencyCoins,
          adminCoins,
          status: 'active',
          startedAt: now,
          expiresAt: addMonths(now, parsedDuration),
          renewCount: 0,
          idempotencyKey: scopedIdemKey || undefined,
        });
      }

      // 8. Record transactions for sender, host, agency, admin
      const tierLabel = GUARDIAN_TIERS[tier].name;
      const txs: any[] = [
        {
          userId: sender._id,
          type: 'guardian_activate',
          amount: totalDiamonds,
          currency: 'diamond',
          sourceType: 'other',
          targetId: targetUser._id,
          targetModel: 'User',
          status: 'completed',
          idempotencyKey: scopedIdemKey || undefined,
          split: splitMetadata,
          description: `Activated ${tierLabel} (${parsedDuration}M) for ${targetUser.nickname} (${totalDiamonds.toLocaleString()} diamonds)`,
        },
        {
          userId: targetUser._id,
          type: 'guardian_receive',
          amount: hostCoins,
          currency: 'coin',
          sourceType: 'other',
          targetId: sender._id,
          targetModel: 'User',
          status: 'completed',
          split: splitMetadata,
          description: `Guardian protection from ${sender.nickname} (${tierLabel}, ${parsedDuration}M — ${splitResult.hostPercent}% share: ${hostCoins.toLocaleString()} coins)`,
        },
      ];

      if (agentUser && agencyCoins > 0) {
        txs.push({
          userId: agentUser._id,
          type: 'commission',
          amount: agencyCoins,
          currency: 'coin',
          sourceType: 'other',
          targetId: targetUser._id,
          targetModel: 'User',
          status: 'completed',
          split: splitMetadata,
          description: `Agency Guardian commission (${splitResult.agencyPercent}%): ${agencyCoins.toLocaleString()} coins from ${sender.nickname} guarding ${targetUser.nickname}`,
        });
      }

      txs.push({
        userId: adminUserId || targetUser._id,
        type: 'gift_cut',
        amount: adminCoins,
        currency: 'coin',
        sourceType: 'other',
        targetId: sender._id,
        targetModel: 'User',
        status: 'completed',
        split: splitMetadata,
        description: `Admin Guardian cut (${splitResult.platformPercent}%: ${adminCoins.toLocaleString()} coins) for ${tierLabel}`,
      });

      await Transaction.create(txs);

      // 9. Socket.IO balance & guardian state sync
      try {
        const io = getIO();
        io.to(`user:${sender._id}`).emit('balance:update', {
          coins: updatedSender.coins,
          diamonds: updatedSender.diamonds,
          wealthExp: updatedSender.wealthExp,
          wealthLevel: senderNewWealthLevel,
        });
        if (updatedTarget) {
          io.to(`user:${targetUser._id}`).emit('balance:update', {
            coins: updatedTarget.coins,
            diamonds: updatedTarget.diamonds,
            liveExp: updatedTarget.liveExp,
          });
        }
        if (agentUser && agencyCoins > 0) {
          io.to(`user:${agentUser._id}`).emit('balance:update', {
            coins: updatedAgentCoins,
          });
        }
        io.to(`user:${targetUser._id}`).emit('guardian:activated', {
          guardianUserId: String(sender._id),
          targetUserId: String(targetUser._id),
          tier,
          expiresAt: guardianDoc.expiresAt,
        });
      } catch {}

      // 10. Notify guarded user
      notificationService
        .createNotification({
          userId: String(targetUser._id),
          type: 'system',
          category: 'system',
          title: `New ${tierLabel}!`,
          message: `${sender.nickname} activated ${tierLabel} for you (${parsedDuration} month${parsedDuration > 1 ? 's' : ''})! You earned ${hostCoins.toLocaleString()} coins.`,
          senderId: String(sender._id),
          senderInfo: {
            nickname: sender.nickname,
            avatar: sender.avatar,
            uid: sender.uid,
          },
          targetUrl: '/guardian',
        })
        .catch(() => {});

      const populated = await Guardian.findById(guardianDoc._id)
        .populate('guardianUserId', USER_SUMMARY_FIELDS)
        .populate('targetUserId', USER_SUMMARY_FIELDS)
        .lean();

      return {
        guardian: populated ? serializeGuardianRecord(populated) : null,
        totalDiamonds,
        senderDiamonds: updatedSender.diamonds,
        senderCoins: updatedSender.coins,
        receiverEarnedCoins: hostCoins,
        agencyEarnedCoins: agencyCoins,
        adminEarnedCoins: adminCoins,
        split: splitMetadata,
        unlockedEffects: {
          badge: senderExtraSet.equippedBadge || updatedSender.equippedBadge,
          tier,
          entryEffect: `/assest/gurdian_element/${tier}_gurdian_gif.gif`,
          avatarFrame: `/assest/gurdian_element/${tier === 'silver' ? 'silver%20gurdian_avater_fram.png' : `${tier}_gurdian_avater_fram.png`}`,
        },
      };
    } finally {
      if (scopedIdemKey) {
        inFlightGuardianKeys.delete(scopedIdemKey);
      }
    }
  },
};
