import crypto from 'crypto';
import mongoose from 'mongoose';
import { Gift, LuckyGiftConfig, LuckyPayout } from '../models';
import type { ILuckyGiftConfigDocument, ILuckyPrizeTier } from '../models/LuckyGiftConfig';
import { AppError } from '../middleware/errorHandler';
import { DEFAULT_LUCKY_PRIZE_TIERS } from '../models/LuckyGiftConfig';

// Sliding-window sender lucky wager tracker (in-memory, 10-minute TTL)
// Rewards frequent/high-volume lucky gifters with slightly higher high-tier odds
// while keeping every outcome random and strictly <= totalCost.
const SENDER_STREAK_TTL_MS = 10 * 60 * 1000;
const senderLuckyWindow = new Map<string, { wagered: number; updatedAt: number }>();

function getSenderStreakFactor(senderId: string): number {
  const now = Date.now();
  const entry = senderLuckyWindow.get(senderId);
  if (!entry || now - entry.updatedAt > SENDER_STREAK_TTL_MS) {
    return 0;
  }
  // 0.0 -> 1.0 as cumulative 10-min wager reaches 20,000 diamonds
  return Math.min(1, entry.wagered / 20000);
}

function recordSenderLuckyWager(senderId: string, amount: number): void {
  const now = Date.now();
  const entry = senderLuckyWindow.get(senderId);
  if (!entry || now - entry.updatedAt > SENDER_STREAK_TTL_MS) {
    senderLuckyWindow.set(senderId, { wagered: amount, updatedAt: now });
  } else {
    entry.wagered += amount;
    entry.updatedAt = now;
  }
  if (senderLuckyWindow.size > 5000) {
    for (const [k, v] of senderLuckyWindow.entries()) {
      if (now - v.updatedAt > SENDER_STREAK_TTL_MS) senderLuckyWindow.delete(k);
    }
  }
}

export interface LuckyEvaluationResult {
  drops: number[];
  totalPayout: number;
  targetRtpPercent: number;
  bigWinThreshold: number;
  isBigWin: boolean;
}

export function pickWeightedTier(tiers: ILuckyPrizeTier[]): ILuckyPrizeTier {
  const valid = tiers.filter((t) => t.weight > 0);
  if (valid.length === 0) return { multiplier: 0, weight: 1 };

  // Scale weights to integers so crypto.randomInt is exact
  const intWeights = valid.map((t) => Math.max(1, Math.round(t.weight * 100)));
  const totalWeight = intWeights.reduce((acc, w) => acc + w, 0);
  const roll = crypto.randomInt(0, totalWeight);

  let cumulative = 0;
  for (let i = 0; i < valid.length; i++) {
    cumulative += intWeights[i];
    if (roll < cumulative) {
      return valid[i];
    }
  }
  return valid[valid.length - 1];
}

