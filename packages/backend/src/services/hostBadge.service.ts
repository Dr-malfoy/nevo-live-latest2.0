import { Types } from 'mongoose';
import { User, LiveStream, Transaction } from '../models';
import { getRewardCycleBounds, DayBounds } from '../utils/date';
import { getSkip } from '../utils/pagination';

export const QUALIFICATION_REQUIREMENTS = {
  MIN_WEEKLY_COINS: 500_000,
  MIN_WEEKLY_LIVE_SECONDS: 50 * 3600, // 50 hours = 180,000 seconds
  MIN_WEEKLY_LIVE_HOURS: 50,
  EARNING_BONUS_RATE: 0.05, // 5% extra earning bonus
};

export interface HostWeeklyStats {
  hostId: string;
  nickname: string;
  uid: string;
  avatar: string;
  gender: string;
  level: number;
  currentBadge: 'alpha' | 'aurora' | 'none';
  hostBadgeType: 'manual' | 'auto' | 'none';
  weeklyEarnings: number;
  weeklyLiveSeconds: number;
  weeklyLiveHours: number;
  meetsEarnings: boolean;
  meetsLiveHours: boolean;
  qualifiesAuto: boolean;
  eligibleBadge: 'alpha' | 'aurora' | null;
  assignedAt?: Date;
}

