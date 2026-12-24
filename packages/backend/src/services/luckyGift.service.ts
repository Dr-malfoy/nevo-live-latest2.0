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
  unitPrice?: number;
  quantity?: number;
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
  const quantity = Math.max(1, Math.floor(params.quantity || 1));
  const unitPrice = Math.max(
    1,
    Math.floor(params.unitPrice || Math.floor(params.totalCost / quantity) || 1)
  );
  const targetRtp = Math.min(99, Math.max(1, Number(params.rtpPercent) || 96));
  const bigWinThreshold = Math.max(1, Number(params.bigWinThreshold) || 1);

  const drops: number[] = [];
  let totalPayout = 0;

  // Evaluate each single gift unit independently so bulk sends cannot exploit the 1,000 threshold
  for (let i = 0; i < quantity; i++) {
    // 35% random win chance per tap/unit (within 30%–40% range)
    const won = crypto.randomInt(0, 100) < 35;
    if (!won) continue;

    let maxCashback: number;
    let minCashback: number;
    if (unitPrice < 1000) {
      // Tier A: Gift < 1,000 Diamonds -> max 50%
      maxCashback = Math.floor(unitPrice * 0.5);
      minCashback = Math.min(maxCashback, Math.max(10, Math.floor(unitPrice * 0.05)));
    } else {
      // Tier B: Gift >= 1,000 Diamonds -> max 20%
      maxCashback = Math.floor(unitPrice * 0.2);
      minCashback = Math.min(maxCashback, Math.max(20, Math.floor(unitPrice * 0.02)));
    }

    if (maxCashback <= 0) continue;
    minCashback = Math.max(1, minCashback);
    const unitWin =
      minCashback >= maxCashback
        ? maxCashback
        : crypto.randomInt(minCashback, maxCashback + 1);

    drops.push(unitWin);
    totalPayout += unitWin;
  }

  return {
    drops,
    totalPayout,
    targetRtpPercent: targetRtp,
    bigWinThreshold,
    isBigWin: totalPayout >= bigWinThreshold && totalPayout > 0,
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
    unitPrice?: number;
    quantity?: number;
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
      unitPrice: params.unitPrice,
      quantity: params.quantity,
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
