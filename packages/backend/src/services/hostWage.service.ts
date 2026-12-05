import { Types } from 'mongoose';
import { User, LiveStream, Transaction, HostWageCycle, HostWageDaily } from '../models';
import { AppError } from '../middleware/errorHandler';
import { getIO } from '../socket';
import { notificationService } from './notification.service';
import { getBangladeshDayBounds } from '../utils/date';
import {
  BASE_HOURLY_RATE,
  CYCLE_DAYS,
  HOST_WAGE_TIERS,
  MINUTES_PER_HOUR,
  computeTier,
} from '../constants/hostWageTiers';

const BD_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const CYCLE_MS = CYCLE_DAYS * DAY_MS;

function formatDdMmBd(date: Date): string {
  const bd = new Date(date.getTime() + BD_OFFSET_MS);
  return `${bd.getUTCDate()}/${bd.getUTCMonth() + 1}`;
}

export function formatCycleLabel(cycleStart: Date, cycleEnd: Date): string {
  // cycleEnd is exclusive (00:00 of day 8), so subtract 1ms for inclusive display end date
  const inclusiveEnd = new Date(cycleEnd.getTime() - 1);
  return `${formatDdMmBd(cycleStart)} - ${formatDdMmBd(inclusiveEnd)}`;
}

export const hostWageService = {
  /**
   * Eligibility: ONLY hosts with a Female ID verified via face verification.
   */
  isEligible(
    user: { gender?: string; verification?: { faceVerified?: boolean; verified?: boolean } } | null | undefined
  ): boolean {
    return Boolean(
      user &&
        user.gender === 'female' &&
        (user.verification?.faceVerified === true || user.verification?.verified === true)
    );
  },

  /**
   * Lazily resolves or creates the user's current 7-day cycle (rolling 7 days from first eligible day).
   * Automatically resets every 7 days in Asia/Dhaka without cron dependency.
   */
  async getOrCreateActiveCycle(userId: string, now: Date = new Date()) {
    const existing = await HostWageCycle.findOne({
      userId,
      cycleStart: { $lte: now },
      cycleEnd: { $gt: now },
    });
    if (existing) return existing;

    const latest = await HostWageCycle.findOne({ userId }).sort({ cycleEnd: -1 });
    let cycleStart: Date;

    if (latest && now.getTime() >= latest.cycleEnd.getTime()) {
      const elapsedCycles = Math.floor((now.getTime() - latest.cycleEnd.getTime()) / CYCLE_MS);
      cycleStart = new Date(latest.cycleEnd.getTime() + elapsedCycles * CYCLE_MS);
    } else {
      cycleStart = getBangladeshDayBounds(now).start;
    }

    const cycleEnd = new Date(cycleStart.getTime() + CYCLE_MS);
    const cycleKey = `${getBangladeshDayBounds(cycleStart).dateKey}_${getBangladeshDayBounds(new Date(cycleEnd.getTime() - 1)).dateKey}`;

    try {
      return await HostWageCycle.create({
        userId,
        cycleStart,
        cycleEnd,
        cycleKey,
        countedCoins: 0,
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        const doc = await HostWageCycle.findOne({ userId, cycleStart });
        if (doc) return doc;
      }
      throw err;
    }
  },

  /**
   * Sums gift coins received by the host during [cycleStart, cycleEnd).
   */
  async computeCycleCountedCoins(userId: string, cycleStart: Date, cycleEnd: Date): Promise<number> {
    const userObjId = new Types.ObjectId(String(userId));
    const agg = await Transaction.aggregate([
      {
        $match: {
          userId: userObjId,
          type: 'gift_receive',
          status: 'completed',
          createdAt: { $gte: cycleStart, $lt: cycleEnd },
        },
      },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]);
    return agg[0]?.total || 0;
  },

  /**
   * Computes real, completed live minutes for a host within [dayStart, dayEnd).
   * Only counts ended streams (`status === 'ended'` with `endedAt`), overlapping the day window.
   */
  async computeCompletedLiveMinutes(userId: string, dayStart: Date, dayEnd: Date): Promise<number> {
    const streams = await LiveStream.find({
      hostId: userId,
      status: 'ended',
      startedAt: { $lt: dayEnd },
      endedAt: { $gt: dayStart },
    })
      .select('startedAt endedAt')
      .lean();

    let totalMs = 0;
    const startMs = dayStart.getTime();
    const endMs = dayEnd.getTime();

    for (const s of streams) {
      if (!s.startedAt || !s.endedAt) continue;
      const overlapStart = Math.max(new Date(s.startedAt).getTime(), startMs);
      const overlapEnd = Math.min(new Date(s.endedAt).getTime(), endMs);
      if (overlapEnd > overlapStart) {
        totalMs += overlapEnd - overlapStart;
      }
    }

    return Math.floor(totalMs / 60000);
  },

  async getStatus(userId: string) {
    const user = await User.findById(userId).select('gender verification.faceVerified verification.verified').lean();
    if (!user) throw new AppError('User not found', 404);

    if (!this.isEligible(user)) {
      return { eligible: false as const };
    }

    const now = new Date();
    const cycle = await this.getOrCreateActiveCycle(userId, now);
    const countedCoins = await this.computeCycleCountedCoins(userId, cycle.cycleStart, cycle.cycleEnd);

    if (cycle.countedCoins !== countedCoins) {
      await HostWageCycle.updateOne({ _id: cycle._id }, { $set: { countedCoins } });
    }

    const tier = computeTier(countedCoins);
    const day = getBangladeshDayBounds(now);
    const liveMinutes = await this.computeCompletedLiveMinutes(userId, day.start, day.end);

    const daily = await HostWageDaily.findOne({ userId, date: day.dateKey }).lean();
    const claimedHours = daily?.claimedHours || 0;
    const rewardEarnedToday = daily?.rewardEarned || 0;

    const completedHours = Math.floor(liveMinutes / MINUTES_PER_HOUR);
    const claimableHours = Math.max(0, Math.min(completedHours, tier.maxHoursPerDay) - claimedHours);
    const maxHoursReached = claimedHours >= tier.maxHoursPerDay;
    const currentHourMinutes = maxHoursReached
      ? MINUTES_PER_HOUR
      : Math.max(0, Math.min(MINUTES_PER_HOUR, liveMinutes - claimedHours * MINUTES_PER_HOUR));

    return {
      eligible: true as const,
      dateKey: day.dateKey,
      cycleStart: cycle.cycleStart.toISOString(),
      cycleEnd: cycle.cycleEnd.toISOString(),
      cycleLabel: formatCycleLabel(cycle.cycleStart, cycle.cycleEnd),
      countedCoins,
      baseRate: BASE_HOURLY_RATE,
      currentTier: tier,
      tiers: HOST_WAGE_TIERS,
      liveMinutes,
      completedHours,
      claimedHours,
      maxHoursPerDay: tier.maxHoursPerDay,
      claimableHours,
      maxHoursReached,
      currentHourMinutes,
      targetMinutesPerHour: MINUTES_PER_HOUR,
      rewardEarnedToday,
    };
  },

  async claimHour(userId: string) {
    const user = await User.findById(userId).select('gender verification.faceVerified verification.verified coins diamonds');
    if (!user) throw new AppError('User not found', 404);

    if (!this.isEligible(user)) {
      throw new AppError('Hourly wage system is only available for verified female hosts', 403);
    }

    const now = new Date();
    const cycle = await this.getOrCreateActiveCycle(userId, now);
    const countedCoins = await this.computeCycleCountedCoins(userId, cycle.cycleStart, cycle.cycleEnd);

    if (cycle.countedCoins !== countedCoins) {
      await HostWageCycle.updateOne({ _id: cycle._id }, { $set: { countedCoins } });
    }

    const tier = computeTier(countedCoins);
    const day = getBangladeshDayBounds(now);
    const liveMinutes = await this.computeCompletedLiveMinutes(userId, day.start, day.end);
    const completedHours = Math.floor(liveMinutes / MINUTES_PER_HOUR);

    if (completedHours < 1) {
      throw new AppError('Complete at least 60 minutes of live streaming to claim', 400);
    }

    const allowedHours = Math.min(completedHours, tier.maxHoursPerDay);

    // Ensure daily record exists
    const dailyDoc = await HostWageDaily.findOneAndUpdate(
      { userId, date: day.dateKey },
      {
        $setOnInsert: { userId, date: day.dateKey, cycleId: cycle._id },
        $set: { liveMinutes },
      },
      { upsert: true, new: true }
    );

    if (dailyDoc.claimedHours >= tier.maxHoursPerDay) {
      throw new AppError('Daily maximum hours already claimed for your current tier', 400);
    }
    if (dailyDoc.claimedHours >= completedHours) {
      throw new AppError('No new completed live hour available to claim yet', 400);
    }

    const nextHourIndex = dailyDoc.claimedHours + 1;

    // Atomic guard: increment claimedHours only if still strictly below allowedHours
    const updatedDaily = await HostWageDaily.findOneAndUpdate(
      {
        _id: dailyDoc._id,
        claimedHours: { $lt: allowedHours },
      },
      {
        $inc: { claimedHours: 1, rewardEarned: tier.hourlyRate },
        $set: { liveMinutes },
        $push: {
          claims: {
            hourIndex: nextHourIndex,
            rate: tier.hourlyRate,
            tierThreshold: tier.threshold,
            claimedAt: now,
          },
        },
      },
      { new: true }
    );

    if (!updatedDaily) {
      throw new AppError('Hour already claimed or daily limit reached', 409);
    }

    // Credit wallet atomically; roll back daily claim if user update fails
    const updatedUser = await User.findOneAndUpdate(
      { _id: userId },
      { $inc: { coins: tier.hourlyRate } },
      { new: true }
    );

    if (!updatedUser) {
      await HostWageDaily.updateOne(
        { _id: dailyDoc._id },
        {
          $inc: { claimedHours: -1, rewardEarned: -tier.hourlyRate },
          $pop: { claims: 1 },
        }
      );
      throw new AppError('User not found', 404);
    }

    const tx = await Transaction.create({
      userId,
      type: 'daily_reward',
      amount: tier.hourlyRate,
      currency: 'coin',
      status: 'completed',
      description: `Hourly wage reward (${tier.label}, hour ${updatedDaily.claimedHours}/${tier.maxHoursPerDay})`,
    });

    // Link transactionId to the latest claim entry (best-effort)
    await HostWageDaily.updateOne(
      { _id: updatedDaily._id, 'claims.hourIndex': updatedDaily.claimedHours },
      { $set: { 'claims.$.transactionId': tx._id } }
    ).catch(() => {});

    try {
      getIO()
        .to(`user:${userId}`)
        .emit('balance:update', { coins: updatedUser.coins, diamonds: updatedUser.diamonds });
    } catch {
      /* socket not initialized */
    }

    try {
      await notificationService.createNotification(
        userId,
        'system',
        'Hourly Wage Claimed',
        `You claimed ${tier.hourlyRate.toLocaleString('en-US')} coins for completing hour ${updatedDaily.claimedHours} today!`,
        { rewardCoins: tier.hourlyRate, tier: tier.label, hourIndex: updatedDaily.claimedHours }
      );
    } catch {
      /* non-blocking */
    }

    return {
      rewardCoins: tier.hourlyRate,
      tier,
      claimedHours: updatedDaily.claimedHours,
      maxHoursPerDay: tier.maxHoursPerDay,
      liveMinutes,
      countedCoins,
      balance: { coins: updatedUser.coins, diamonds: updatedUser.diamonds },
    };
  },
};