export const hostBadgeService = {
  getWeeklyBounds(now: Date = new Date()): DayBounds {
    return getRewardCycleBounds(now);
  },

  /**
   * Calculate a single host's weekly earnings (in Coins) and weekly live stream hours
   */
  async getHostWeeklyStats(hostId: string, customBounds?: DayBounds): Promise<HostWeeklyStats | null> {
    const user = await User.findById(hostId).select(
      'uid nickname avatar gender level hostBadge hostBadgeType hostBadgeAssignedAt role'
    );
    if (!user) return null;

    const bounds = customBounds || this.getWeeklyBounds();
    const hostObjectId = new Types.ObjectId(hostId);

    // 1. Calculate Weekly Live Time (seconds)
    const streamDurations = await LiveStream.aggregate([
      {
        $match: {
          hostId: hostObjectId,
          startedAt: { $gte: bounds.start, $lt: bounds.end },
        },
      },
      {
        $project: {
          durationSeconds: {
            $divide: [
              {
                $subtract: [
                  { $ifNull: ['$endedAt', bounds.end > new Date() ? '$$NOW' : bounds.end] },
                  '$startedAt',
                ],
              },
              1000,
            ],
          },
        },
      },
      {
        $group: {
          _id: null,
          totalSeconds: { $sum: '$durationSeconds' },
        },
      },
    ]);

    const weeklyLiveSeconds = Math.max(0, Math.floor(streamDurations[0]?.totalSeconds || 0));
    const weeklyLiveHours = Number((weeklyLiveSeconds / 3600).toFixed(1));

    // 2. Calculate Weekly Earnings (Coins)
    // Use gift_send (targetId = hostId) rather than both gift_send and gift_receive to avoid double-counting
    const earningsTx = await Transaction.aggregate([
      {
        $match: {
          $or: [
            { targetId: hostObjectId, type: 'gift_send', status: 'completed' },
            { userId: hostObjectId, type: 'call_earning', status: 'completed' },
            { userId: hostObjectId, type: 'fanclub_join', status: 'completed' },
          ],
          createdAt: { $gte: bounds.start, $lt: bounds.end },
        },
      },
      {
        $group: {
          _id: null,
          totalCoins: { $sum: '$amount' },
        },
      },
    ]);

    const weeklyEarnings = Math.max(0, Math.round(earningsTx[0]?.totalCoins || 0));

    // 3. Determine Eligibility
    const meetsEarnings = weeklyEarnings >= QUALIFICATION_REQUIREMENTS.MIN_WEEKLY_COINS;
    const meetsLiveHours = weeklyLiveSeconds >= QUALIFICATION_REQUIREMENTS.MIN_WEEKLY_LIVE_SECONDS;
    const qualifiesBoth = meetsEarnings && meetsLiveHours;

    let eligibleBadge: 'alpha' | 'aurora' | null = null;
    if (qualifiesBoth) {
      if (user.gender === 'male') {
        eligibleBadge = 'alpha';
      } else if (user.gender === 'female') {
        eligibleBadge = 'aurora';
      }
      // Note: Gender must strictly be 'male' for Alpha and 'female' for Aurora
    }

    return {
      hostId: String(user._id),
      nickname: user.nickname,
      uid: user.uid,
      avatar: user.avatar,
      gender: user.gender || 'unspecified',
      level: user.level || 1,
      currentBadge: (user.hostBadge as any) || 'none',
      hostBadgeType: (user.hostBadgeType as any) || 'none',
      weeklyEarnings,
      weeklyLiveSeconds,
      weeklyLiveHours,
      meetsEarnings,
      meetsLiveHours,
      qualifiesAuto: !!eligibleBadge,
      eligibleBadge,
      assignedAt: user.hostBadgeAssignedAt,
    };
  },

  /**
   * Evaluate and automatically assign or revoke badge for a single host
   */
  async evaluateAndAssignHostBadge(hostId: string): Promise<HostWeeklyStats | null> {
    const stats = await this.getHostWeeklyStats(hostId);
    if (!stats) return null;

    const user = await User.findById(hostId);
    if (!user) return null;

    // If manually assigned or manually revoked by admin, do not automatically override
    if (user.hostBadgeType === 'manual') {
      return stats;
    }

    if (stats.eligibleBadge) {
      // Host qualifies automatically for alpha (male) or aurora (female)
      if (user.hostBadge !== stats.eligibleBadge || user.hostBadgeType !== 'auto') {
        user.hostBadge = stats.eligibleBadge;
        user.hostBadgeType = 'auto';
        user.hostBadgeAssignedAt = new Date();
        await user.save();
        stats.currentBadge = stats.eligibleBadge;
        stats.hostBadgeType = 'auto';
      }
    } else {
      // Host does NOT qualify; if they had an 'auto' badge, revoke it
      if (user.hostBadgeType === 'auto' && user.hostBadge !== 'none') {
        user.hostBadge = 'none';
        user.hostBadgeType = 'none';
        await user.save();
        stats.currentBadge = 'none';
        stats.hostBadgeType = 'none';
      }
    }

    return stats;
  },

  /**
   * Admin manual assignment/removal
   */
  async setManualBadge(
    hostId: string,
    badge: 'alpha' | 'aurora' | 'none'
  ): Promise<{ success: boolean; user: any }> {
    const user = await User.findById(hostId);
    if (!user) throw new Error('Host not found');

    user.hostBadge = badge;
    user.hostBadgeType = badge === 'none' ? 'none' : 'manual';
    user.hostBadgeAssignedAt = badge === 'none' ? undefined : new Date();
    await user.save();

    return { success: true, user };
  },

  /**
   * Batch recalculation across all hosts (called by cron engine & admin action)
   */
  async recalculateAllHostBadges(): Promise<{
    totalEvaluated: number;
    alphaAssigned: number;
    auroraAssigned: number;
    autoRevoked: number;
  }> {
    const hosts = await User.find({
      $or: [
        { role: 'host' },
        { hostBadge: { $in: ['alpha', 'aurora'] } },
        { 'verification.status': 'VERIFIED', 'verification.type': 'host' },
      ],
    })
      .select('_id hostBadge hostBadgeType gender')
      .lean();

    if (hosts.length === 0) {
      return { totalEvaluated: 0, alphaAssigned: 0, auroraAssigned: 0, autoRevoked: 0 };
    }

    const bounds = this.getWeeklyBounds();
    const hostObjectIds = hosts.map((h) => h._id);
    const effectiveEnd = bounds.end > new Date() ? new Date() : bounds.end;

    const [streamAgg, giftAgg, directEarningsAgg] = await Promise.all([
      LiveStream.aggregate([
        {
          $match: {
            hostId: { $in: hostObjectIds },
            startedAt: { $gte: bounds.start, $lt: bounds.end },
          },
        },
        {
          $project: {
            hostId: 1,
            durationSeconds: {
              $divide: [
                { $subtract: [{ $ifNull: ['$endedAt', effectiveEnd] }, '$startedAt'] },
                1000,
              ],
            },
          },
        },
        {
          $group: {
            _id: '$hostId',
            totalSeconds: { $sum: '$durationSeconds' },
          },
        },
      ]),
      Transaction.aggregate([
        {
          $match: {
            targetId: { $in: hostObjectIds },
            type: 'gift_send',
            status: 'completed',
            createdAt: { $gte: bounds.start, $lt: bounds.end },
          },
        },
        {
          $group: {
            _id: '$targetId',
            totalCoins: { $sum: '$amount' },
          },
        },
      ]),
      Transaction.aggregate([
        {
          $match: {
            userId: { $in: hostObjectIds },
            type: { $in: ['call_earning', 'fanclub_join'] },
            status: 'completed',
            createdAt: { $gte: bounds.start, $lt: bounds.end },
          },
        },
        {
          $group: {
            _id: '$userId',
            totalCoins: { $sum: '$amount' },
          },
        },
      ]),
    ]);

    const liveSecondsMap = new Map<string, number>();
    for (const row of streamAgg) {
      liveSecondsMap.set(String(row._id), Math.max(0, Math.floor(row.totalSeconds || 0)));
    }

    const earningsMap = new Map<string, number>();
    for (const row of giftAgg) {
      const k = String(row._id);
      earningsMap.set(k, (earningsMap.get(k) || 0) + Math.max(0, Math.round(row.totalCoins || 0)));
    }
    for (const row of directEarningsAgg) {
      const k = String(row._id);
      earningsMap.set(k, (earningsMap.get(k) || 0) + Math.max(0, Math.round(row.totalCoins || 0)));
    }

    let alphaAssigned = 0;
    let auroraAssigned = 0;
    let autoRevoked = 0;
    const bulkOps: any[] = [];
    const now = new Date();

    for (const host of hosts as any[]) {
      if (host.hostBadgeType === 'manual') continue;

      const idStr = String(host._id);
      const weeklyLiveSeconds = liveSecondsMap.get(idStr) || 0;
      const weeklyEarnings = earningsMap.get(idStr) || 0;
      const qualifies =
        weeklyEarnings >= QUALIFICATION_REQUIREMENTS.MIN_WEEKLY_COINS &&
        weeklyLiveSeconds >= QUALIFICATION_REQUIREMENTS.MIN_WEEKLY_LIVE_SECONDS;

      let eligibleBadge: 'alpha' | 'aurora' | null = null;
      if (qualifies) {
        if (host.gender === 'male') eligibleBadge = 'alpha';
        else if (host.gender === 'female') eligibleBadge = 'aurora';
      }

      if (eligibleBadge) {
        if (host.hostBadge !== eligibleBadge || host.hostBadgeType !== 'auto') {
          bulkOps.push({
            updateOne: {
              filter: { _id: host._id },
              update: {
                $set: {
                  hostBadge: eligibleBadge,
                  hostBadgeType: 'auto',
                  hostBadgeAssignedAt: now,
                },
              },
            },
          });
        }
        if (eligibleBadge === 'alpha') alphaAssigned++;
        if (eligibleBadge === 'aurora') auroraAssigned++;
      } else if (host.hostBadgeType === 'auto' && host.hostBadge !== 'none') {
        bulkOps.push({
          updateOne: {
            filter: { _id: host._id },
            update: {
              $set: {
                hostBadge: 'none',
                hostBadgeType: 'none',
              },
            },
          },
        });
        autoRevoked++;
      }
    }

    if (bulkOps.length > 0) {
      await User.bulkWrite(bulkOps);
    }

    return {
      totalEvaluated: hosts.length,
      alphaAssigned,
      auroraAssigned,
      autoRevoked,
    };
  },

  /**
   * Query hosts with weekly stats and qualification details for Admin panel
   */
  async getHostsWithStats(options: {
    page?: number;
    limit?: number;
    search?: string;
    badge?: string;
    gender?: string;
  }) {
    const page = Math.max(1, options.page || 1);
    const limit = Math.max(1, options.limit || 20);

    const filter: any = {
      $or: [
        { role: 'host' },
        { hostBadge: { $in: ['alpha', 'aurora'] } },
        { 'verification.status': 'VERIFIED', 'verification.type': 'host' },
      ],
    };

    if (options.gender && options.gender !== 'all') {
      filter.gender = options.gender;
    }

    if (options.badge && options.badge !== 'all') {
      if (options.badge === 'none') {
        filter.hostBadge = { $in: ['none', null, ''] };
      } else {
        filter.hostBadge = options.badge;
      }
    }

    if (options.search) {
      const escaped = options.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$and = [
        {
          $or: [
            { nickname: { $regex: escaped, $options: 'i' } },
            { uid: { $regex: escaped, $options: 'i' } },
            { phone: { $regex: escaped, $options: 'i' } },
          ],
        },
      ];
    }

    const total = await User.countDocuments(filter);
    const hosts = await User.find(filter)
      .sort({ hostBadge: -1, createdAt: -1 })
      .skip(getSkip(page, limit))
      .limit(limit)
      .select('uid nickname avatar gender level diamonds coins role hostBadge hostBadgeType hostBadgeAssignedAt phone isBanned');

    const bounds = this.getWeeklyBounds();
    const enrichedHosts = await Promise.all(
      hosts.map(async (h) => {
        const stats = await this.getHostWeeklyStats(String(h._id), bounds);
        return {
          ...h.toObject(),
          weeklyEarnings: stats?.weeklyEarnings || 0,
          weeklyLiveSeconds: stats?.weeklyLiveSeconds || 0,
          weeklyLiveHours: stats?.weeklyLiveHours || 0,
          meetsEarnings: stats?.meetsEarnings || false,
          meetsLiveHours: stats?.meetsLiveHours || false,
          qualifiesAuto: stats?.qualifiesAuto || false,
          eligibleBadge: stats?.eligibleBadge || null,
        };
      })
    );

    return {
      data: enrichedHosts,
      total,
      page,
      limit,
      weeklyBounds: {
        start: bounds.start.toISOString(),
        end: bounds.end.toISOString(),
        dateKey: bounds.dateKey,
      },
    };
  },
};
