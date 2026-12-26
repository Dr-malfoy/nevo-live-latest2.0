import mongoose from 'mongoose';
import { Call, User, Transaction, Chat, ChatMessage, Agency, PlatformWallet } from '../models';
import { AppError } from '../middleware/errorHandler';
import { generateAgoraToken } from '../config/agora';
import { getIO } from '../socket';
import { chatService } from './chat.service';
import { pushNotificationService } from './pushNotification.service';
import { referralService } from './referral.service';
import { calculateGiftCoinDistribution, getAgencyCommissionByLevel, getCurrentMonthCycle } from '../utils/agencyTiers';
import { calculateAgencyLevel } from './agency.service';
import { calculateWealthLevel } from '../utils/userLevels';
import crypto from 'crypto';

/** Hard cap on group call participants (user requirement). */
export const MAX_CALL_PARTICIPANTS = 10;

/** Minimum audience balance required to initiate a 1:1 call (coins). */
export const MIN_AUDIENCE_BALANCE = 1_000_000;

/** Host gets 60%, company keeps 40%. */
const HOST_SHARE = 0.6;

const emitSafe = (event: string, target: string, payload: unknown) => {
  try {
    getIO().to(target).emit(event, payload);
  } catch {
    // socket not initialized
  }
};

/** Resolve display identity for member-joined/leave broadcasts. */
const getDisplayProfile = async (userId: string) => {
  const u = await User.findById(userId).select('nickname avatar').lean();
  return { userId, nickname: u?.nickname || 'User', avatar: u?.avatar || '' };
};

/** Sync wealthLevel & overall level on a user after wealthExp increases from call billing. */
const syncCallerWealthLevel = async (userDoc: any): Promise<number> => {
  const oldLevel = userDoc?.level || Math.max(userDoc?.wealthLevel || 1, userDoc?.liveLevel || 1, 1);
  const newWealthLevel = calculateWealthLevel(userDoc?.wealthExp || 0).level;
  const newLevel = Math.max(newWealthLevel, userDoc?.liveLevel || 1, 1);
  if (newWealthLevel !== userDoc?.wealthLevel || newLevel !== userDoc?.level) {
    await User.updateOne(
      { _id: userDoc._id },
      { $set: { wealthLevel: newWealthLevel, level: newLevel } }
    );
    if (newLevel > oldLevel) {
      import('./roomFeed.service')
        .then(({ roomFeedService }) => roomFeedService.announceLevelUp(userDoc?.nickname || 'User', newLevel))
        .catch(() => {});
    }
  }
  return newWealthLevel;
};

/**
 * 1:1 and group audio/video calls over the existing Agora infrastructure.
 * All participants use a wildcard publisher token (mode 'rtc' on the client).
 * Group semantics:
 *  - The initiator hanging up ends the call for everyone.
 *  - A non-initiator leaving just removes them; the call continues.
 *  - When only one member remains and they leave, the call ends.
 *  - Max participants is enforced server-side (default 10).
 */