export function evaluateLuckyOutcome(params: {
  totalCost: number;
  rtpPercent: number;
  minMultiplier: number;
  maxMultiplier: number;
  dropCountMin: number;
  dropCountMax: number;
  bigWinThreshold: number;
  prizeTiers: ILuckyPrizeTier[];
  streakBoostEnabled?: boolean;
  senderStreakFactor?: number;
}): LuckyEvaluationResult {
  const totalCost = Math.max(1, Math.floor(params.totalCost));
  const targetRtp = Math.min(99, Math.max(1, Number(params.rtpPercent) || 96));
  const targetRate = targetRtp / 100;
  const maxMult = Math.min(1, Math.max(0, Number(params.maxMultiplier ?? 1)));
  const minMult = Math.min(maxMult, Math.max(0, Number(params.minMultiplier ?? 0)));

  const dMin = Math.max(1, Math.min(5, Math.floor(params.dropCountMin || 1)));
  const dMax = Math.max(dMin, Math.min(5, Math.floor(params.dropCountMax || dMin)));
  const dropCount = dMin === dMax ? dMin : crypto.randomInt(dMin, dMax + 1);

  const rawTiers =
    Array.isArray(params.prizeTiers) && params.prizeTiers.length > 0
      ? params.prizeTiers
      : DEFAULT_LUCKY_PRIZE_TIERS;

  const streak = params.streakBoostEnabled ? Math.max(0, Math.min(1, params.senderStreakFactor || 0)) : 0;

  // Apply mild streak boost to non-zero tiers if enabled, and ensure zero-tier weight
  // never prevents reaching targetRate when maxMult >= targetRate.
  const maxAchievableIfZeroFixed = (() => {
    const zeroW = rawTiers.filter((t) => t.multiplier === 0).reduce((s, t) => s + Math.max(0, Number(t.weight) || 0), 0);
    const totalW = rawTiers.reduce((s, t) => s + Math.max(0, Number(t.weight) || 0), 0);
    const pZero = totalW > 0 ? zeroW / totalW : 0;
    return (1 - pZero) * maxMult;
  })();

  const nonZeroSum = rawTiers
    .filter((t) => t.multiplier > 0)
    .reduce((s, t) => s + Math.max(0, Number(t.weight) || 0), 0);

  const tiers = rawTiers.map((t) => {
    const clampedMult = t.multiplier === 0 ? 0 : Math.min(maxMult, Math.max(minMult, t.multiplier));
    let weight = Math.max(0, Number(t.weight) || 0);
    if (clampedMult === 0 && targetRate > maxAchievableIfZeroFixed && maxMult > 0 && nonZeroSum > 0) {
      // Scale zero weight down so P(zero) <= (1 - targetRate / maxMult) * 0.5
      const targetZeroProb = Math.max(0, (1 - targetRate / maxMult) * 0.5);
      weight = (targetZeroProb / Math.max(0.01, 1 - targetZeroProb)) * nonZeroSum;
    } else if (streak > 0 && clampedMult > 0) {
      weight = weight * (1 + streak * 0.25);
    }
    return { multiplier: clampedMult, weight };
  });

  const totalWeight = tiers.reduce((sum, t) => sum + t.weight, 0);
  const nonZeroCount = tiers.filter((t) => t.multiplier > 0 && t.weight > 0).length;

  // Binary-search scale so the POST-CAP expected payout equals targetRate
  // while strictly preserving 0 <= drop <= totalCost.
  let scale = 1;
  if (totalWeight > 0 && nonZeroCount > 0 && maxMult > 0) {
    let lo = 0;
    let hi = 50;
    for (let iter = 0; iter < 16; iter++) {
      const mid = (lo + hi) / 2;
      const expected =
        tiers.reduce((sum, t) => {
          if (t.multiplier <= 0) return sum;
          const eff = Math.min(maxMult, t.multiplier * mid);
          return sum + eff * t.weight;
        }, 0) / totalWeight;
      if (expected < targetRate) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    scale = (lo + hi) / 2;
  } else {
    scale = 0;
  }

  const drops: number[] = [];
  let runningTotal = 0;

  for (let i = 0; i < dropCount; i++) {
    const tier = pickWeightedTier(tiers);
    if (tier.multiplier <= 0 || scale <= 0) {
      continue;
    }

    // Randomize +/- 10% around tier value so payouts look organic, never fixed
    const jitter = crypto.randomInt(90, 111) / 100;
    const rawAmount = (totalCost / dropCount) * tier.multiplier * scale * jitter;
    let amount = Math.max(1, Math.round(rawAmount));

    // Strictly enforce totalPayout <= totalCost
    const remainingBudget = totalCost - runningTotal;
    if (remainingBudget <= 0) break;
    if (amount > remainingBudget) {
      amount = remainingBudget;
    }

    drops.push(amount);
    runningTotal += amount;
  }

  const totalPayout = Math.min(totalCost, Math.max(0, runningTotal));
  const bigWinThreshold = Math.max(0, Number(params.bigWinThreshold ?? 1));
  const isBigWin = totalPayout > 0 && totalPayout >= bigWinThreshold;

  return {
    drops,
    totalPayout,
    targetRtpPercent: targetRtp,
    bigWinThreshold,
    isBigWin,
  };
}

export const luckyGiftService = {
  async getGlobalConfig(): Promise<ILuckyGiftConfigDocument> {
    let doc = await LuckyGiftConfig.findOne({ scope: 'global' });
    if (!doc) {
      doc = await LuckyGiftConfig.create({ scope: 'global' });
    }
    return doc;
  },

  async getEffectiveConfig(giftId: string): Promise<{
    global: ILuckyGiftConfigDocument;
    effective: ILuckyGiftConfigDocument;
  }> {
    const global = await this.getGlobalConfig();
    const perGift = mongoose.Types.ObjectId.isValid(giftId)
      ? await LuckyGiftConfig.findOne({ scope: 'gift', giftId })
      : null;
    return {
      global,
      effective: perGift || global,
    };
  },

  async evaluateForSend(params: {
    senderId: string;
    giftId: string;
    totalCost: number;
  }): Promise<LuckyEvaluationResult> {
    const { global, effective } = await this.getEffectiveConfig(params.giftId);

    if (global.killSwitch) {
      throw new AppError('Lucky gifts are temporarily disabled by administrator', 403);
    }
    if (!effective.enabled) {
      throw new AppError('This Lucky gift is currently disabled', 403);
    }

    const streakFactor = getSenderStreakFactor(params.senderId);
    const result = evaluateLuckyOutcome({
      totalCost: params.totalCost,
      rtpPercent: effective.rtpPercent,
      minMultiplier: effective.minMultiplier,
      maxMultiplier: effective.maxMultiplier,
      dropCountMin: effective.dropCountMin,
      dropCountMax: effective.dropCountMax,
      bigWinThreshold: effective.bigWinThreshold ?? global.bigWinThreshold ?? 1,
      prizeTiers: effective.prizeTiers,
      streakBoostEnabled: effective.streakBoostEnabled,
      senderStreakFactor: streakFactor,
    });

    recordSenderLuckyWager(params.senderId, params.totalCost);
    return result;
  },

  simulateRtp(params: {
    totalCost?: number;
    rtpPercent: number;
    minMultiplier: number;
    maxMultiplier: number;
    dropCountMin: number;
    dropCountMax: number;
    prizeTiers: ILuckyPrizeTier[];
    iterations?: number;
  }): { iterations: number; totalWagered: number; totalPaidOut: number; effectiveRtp: number } {
    const iterations = Math.min(20000, Math.max(100, params.iterations || 5000));
    const totalCost = Math.max(1, params.totalCost || 1000);
    let totalWagered = 0;
    let totalPaidOut = 0;

    for (let i = 0; i < iterations; i++) {
      const res = evaluateLuckyOutcome({
        totalCost,
        rtpPercent: params.rtpPercent,
        minMultiplier: params.minMultiplier,
        maxMultiplier: params.maxMultiplier,
        dropCountMin: params.dropCountMin,
        dropCountMax: params.dropCountMax,
        bigWinThreshold: 1,
        prizeTiers: params.prizeTiers,
        streakBoostEnabled: false,
      });
      totalWagered += totalCost;
      totalPaidOut += res.totalPayout;
    }

    const effectiveRtp = totalWagered > 0 ? Number(((totalPaidOut / totalWagered) * 100).toFixed(2)) : 0;
    return { iterations, totalWagered, totalPaidOut, effectiveRtp };
  },

  async getReport(query: { from?: string; to?: string; giftId?: string }) {
    const match: Record<string, any> = {};
    if (query.from || query.to) {
      match.dateKey = {};
      if (query.from) match.dateKey.$gte = query.from;
      if (query.to) match.dateKey.$lte = query.to;
    }
    if (query.giftId && mongoose.Types.ObjectId.isValid(query.giftId)) {
      match.giftId = new mongoose.Types.ObjectId(query.giftId);
    }

    const [summaryAgg, byGiftAgg, byDayAgg] = await Promise.all([
      LuckyPayout.aggregate([
        { $match: match },
        {
          $group: {
            _id: null,
            totalWagered: { $sum: '$wagerAmount' },
            totalPaidOut: { $sum: '$totalPayout' },
            totalSpins: { $sum: 1 },
            winCount: { $sum: { $cond: [{ $gt: ['$totalPayout', 0] }, 1, 0] } },
          },
        },
      ]),
      LuckyPayout.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$giftId',
            totalWagered: { $sum: '$wagerAmount' },
            totalPaidOut: { $sum: '$totalPayout' },
            totalSpins: { $sum: 1 },
            winCount: { $sum: { $cond: [{ $gt: ['$totalPayout', 0] }, 1, 0] } },
          },
        },
        { $sort: { totalWagered: -1 } },
      ]),
      LuckyPayout.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$dateKey',
            totalWagered: { $sum: '$wagerAmount' },
            totalPaidOut: { $sum: '$totalPayout' },
            totalSpins: { $sum: 1 },
          },
        },
        { $sort: { _id: -1 } },
        { $limit: 60 },
      ]),
    ]);

    const summaryRaw = summaryAgg[0] || {
      totalWagered: 0,
      totalPaidOut: 0,
      totalSpins: 0,
      winCount: 0,
    };

    const giftIds = byGiftAgg.map((g: any) => g._id).filter(Boolean);
    const giftDocs = await Gift.find({ _id: { $in: giftIds } }).select('name icon priceDiamonds').lean();
    const giftMap = new Map(giftDocs.map((g: any) => [String(g._id), g]));

    return {
      summary: {
        totalWagered: summaryRaw.totalWagered,
        totalPaidOut: summaryRaw.totalPaidOut,
        totalSpins: summaryRaw.totalSpins,
        winCount: summaryRaw.winCount,
        effectiveRtp:
          summaryRaw.totalWagered > 0
            ? Number(((summaryRaw.totalPaidOut / summaryRaw.totalWagered) * 100).toFixed(2))
            : 0,
      },
      byGift: byGiftAgg.map((row: any) => {
        const g: any = giftMap.get(String(row._id));
        return {
          giftId: String(row._id),
          giftName: g?.name || 'Unknown Gift',
          giftIcon: g?.icon || '🎁',
          totalWagered: row.totalWagered,
          totalPaidOut: row.totalPaidOut,
          totalSpins: row.totalSpins,
          winCount: row.winCount,
          effectiveRtp:
            row.totalWagered > 0 ? Number(((row.totalPaidOut / row.totalWagered) * 100).toFixed(2)) : 0,
        };
      }),
      byDay: byDayAgg.map((row: any) => ({
        dateKey: row._id,
        totalWagered: row.totalWagered,
        totalPaidOut: row.totalPaidOut,
        totalSpins: row.totalSpins,
        effectiveRtp:
          row.totalWagered > 0 ? Number(((row.totalPaidOut / row.totalWagered) * 100).toFixed(2)) : 0,
      })),
    };
  },
};