export const callService = {
  /**
   * Check whether an audience member can initiate a 1:1 call with a host.
   * Returns a quote with the host's price, audience balance, and whether
   * the call can proceed.
   */
  async getCallQuote(callerId: string, hostId: string) {
    const host = await User.findById(hostId).select('callPricePerMinute nickname avatar');
    if (!host) throw new AppError('User not found', 404);

    const caller = await User.findById(callerId).select('coins diamonds matchSubscription');
    const coinsPerMinute = typeof host.callPricePerMinute === 'number' ? host.callPricePerMinute : 1000;
    // Caller spends diamonds
    const balance = caller?.diamonds || 0;

    const isSubActive = Boolean(
      caller?.matchSubscription?.active &&
      caller?.matchSubscription?.expiresAt &&
      new Date(caller.matchSubscription.expiresAt) > new Date()
    );
    const hasFreeCall = isSubActive && (caller?.matchSubscription?.freeCallsRemaining || 0) > 0;

    const hasMinuteBalance = hasFreeCall || coinsPerMinute <= 0 || balance >= coinsPerMinute;
    const canCall = hasMinuteBalance;

    let reason: string | undefined;
    if (!hasMinuteBalance) {
      reason = `You need at least ${coinsPerMinute.toLocaleString()} Diamonds for 1 minute`;
    }

    return {
      coinsPerMinute,
      diamondsPerMinute: coinsPerMinute,
      balance,
      canCall,
      reason,
      minBalance: hasFreeCall ? 0 : coinsPerMinute,
      hasFreeCall,
      freeCallsRemaining: caller?.matchSubscription?.freeCallsRemaining || 0,
      hostNickname: host.nickname,
      hostAvatar: host.avatar,
    };
  },

  /**
   * Create a ringing call invitation.
   * For 1:1 calls, lock in the dynamic per-minute diamond price.
   * source: 'profile' | 'messenger' — tracked for analytics.
   */
  async createCall(
    initiatorId: string,
    recipientIds: string[],
    type: 'audio' | 'video' = 'audio',
    source: 'profile' | 'messenger' = 'messenger'
  ) {
    const recipients = [...new Set(recipientIds.filter((id) => id && id !== initiatorId))];
    if (recipients.length === 0) throw new AppError('No recipients specified', 400);
    if (recipients.length + 1 > MAX_CALL_PARTICIPANTS) {
      throw new AppError(`Group call supports up to ${MAX_CALL_PARTICIPANTS} participants`, 400);
    }

    const found = await User.find({ _id: { $in: recipients } }).select('_id role callPricePerMinute').lean();
    if (found.length !== recipients.length) throw new AppError('One or more users not found', 404);

    // For 1:1 calls, determine the pricing based on recipient's callPricePerMinute.
    let hostId: string | undefined;
    let audienceId: string | undefined;
    let coinsPerMinute = 0;
    let isFreeMinuteApplied = false;

    if (recipients.length === 1) {
      const recipient = found[0] as any;
      const initiator = (await User.findById(initiatorId).select('role coins diamonds matchSubscription').lean()) as any;

      const rate = typeof recipient.callPricePerMinute === 'number' ? recipient.callPricePerMinute : 1000;
      if (rate > 0) {
        hostId = String(recipient._id);
        audienceId = initiatorId;
        coinsPerMinute = rate;

        const isSubActive = Boolean(
          initiator?.matchSubscription?.active &&
          initiator?.matchSubscription?.expiresAt &&
          new Date(initiator.matchSubscription.expiresAt) > new Date()
        );
        const freeCalls = initiator?.matchSubscription?.freeCallsRemaining || 0;

        if (isSubActive && freeCalls > 0) {
          isFreeMinuteApplied = true;
          // Deduct 1 free call from allowance
          await User.updateOne(
            { _id: initiatorId },
            { $inc: { 'matchSubscription.freeCallsRemaining': -1 } }
          );
        } else {
          const audienceDiamonds = initiator?.diamonds || 0;
          if (audienceDiamonds < coinsPerMinute) {
            throw new AppError(`Insufficient Diamonds for 1 minute at ${coinsPerMinute.toLocaleString()} Diamonds/min`, 402);
          }
        }
      }
    }

    // Debounce duplicate requests: Check for recent ringing call initiated by same user to same recipient
    if (recipients.length === 1) {
      const recentExistingCall = await Call.findOne({
        initiatorId,
        recipientIds: recipients[0],
        status: 'ringing',
        createdAt: { $gte: new Date(Date.now() - 7000) },
      });
      if (recentExistingCall) {
        console.log(`[createCall] Reusing existing ringing call ${recentExistingCall._id} to debounce duplicate call request`);
        const existingToken = generateAgoraToken(recentExistingCall.channel, 0, 'publisher');
        return {
          callId: recentExistingCall._id.toString(),
          channel: recentExistingCall.channel,
          type: recentExistingCall.type,
          token: existingToken,
          coinsPerMinute: recentExistingCall.coinsPerMinute || 0,
          freeMinuteUsed: recentExistingCall.freeMinuteUsed || false,
        };
      }
    }

    // Close any previous ringing call I initiated (idempotent per initiator) and record them as missed
    try {
      const previousRinging = await Call.find({ initiatorId, status: 'ringing' });
      for (const prev of previousRinging) {
        prev.status = 'missed';
        prev.endedAt = new Date();
        prev.endReason = 'MISSED';
        await prev.save();
        this._recordCallHistoryMessage(prev, 'missed', initiatorId).catch(() => {});
        for (const rId of (prev.recipientIds || [])) {
          pushNotificationService.sendCallCancelledPush(String(rId), prev._id.toString()).catch(() => {});
        }
      }
    } catch {}

    const channel = `call_${crypto.randomUUID().slice(0, 8)}_${Date.now()}`;
    const participants = [initiatorId, ...recipients];
    const isGroup = recipients.length > 1;
    const maxParticipants = isGroup ? MAX_CALL_PARTICIPANTS : 2;
    const call = await Call.create({
      participants,
      recipientIds: recipients,
      initiatorId,
      channel,
      type,
      callSource: source,
      status: 'ringing',
      maxParticipants,
      isFreeMinuteApplied,
      freeMinuteUsed: false,
      ...(hostId && { hostId, audienceId, coinsPerMinute }),
    });

    const token = generateAgoraToken(channel, 0, 'publisher');
    const callId = call._id.toString();

    const initiatorProfile = await User.findById(initiatorId).select('nickname avatar equippedFrame equipped').lean() as any;
    const invite = {
      callId,
      channel,
      type,
      callSource: source,
      initiatorId,
      token,
      initiator: initiatorProfile
        ? {
            nickname: initiatorProfile.nickname,
            avatar: initiatorProfile.avatar,
            equippedFrame: initiatorProfile.equippedFrame || initiatorProfile.equipped?.avatar_frame || null,
          }
        : undefined,
      participantCount: participants.length,
      maxParticipants: MAX_CALL_PARTICIPANTS,
      coinsPerMinute,
      isFreeMinuteApplied,
    };
    let recipientOnline = false;
    try {
      const io = getIO();
      if (io && recipients.length === 1) {
        const room = io.sockets.adapter.rooms.get(`user:${recipients[0]}`);
        if (room && room.size > 0) {
          recipientOnline = true;
        }
      }
    } catch {}

    for (const id of recipients) {
      emitSafe('call:invite', `user:${id}`, invite);
      pushNotificationService.sendIncomingCallPush(id, {
        callId,
        channel,
        type,
        initiatorId,
        initiatorName: initiatorProfile?.nickname || 'User',
        initiatorAvatar: initiatorProfile?.avatar || '',
        token,
        coinsPerMinute,
      }).catch((err) => console.warn('[call] Error sending incoming call push:', err));
    }

    if (!recipientOnline) {
      emitSafe('call:calling', `user:${initiatorId}`, { callId, recipientId: recipients[0], online: false });
    }

    // Auto-timeout unanswered ringing call after 60 seconds on server (for both audio and video calls)
    setTimeout(async () => {
      try {
        const c = await Call.findById(callId);
        if (c && c.status === 'ringing') {
          console.log(`[call] 60s ring timeout reached for call ${callId}, terminating as missed`);
          await this.endCall(callId, initiatorId, 'missed');
        }
      } catch (err) {
        console.warn('[call] 60s ring timeout error:', err);
      }
    }, 60_000);

    return {
      callId,
      channel,
      type,
      token,
      participantCount: participants.length,
      maxParticipants: MAX_CALL_PARTICIPANTS,
      coinsPerMinute,
      isFreeMinuteApplied,
      recipientOnline,
    };
  },

  /** Callee accepts an invite — mark active and hand them a token. */
  async acceptCall(callId: string, userId: string) {
    const call = await Call.findOne({ _id: callId, participants: userId });
    if (!call) throw new AppError('Call not found', 404);
    if (call.status !== 'ringing' && call.status !== 'active') {
      throw new AppError('Call is no longer ringing', 400);
    }
    if (call.status === 'ringing' && call.initiatorId.toString() === userId) {
      throw new AppError('Caller cannot accept their own call', 400);
    }

    call.status = 'active';
    if (!call.startedAt) call.startedAt = new Date();
    if (!call.participants.some((p) => p.toString() === userId)) {
      call.participants.push(userId as any);
    }

    // Prepaid System: Deduct Minute 1 upfront immediately as the call connects
    let audienceDiamonds: number | undefined;
    let audienceCoins: number | undefined;
    let isLowBalance = false;
    let minutesRemaining = 0;

    if (call.audienceId && call.coinsPerMinute > 0 && call.minutesBilled === 0) {
      // Deduct DIAMONDS from caller (1 diamond = 1 coin) + Wealth EXP
      const audience = await User.findOneAndUpdate(
        { _id: call.audienceId, diamonds: { $gte: call.coinsPerMinute } },
        { $inc: { diamonds: -call.coinsPerMinute, wealthExp: call.coinsPerMinute } },
        { new: true }
      );

      if (!audience) {
        call.status = 'ended';
        call.endedAt = new Date();
        call.endReason = 'INSUFFICIENT_COINS';
        await call.save();
        emitSafe('call:coins-finished', `user:${call.audienceId.toString()}`, { callId });
        emitSafe('call:diamonds-finished', `user:${call.audienceId.toString()}`, { callId });
        throw new AppError('Caller has insufficient diamonds for the first minute', 402);
      }

      const callerWealthLevel = await syncCallerWealthLevel(audience);

      call.minutesBilled = 1;
      call.totalCoins = call.coinsPerMinute;

      await Transaction.create({
        userId: call.audienceId,
        type: 'call_payment' as const,
        amount: call.coinsPerMinute,
        currency: 'diamond' as const,
        sourceType: 'call',
        targetId: call.hostId,
        targetModel: 'User',
        status: 'completed' as const,
        description: `1:1 call billing (prepaid) — minute 1`,
      });

      audienceDiamonds = audience.diamonds;
      audienceCoins = audience.coins;
      minutesRemaining = Math.floor(audience.diamonds / call.coinsPerMinute);
      isLowBalance = minutesRemaining <= 1;

      emitSafe('balance:update', `user:${call.audienceId.toString()}`, {
        diamonds: audience.diamonds,
        coins: audience.coins,
        wealthExp: audience.wealthExp,
        wealthLevel: callerWealthLevel,
        minutesBilled: 1,
        totalCoins: call.coinsPerMinute,
        isLowBalance,
        minutesRemaining,
      });
    }

    await call.save();

    const token = generateAgoraToken(call.channel, 0, 'publisher');
    const callIdStr = call._id.toString();

    const acceptPayload = {
      callId: callIdStr,
      channel: call.channel,
      type: call.type,
      token,
      coinsPerMinute: call.coinsPerMinute,
      diamondsPerMinute: call.coinsPerMinute,
      audienceDiamonds,
      audienceCoins,
      minutesBilled: call.minutesBilled,
      isLowBalance,
      minutesRemaining,
    };
    emitSafe('call:accept', `user:${call.initiatorId.toString()}`, acceptPayload);
    emitSafe('call:accept', `call:${callIdStr}`, acceptPayload);

    const profile = await getDisplayProfile(userId);
    emitSafe('call:member-joined', `call:${callIdStr}`, {
      callId: callIdStr,
      ...profile,
    });

    return {
      callId: callIdStr,
      channel: call.channel,
      type: call.type,
      token,
      coinsPerMinute: call.coinsPerMinute,
      diamondsPerMinute: call.coinsPerMinute,
      audienceDiamonds,
      audienceCoins,
      minutesBilled: call.minutesBilled,
      isLowBalance,
      minutesRemaining,
    };
  },

  /** Join an active call (the "Join" option) — max 10 enforced here. */
  async joinCall(callId: string, userId: string) {
    const call = await Call.findOne({ _id: callId });
    if (!call) throw new AppError('Call not found', 404);
    if (call.status !== 'active') throw new AppError('Call is no longer active', 400);

    if (!call.participants.some((p) => p.toString() === userId)) {
      if (call.participants.length >= call.maxParticipants) {
        throw new AppError('Call is full', 400);
      }
      call.participants.push(userId as any);
      await call.save();
    }

    const token = generateAgoraToken(call.channel, 0, 'publisher');
    const callIdStr = call._id.toString();

    const profile = await getDisplayProfile(userId);
    emitSafe('call:member-joined', `call:${callIdStr}`, { callId: callIdStr, ...profile });

    return {
      callId: callIdStr,
      channel: call.channel,
      type: call.type,
      token,
      participantCount: call.participants.length,
      maxParticipants: call.maxParticipants,
      coinsPerMinute: call.coinsPerMinute,
    };
  },

  /**
   * Backend-controlled per-minute billing tick.
   *
  /**
   * Backend-controlled per-minute billing tick.
   *
   * Called by the server-side interval (or by the client as a heartbeat).
   * Uses atomic findOneAndUpdate so that the same minute cannot be double-spent.
   *
   * Returns the new audience balance so the client can update the UI.
   */
  async billingTick(callId: string, _requestingUserId: string) {
    try {
      // Re-fetch the call
      const call = await Call.findOne({ _id: callId, status: 'active' });
      if (!call) return null;

      // Only priced 1:1 calls need billing
      if (!call.audienceId || !call.hostId || call.coinsPerMinute <= 0) {
        return null;
      }

      const audienceId = call.audienceId.toString();

      // Free 1st minute under 1:1 Subscription Card
      if (call.isFreeMinuteApplied && !call.freeMinuteUsed) {
        call.freeMinuteUsed = true;
        call.minutesBilled += 1;
        // 0 diamonds charged for minute 1!
        await call.save();

        const audience = await User.findById(audienceId).select('coins diamonds');
        const audienceDiamonds = audience?.diamonds || 0;
        const minutesRemaining = Math.floor(audienceDiamonds / call.coinsPerMinute);

        emitSafe('balance:update', `user:${audienceId}`, {
          diamonds: audienceDiamonds,
          coins: audience?.coins || 0,
          minutesBilled: call.minutesBilled,
          totalCoins: call.totalCoins,
          isLowBalance: minutesRemaining <= 1,
          minutesRemaining,
          isFreeMinute: true,
        });

        return {
          coinsFinished: false,
          diamondsFinished: false,
          audienceDiamonds,
          audienceCoins: audience?.coins || 0,
          minutesBilled: call.minutesBilled,
          totalCoins: call.totalCoins,
          isLowBalance: minutesRemaining <= 1,
          minutesRemaining,
          isFreeMinute: true,
        };
      }

      // Atomic deduction in DIAMONDS — only deduct if caller has enough diamonds
      const audience = await User.findOneAndUpdate(
        {
          _id: audienceId,
          diamonds: { $gte: call.coinsPerMinute },
        },
        { $inc: { diamonds: -call.coinsPerMinute, wealthExp: call.coinsPerMinute } },
        { new: true }
      );

      if (!audience) {
        // Audience has run out of diamonds → end the call
        await this._endCallInsufficientCoins(callId, audienceId);
        return { coinsFinished: true, diamondsFinished: true };
      }

      const newWealthLevel = await syncCallerWealthLevel(audience);

      // Update billing tallies on the call record
      call.minutesBilled += 1;
      call.totalCoins += call.coinsPerMinute;
      await call.save();

      // Record audience payment transaction in diamonds
      await Transaction.create({
        userId: audienceId,
        type: 'call_payment' as const,
        amount: call.coinsPerMinute,
        currency: 'diamond' as const,
        sourceType: 'call',
        targetId: call.hostId,
        targetModel: 'User',
        status: 'completed' as const,
        description: `1:1 call billing — minute ${call.minutesBilled}`,
      });

      const minutesRemaining = Math.floor(audience.diamonds / call.coinsPerMinute);
      const isLowBalance = minutesRemaining <= 1;

      // Emit live balance update to the audience
      emitSafe('balance:update', `user:${audienceId}`, {
        diamonds: audience.diamonds,
        coins: audience.coins,
        wealthExp: audience.wealthExp,
        wealthLevel: newWealthLevel,
        minutesBilled: call.minutesBilled,
        totalCoins: call.totalCoins,
        isLowBalance,
        minutesRemaining,
      });

      return {
        coinsFinished: false,
        diamondsFinished: false,
        audienceDiamonds: audience.diamonds,
        audienceCoins: audience.coins,
        minutesBilled: call.minutesBilled,
        totalCoins: call.totalCoins,
        isLowBalance,
        minutesRemaining,
      };
    } catch (err) {
      console.error('[call] Error in billingTick:', err);
      return null;
    }
  },

  /** Internal helper — force-end a call due to insufficient diamonds/coins. */
  async _endCallInsufficientCoins(callId: string, audienceId: string) {
    const call = await Call.findOne({ _id: callId });
    if (!call || call.status === 'ended') return;

    call.status = 'ended';
    call.endedAt = new Date();
    call.endReason = 'INSUFFICIENT_COINS';
    await call.save();

    // Finalize earnings
    await callService.finalizeCallBilling(callId);

    // Record call history in conversation
    this._recordCallHistoryMessage(call, 'ended', audienceId).catch(() => {});

    // Notify all participants
    const callIdStr = call._id.toString();
    const endPayload = {
      callId: callIdStr,
      outcome: 'ended',
      reason: 'INSUFFICIENT_COINS',
    };
    for (const p of call.participants as any[]) {
      emitSafe('call:end', `user:${p.toString()}`, endPayload);
    }
    emitSafe('call:coins-finished', `user:${audienceId}`, { callId: callIdStr });
    emitSafe('call:diamonds-finished', `user:${audienceId}`, { callId: callIdStr });
  },

  /**
   * Finalize call billing — idempotent (guarded by `finalized` flag).
   *
   * User call payment in diamonds (1 diamond = 1 coin).
   * Commission is distributed just like live gifts:
   * - Host receives 70% in coins
   * - Agency agent receives 4% to 20% level-wise in coins
   * - Admin / Platform receives remaining 10% to 26% (or 30% if no agency) in coins
   */
  async finalizeCallBilling(callId: string) {
    try {
      // Atomic lock — only process if not already finalized
      const call = await Call.findOneAndUpdate(
        { _id: callId, finalized: false, coinsPerMinute: { $gt: 0 } },
        { $set: { finalized: true } },
        { new: true }
      );

      if (!call) {
        // Already finalized or not a priced call
        return null;
      }

      if (call.totalCoins <= 0) {
        // Nothing was charged — check if free minute was applied
        if (call.startedAt && call.audienceId) {
          if (call.isFreeMinuteApplied) {
            // Free 1st minute under 1:1 subscription! No diamonds deducted
            call.minutesBilled = 1;
            call.totalCoins = 0;
            await call.save();
            return { totalCoins: 0, hostEarning: 0, isFree: true };
          }

          const chargedDiamonds = call.coinsPerMinute;

          // Deduct from audience diamonds + Wealth EXP
          const chargedAudience = await User.findOneAndUpdate(
            { _id: call.audienceId, diamonds: { $gte: chargedDiamonds } },
            { $inc: { diamonds: -chargedDiamonds, wealthExp: chargedDiamonds } },
            { new: true }
          );

          if (chargedAudience) {
            await syncCallerWealthLevel(chargedAudience);
            call.minutesBilled = 1;
            call.totalCoins = chargedDiamonds;
            await call.save();

            await Transaction.create({
              userId: call.audienceId,
              type: 'call_payment' as const,
              amount: chargedDiamonds,
              currency: 'diamond' as const,
              sourceType: 'call',
              targetId: call.hostId,
              targetModel: 'User',
              status: 'completed' as const,
              description: `1:1 call — minimum 1 minute charge`,
            });
          }
        } else {
          return null;
        }
      }

      const totalDiamonds = call.totalCoins; // 1 diamond = 1 coin
      if (totalDiamonds <= 0) return null;

      const host = await User.findById(call.hostId);
      if (!host) return null;

      // Resolve agency & agent if host is associated with an agency
      let agency: any = null;
      let agentUser: any = null;

      if (host.agencyId) {
        agency = await Agency.findOne({ _id: host.agencyId, isBanned: { $ne: true } });
      }
      if (!agency) {
        agency = await Agency.findOne({ hosts: host._id, isBanned: { $ne: true } });
      }
      if (!agency) {
        agency = await Agency.findOne({ agentId: host._id, isBanned: { $ne: true } });
      }

      if (agency && agency.agentId) {
        agentUser = await User.findById(agency.agentId);
        if (!host.agencyId) {
          await User.updateOne({ _id: host._id }, { $set: { agencyId: agency._id } });
          host.agencyId = agency._id;
        }
        if (agency.hosts && !agency.hosts.some((h: any) => h.toString() === host._id.toString())) {
          await Agency.updateOne({ _id: agency._id }, { $addToSet: { hosts: host._id } });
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

      // Exact Inbox Call distribution (1 diamond = 1 coin):
      // Case A (hasAgency === true): 70% Host, 20% Agency, 10% Admin/Company
      // Case B (hasAgency === false): 70% Host, 0% Agency, 30% Admin/Company
      const hasAgency = Boolean(agency && agentUser);
      const hostCoins = Math.floor(totalDiamonds * 0.70);
      const agencyCoins = hasAgency ? Math.floor(totalDiamonds * 0.20) : 0;
      const adminCoins = totalDiamonds - hostCoins - agencyCoins;
      const agencyShareRate = hasAgency ? 0.20 : 0;
      const adminShareRate = hasAgency ? 0.10 : 0.30;
      const splitMetadata = {
        grossAmount: totalDiamonds,
        hostShare: hostCoins,
        agencyShare: agencyCoins,
        platformShare: adminCoins,
        hostPercent: 70,
        agencyPercent: hasAgency ? 20 : 0,
        platformPercent: hasAgency ? 10 : 30,
        ...(agency?._id && { agencyId: agency._id }),
      };

      // 1. Host receives 70% coins
      await User.findOneAndUpdate(
        { _id: call.hostId },
        {
          $inc: { coins: hostCoins },
        }
      );

      // Format call duration as MM:SS for contribution log
      const durationSec = Math.max(
        0,
        call.endedAt && call.startedAt
          ? Math.floor((new Date(call.endedAt).getTime() - new Date(call.startedAt).getTime()) / 1000)
          : (call.minutesBilled || 0) * 60
      );
      const mm = String(Math.floor(durationSec / 60)).padStart(2, '0');
      const ss = String(durationSec % 60).padStart(2, '0');
      const callDurationFormatted = `${mm}:${ss}`;
      const callerUser = await User.findById(call.audienceId).select('nickname avatar').lean();

      // Record host earning transaction in coins (70% net share)
      await Transaction.create({
        userId: call.hostId,
        type: 'inbox_call' as const,
        amount: hostCoins,
        currency: 'coin' as const,
        sourceType: 'call',
        targetId: call.audienceId,
        targetModel: 'User',
        status: 'completed' as const,
        split: {
          ...splitMetadata,
          callDuration: callDurationFormatted,
          callerUsername: callerUser?.nickname || 'User',
          callerAvatar: callerUser?.avatar || '',
          hostEarnedCoins: hostCoins,
        },
        description: `1:1 inbox call earning — ${callDurationFormatted} (${hostCoins} coins, 70% share)`,
      });

      // 2. Agency's 20% coin share flows directly into the Agent's account
      if (agentUser && agencyCoins > 0) {
        await User.findOneAndUpdate(
          { _id: agentUser._id },
          { $inc: { coins: agencyCoins } }
        );

        await Transaction.create({
          userId: agentUser._id,
          type: 'inbox_call' as const,
          amount: agencyCoins,
          currency: 'coin' as const,
          sourceType: 'call',
          targetId: call.hostId,
          targetModel: 'User',
          status: 'completed' as const,
          split: splitMetadata,
          description: `1:1 inbox call agency commission — ${call.minutesBilled} min from host ${host.nickname || host._id} (20% share)`,
        });

        emitSafe('balance:update', `user:${agentUser._id.toString()}`, {
          coins: (agentUser.coins || 0) + agencyCoins,
        });
      }

      // Increment agency total contribution and sync agency level
      if (agency) {
        const newContrib = (agency.totalContribution || 0) + totalDiamonds;
        const levelInfo = calculateAgencyLevel(newContrib, agency.totalLiveHours || 0);
        const newLevel = Math.max(agency.level || 1, levelInfo.level);
        await Agency.updateOne(
          { _id: agency._id },
          {
            $inc: { totalContribution: totalDiamonds },
            $set: { level: newLevel }
          }
        );
      }

      // 3. Platform wallet receives admin cut in coins
      if (adminCoins > 0) {
        const platform = await PlatformWallet.getWallet();
        await PlatformWallet.updateOne({ _id: platform._id }, { $inc: { coins: adminCoins } });
      }

      // Record finalized amounts on the call
      call.hostEarning = hostCoins;
      call.agencyCommission = agencyCoins;
      call.companyCommission = adminCoins;
      await call.save();

      // Distribute 10% Lifetime Referral Commission to inviter if qualified (25+ invites)
      if (call.hostId && hostCoins > 0) {
        referralService.distributeInviterLifetimeCommission(
          call.hostId.toString(),
          hostCoins,
          `1:1 Call (${call.minutesBilled} min)`
        ).catch((err) => console.error('[Referral] Call commission error:', err));
      }

      // Emit updated balance to host & audience
      const [updatedHost, audience] = await Promise.all([
        User.findById(call.hostId).select('coins diamonds wealthExp wealthLevel liveExp liveLevel').lean(),
        call.audienceId ? User.findById(call.audienceId).select('coins diamonds wealthExp wealthLevel liveExp liveLevel').lean() : null,
      ]);
      if (updatedHost) {
        emitSafe('balance:update', `user:${call.hostId!.toString()}`, {
          coins: updatedHost.coins,
          diamonds: updatedHost.diamonds,
          wealthExp: updatedHost.wealthExp,
          wealthLevel: updatedHost.wealthLevel,
          liveExp: updatedHost.liveExp,
          liveLevel: updatedHost.liveLevel,
        });
      }
      if (audience) {
        emitSafe('balance:update', `user:${call.audienceId!.toString()}`, {
          coins: audience.coins,
          diamonds: audience.diamonds,
          wealthExp: audience.wealthExp,
          wealthLevel: audience.wealthLevel,
          liveExp: audience.liveExp,
          liveLevel: audience.liveLevel,
        });
      }

      return {
        totalDiamonds,
        hostEarning: hostCoins,
        agencyCommission: agencyCoins,
        companyCommission: adminCoins,
        minutesBilled: call.minutesBilled,
      };
    } catch (err) {
      console.error('[call] Error in finalizeCallBilling:', err);
      return null;
    }
  },

  /** Reject / cancel / hang up — idempotent, group-aware fan-out. */
  async endCall(
    callId: string,
    userId: string,
    outcome: 'rejected' | 'ended' | 'missed' = 'ended'
  ) {
    const call = await Call.findOne({ _id: callId, participants: userId });
    if (!call) throw new AppError('Call not found', 404);
    if (call.status === 'ended' || call.status === 'missed') {
      return { callId: call._id.toString(), status: call.status };
    }

    const callIdStr = call._id.toString();
    const isInitiator = call.initiatorId.toString() === userId;

    if (isInitiator || outcome === 'rejected') {
      call.status = outcome === 'rejected' ? 'rejected' : 'ended';
      call.endedAt = new Date();
      call.endedById = userId as any;
      call.endReason = outcome === 'rejected' ? 'REJECTED' : 'HANGUP';
      await call.save();

      const others = (call.participants as any[])
        .map((p) => p.toString())
        .filter((id) => id !== userId);

      const endPayload = { callId: callIdStr, outcome: call.status, endedById: userId };
      for (const id of others) {
        emitSafe('call:end', `user:${id}`, endPayload);
        pushNotificationService.sendCallCancelledPush(id, callIdStr).catch(() => {});
      }
      emitSafe('call:member-left', `call:${callIdStr}`, { callId: callIdStr, userId });

      // Finalize billing if this was a priced call
      if (call.hostId && call.audienceId && call.coinsPerMinute > 0) {
        callService.finalizeCallBilling(callIdStr).catch((err) =>
          console.error('[call] finalizeCallBilling error:', err)
        );
      }

      // Record call history in conversation
      this._recordCallHistoryMessage(call, outcome, userId).catch((err) =>
        console.error('[call] recordCallHistoryMessage error:', err)
      );
    } else {
      call.participants = call.participants.filter((p) => p.toString() !== userId) as any;

      if (call.participants.length >= 2) {
        await call.save();
        emitSafe('call:member-left', `call:${callIdStr}`, { callId: callIdStr, userId });
      } else {
        call.status = 'ended';
        call.endedAt = new Date();
        call.endedById = userId as any;
        call.endReason = 'HANGUP';
        await call.save();

        const lastId = call.participants[0]?.toString();
        if (lastId) {
          emitSafe('call:end', `user:${lastId}`, { callId: callIdStr, outcome: 'ended', endedById: userId });
        }
        emitSafe('call:member-left', `call:${callIdStr}`, { callId: callIdStr, userId });

        // Finalize billing
        if (call.hostId && call.audienceId && call.coinsPerMinute > 0) {
          callService.finalizeCallBilling(callIdStr).catch((err) =>
            console.error('[call] finalizeCallBilling error:', err)
          );
        }

        // Record call history in conversation
        this._recordCallHistoryMessage(call, outcome, userId).catch((err) =>
          console.error('[call] recordCallHistoryMessage error:', err)
        );
      }
    }

    return { callId: callIdStr, status: call.status };
  },

  /** Record 1:1 call history as a ChatMessage in the conversation */
  async _recordCallHistoryMessage(call: any, outcome: string, endedByUserId: string) {
    try {
      if (!call) return;

      const callId = call._id?.toString?.() || String(call._id || '');
      if (callId) {
        // Atomic lock to ensure call history is recorded exactly once per call session
        const updated = await Call.findOneAndUpdate(
          { _id: callId, recordedInChat: { $ne: true } },
          { $set: { recordedInChat: true } },
          { new: true }
        );
        if (!updated) {
          // Already recorded
          return;
        }
      }

      // Collect all unique participant IDs from all call fields
      const pSet = new Set<string>();
      if (call.initiatorId) pSet.add(call.initiatorId.toString());
      if (endedByUserId) pSet.add(endedByUserId.toString());
      if (call.hostId) pSet.add(call.hostId.toString());
      if (call.audienceId) pSet.add(call.audienceId.toString());
      if (Array.isArray(call.participants)) {
        for (const p of call.participants) {
          if (p) pSet.add(p.toString());
        }
      }
      if (Array.isArray(call.recipientIds)) {
        for (const r of call.recipientIds) {
          if (r) pSet.add(r.toString());
        }
      }

      const uniqueParticipants = Array.from(pSet).filter(Boolean);
      if (uniqueParticipants.length === 2) {
        const initiatorId = String(call.initiatorId || uniqueParticipants[0]);
        const recipientId = String(uniqueParticipants.find((id) => id !== initiatorId) || uniqueParticipants[1]);

        const chat = await chatService.getOrCreateChat(initiatorId, recipientId);
        if (chat && chat._id) {
          let callStatus: 'completed' | 'missed' | 'rejected' | 'cancelled' = 'completed';
          let durationSeconds = 0;
          const isVideo = call.type === 'video';
          let label = isVideo ? 'Video call' : 'Audio call';

          if (outcome === 'rejected' || call.status === 'rejected') {
            callStatus = 'rejected';
            label = `${label} declined`;
          } else if (call.startedAt) {
            callStatus = 'completed';
            const end = call.endedAt ? new Date(call.endedAt).getTime() : Date.now();
            const start = new Date(call.startedAt).getTime();
            durationSeconds = Math.max(1, Math.floor((end - start) / 1000));
            const mins = Math.floor(durationSeconds / 60);
            const secs = durationSeconds % 60;
            const timeFormatted = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
            label = `${label} (${timeFormatted})`;
          } else {
            const wasEndedByInitiator = endedByUserId === initiatorId;
            callStatus = wasEndedByInitiator ? 'cancelled' : 'missed';
            label = callStatus === 'cancelled' ? `Cancelled ${label.toLowerCase()}` : `Missed ${label.toLowerCase()}`;
          }

          const callMsg = await ChatMessage.create({
            chatId: chat._id,
            senderId: initiatorId,
            message: label,
            kind: 'call',
            callType: call.type || 'audio',
            callDuration: durationSeconds,
            callStatus,
            read: false,
            delivered: true,
            status: 'delivered',
          });

          chat.lastMessage = isVideo ? `📹 ${label}` : `📞 ${label}`;
          chat.lastMessageAt = new Date();
          chat.lastMessageBy = initiatorId as any;
          await chat.save();

          // Socket broadcast to both participants in the chat
          try {
            const io = getIO();
            const msgObj = callMsg.toObject();
            io.to(`user:${initiatorId}`).emit('chat:message', { chatId: chat._id.toString(), message: msgObj });
            io.to(`user:${recipientId}`).emit('chat:message', { chatId: chat._id.toString(), message: msgObj });
          } catch (sockErr) {
            console.error('[call] Socket emit error:', sockErr);
          }
        }
      }
    } catch (err) {
      console.error('[call] Error recording call history message:', err);
    }
  },

  /** Active, joinable calls for the "Join" lobby (excludes my own and 1:1 calls). */
  async getActiveCalls(userId: string) {
    const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);
    // Auto-expire calls stuck in active or ringing status for more than 30 minutes without updates
    await Call.updateMany(
      {
        status: { $in: ['active', 'ringing'] },
        updatedAt: { $lt: thirtyMinutesAgo },
      },
      {
        $set: {
          status: 'ended',
          endedAt: new Date(),
          endReason: 'TIMEOUT',
        },
      }
    ).catch(() => {});

    // Only return TRUE group calls (maxParticipants > 2) where the user is NOT already a participant
    const calls = await Call.find({
      status: 'active',
      maxParticipants: { $gt: 2 },
      initiatorId: { $ne: userId },
      participants: { $nin: [userId] },
      $expr: { $lt: [{ $size: '$participants' }, '$maxParticipants'] },
    })
      .sort({ startedAt: -1 })
      .limit(20)
      .populate('participants initiatorId', 'nickname avatar uid verification');

    return calls.map((call) => ({
      callId: call._id.toString(),
      type: call.type,
      startedAt: call.startedAt,
      participants: (call.participants as any[]).map((p) => ({
        _id: p._id.toString(),
        uid: p.uid,
        nickname: p.nickname,
        avatar: p.avatar,
      })),
      maxParticipants: call.maxParticipants,
    }));
  },

  /** Current call session for a participant (re-entry / roster). */
  async getCallById(callId: string, userId: string) {
    const call = await Call.findOne({ _id: callId, participants: userId })
      .populate('participants initiatorId', 'nickname avatar uid verification');

    if (!call) throw new AppError('Call not found', 404);

    return {
      callId: call._id.toString(),
      channel: call.channel,
      type: call.type,
      status: call.status,
      token: generateAgoraToken(call.channel, 0, 'publisher'),
      participantCount: call.participants.length,
      maxParticipants: call.maxParticipants,
      coinsPerMinute: call.coinsPerMinute,
      participants: (call.participants as any[]).map((p) => ({
        _id: p._id.toString(),
        uid: p.uid,
        nickname: p.nickname,
        avatar: p.avatar,
      })),
    };
  },
};
