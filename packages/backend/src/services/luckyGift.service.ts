import crypto from 'crypto';
import mongoose from 'mongoose';
import { Gift, LuckyGiftConfig, LuckyPayout, LuckyPrizePool } from '../models';
import type { ILuckyGiftConfigDocument, ILuckyPrizeTier } from '../models/LuckyGiftConfig';
import { AppError } from '../middleware/errorHandler';

const POOL_CONTRIBUTION_RATE = 0.62; // 62% of Lucky Gift spend feeds the global prize pool
const MEGA_JACKPOT_THRESHOLD = 5000;

// Sliding-window sender lucky wager tracker (in-memory, 10-minute TTL)
const SENDER_STREAK_TTL_MS = 10 * 60 * 1000;
const senderLuckyWindow = new Map<string, { wagered: number; updatedAt: number }>();

function getSenderStreakFactor(senderId: string): number {
  const now = Date.now();
  const entry = senderLuckyWindow.get(senderId);
  if (!entry || now - entry.updatedAt > SENDER_STREAK_TTL_MS) {
    return 0;
  }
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

export interface LuckyUnitOutcome {
  tier: 0 | 1 | 2 | 3;
  payout: number;
  multiplier?: number;
  downgraded?: boolean;
}

export interface LuckyEvaluationResult {
  drops: number[];
  unitOutcomes: LuckyUnitOutcome[];
  totalPayout: number;
  jackpotHit: boolean;
  jackpotCount: number;
  maxSingleWin: number;
  targetRtpPercent: number;
  bigWinThreshold: number;
  isBigWin: boolean;
}

export function pickWeightedTier(tiers: ILuckyPrizeTier[]): ILuckyPrizeTier {
  const valid = tiers.filter((t) => t.weight > 0);
  if (valid.length === 0) return { multiplier: 0, weight: 1 };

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

function pickTier1Multiplier(excludeOneX = false): number {
  const table = excludeOneX
    ? [
        { mult: 1.25, weight: 40 },
        { mult: 1.5, weight: 28 },
        { mult: 1.75, weight: 20 },
        { mult: 2.0, weight: 12 },
      ]
    : [
        { mult: 1.0, weight: 10 },
        { mult: 1.25, weight: 10 },
        { mult: 1.5, weight: 7 },
        { mult: 1.75, weight: 5 },
        { mult: 2.0, weight: 3 },
      ];
  const total = table.reduce((s, r) => s + r.weight, 0);
  const roll = crypto.randomInt(0, total);
  let acc = 0;
  for (const row of table) {
    acc += row.weight;
    if (roll < acc) return row.mult;
  }
  return table[0].mult;
}

function rollTier2Bonus(unitPrice: number): number {
  if (unitPrice >= 100 && unitPrice < 500) {
    // Small-to-medium gifts: 3x–5x or occasional 1,000 / 2,000 / 5,000 jump
    const roll = crypto.randomInt(0, 100);
    if (roll < 35) return Math.round(unitPrice * 3);
    if (roll < 62) return Math.round(unitPrice * 4);
    if (roll < 80) return Math.round(unitPrice * 5);
    if (roll < 92) return Math.max(1000, Math.round(unitPrice * 10));
    if (roll < 98) return 2000;
    return 5000;
  }

  // Larger or micro gifts: 3x to 10x
  const roll = crypto.randomInt(0, 100);
  if (roll < 35) return Math.round(unitPrice * 3);
  if (roll < 60) return Math.round(unitPrice * 4);
  if (roll < 80) return Math.round(unitPrice * 5);
  if (roll < 92) return Math.round(unitPrice * 8);
  return Math.round(unitPrice * 10);
}

function rollTier3Jackpot(unitPrice: number): number {
  // Ultra-rare super-jackpot tail up to 70,000 for higher-tier Lucky gifts >= 500 diamonds
  if (unitPrice >= 500 && crypto.randomInt(0, 100) < 15) {
    return crypto.randomInt(50000, 70001);
  }
  return crypto.randomInt(5000, 50001);
}

/**
 * 4-Tier Weighted Probability Engine (per single gift unit):
 * - Tier 0 (60.00%): Miss (0)
 * - Tier 1 (35.00%): 1.0x (10%), 1.25x (10%), 1.5x (7%), 1.75x (5%), 2.0x (3%)
 * - Tier 2 (4.75%):  Mid-range bonus (3x–10x or 1,000/2,000/5,000)
 * - Tier 3 (0.25%):  Rare Mega Jackpot (5,000–50,000, or up to 70,000 for >= 500 giftPrice)
 *
 * When `poolTracker` is provided, Tier 2 and Tier 3 wins require `poolTracker.balance >= candidateReward`;
 * otherwise the roll gracefully downgrades to a Tier 1 (1.25x–2.0x) win.
 */
export function evaluateLuckyOutcome(params: {
  totalCost: number;
  unitPrice?: number;
  quantity?: number;
  rtpPercent?: number;
  minMultiplier?: number;
  maxMultiplier?: number;
  dropCountMin?: number;
  dropCountMax?: number;
  bigWinThreshold?: number;
  prizeTiers?: ILuckyPrizeTier[];
  streakBoostEnabled?: boolean;
  senderStreakFactor?: number;
  poolTracker?: { balance: number };
}): LuckyEvaluationResult {
  const quantity = Math.max(1, Math.floor(params.quantity || 1));
  const unitPrice = Math.max(
    1,
    Math.floor(params.unitPrice || Math.floor(params.totalCost / quantity) || 1)
  );
  const targetRtp = Math.min(99, Math.max(1, Number(params.rtpPercent) || 62));
  const bigWinThreshold = Math.max(MEGA_JACKPOT_THRESHOLD, Number(params.bigWinThreshold) || MEGA_JACKPOT_THRESHOLD);

  const drops: number[] = [];
  const unitOutcomes: LuckyUnitOutcome[] = [];
  let totalPayout = 0;
  let jackpotCount = 0;
  let maxSingleWin = 0;

  for (let i = 0; i < quantity; i++) {
    if (params.poolTracker) {
      params.poolTracker.balance += Math.floor(unitPrice * POOL_CONTRIBUTION_RATE);
    }

    // Roll out of 10,000 basis points for exact tier weights
    const roll = crypto.randomInt(0, 10000);
    let tier: 0 | 1 | 2 | 3 = 0;
    let payout = 0;
    let multiplier: number | undefined;
    let downgraded = false;

    if (roll < 6000) {
      // Tier 0: 60.00% Miss
      tier = 0;
      payout = 0;
    } else if (roll < 9500) {
      // Tier 1: 35.00% Standard Multipliers (1.0x–2.0x)
      tier = 1;
      multiplier = pickTier1Multiplier(false);
      payout = Math.round(unitPrice * multiplier);
    } else if (roll < 9975) {
      // Tier 2: 4.75% Mid-Range Bonus
      const candidate = rollTier2Bonus(unitPrice);
      if (!params.poolTracker || params.poolTracker.balance >= candidate) {
        tier = 2;
        payout = candidate;
      } else {
        tier = 1;
        downgraded = true;
        multiplier = pickTier1Multiplier(true);
        payout = Math.round(unitPrice * multiplier);
      }
    } else {
      // Tier 3: 0.25% Rare Mega Jackpot (5,000–50,000 / 70,000)
      const candidate = rollTier3Jackpot(unitPrice);
      if (!params.poolTracker || params.poolTracker.balance >= candidate) {
        tier = 3;
        payout = candidate;
        jackpotCount += 1;
      } else {
        tier = 1;
        downgraded = true;
        multiplier = pickTier1Multiplier(true);
        payout = Math.round(unitPrice * multiplier);
      }
    }

    if (params.poolTracker && payout > 0) {
      params.poolTracker.balance = Math.max(0, params.poolTracker.balance - payout);
    }

    unitOutcomes.push({ tier, payout, multiplier, downgraded });
    if (payout > 0) {
      drops.push(payout);
      totalPayout += payout;
      if (payout > maxSingleWin) maxSingleWin = payout;
    }
  }

  const jackpotHit = jackpotCount > 0 || maxSingleWin >= MEGA_JACKPOT_THRESHOLD;

  return {
    drops,
    unitOutcomes,
    totalPayout,
    jackpotHit,
    jackpotCount,
    maxSingleWin,
    targetRtpPercent: targetRtp,
    bigWinThreshold,
    isBigWin: jackpotHit || totalPayout >= bigWinThreshold,
  };
}

export const luckyGiftService = {
  async getGlobalConfig(): Promise<ILuckyGiftConfigDocument> {
    let doc = await LuckyGiftConfig.findOne({ scope: 'global' });
    if (!doc) {
      doc = await LuckyGiftConfig.create({ scope: 'global', rtpPercent: 62, bigWinThreshold: MEGA_JACKPOT_THRESHOLD });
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

    const quantity = Math.max(1, Math.floor(params.quantity || 1));
    const unitPrice = Math.max(
      1,
      Math.floor(params.unitPrice || Math.floor(params.totalCost / quantity) || 1)
    );
    const totalContribution = Math.floor(unitPrice * POOL_CONTRIBUTION_RATE) * quantity;

    // Step 1: Atomically credit 62% of Lucky spend into global LuckyPrizePool
    const poolDoc = await LuckyPrizePool.findOneAndUpdate(
      { key: 'global' },
      {
        $inc: {
          balance: totalContribution,
          totalWagered: params.totalCost,
          totalContributed: totalContribution,
        },
      },
      { new: true, upsert: true }
    );

    const poolTracker = { balance: poolDoc.balance - totalContribution };
    const streakFactor = getSenderStreakFactor(params.senderId);

    // Step 2: Evaluate each unit independently against the 4-tier engine + pool guard
    let result = evaluateLuckyOutcome({
      totalCost: params.totalCost,
      unitPrice,
      quantity,
      rtpPercent: effective.rtpPercent || 62,
      minMultiplier: effective.minMultiplier,
      maxMultiplier: effective.maxMultiplier,
      dropCountMin: effective.dropCountMin,
      dropCountMax: effective.dropCountMax,
      bigWinThreshold: effective.bigWinThreshold ?? global.bigWinThreshold ?? MEGA_JACKPOT_THRESHOLD,
      prizeTiers: effective.prizeTiers,
      streakBoostEnabled: effective.streakBoostEnabled,
      senderStreakFactor: streakFactor,
      poolTracker,
    });

    // Step 3: Atomically deduct paid reward from LuckyPrizePool; if a concurrent request drained
    // the pool for a Tier 2/3 win, safely downgrade Tier 2/3 hits in this batch to Tier 1.
    if (result.totalPayout > 0) {
      const hasHighTier = result.unitOutcomes.some((u) => u.tier === 2 || u.tier === 3);
      if (hasHighTier) {
        const deducted = await LuckyPrizePool.findOneAndUpdate(
          { key: 'global', balance: { $gte: result.totalPayout } },
          {
            $inc: {
              balance: -result.totalPayout,
              totalPaidOut: result.totalPayout,
              jackpotCount: result.jackpotCount,
            },
          },
          { new: true }
        );
        if (!deducted) {
          // Concurrent race drained pool — downgrade Tier 2/3 outcomes to Tier 1 (1.25x–2.0x)
          const downgradedDrops: number[] = [];
          const downgradedOutcomes: LuckyUnitOutcome[] = [];
          let downgradedTotal = 0;
          let downgradedMax = 0;
          for (const u of result.unitOutcomes) {
            if (u.tier === 2 || u.tier === 3) {
              const mult = pickTier1Multiplier(true);
              const win = Math.round(unitPrice * mult);
              downgradedOutcomes.push({ tier: 1, payout: win, multiplier: mult, downgraded: true });
              downgradedDrops.push(win);
              downgradedTotal += win;
              if (win > downgradedMax) downgradedMax = win;
            } else {
              downgradedOutcomes.push(u);
              if (u.payout > 0) {
                downgradedDrops.push(u.payout);
                downgradedTotal += u.payout;
                if (u.payout > downgradedMax) downgradedMax = u.payout;
              }
            }
          }
          result = {
            ...result,
            drops: downgradedDrops,
            unitOutcomes: downgradedOutcomes,
            totalPayout: downgradedTotal,
            jackpotHit: downgradedMax >= MEGA_JACKPOT_THRESHOLD,
            jackpotCount: 0,
            maxSingleWin: downgradedMax,
            isBigWin: downgradedTotal >= result.bigWinThreshold,
          };
          await LuckyPrizePool.findOneAndUpdate(
            { key: 'global' },
            [
              {
                $set: {
                  balance: { $max: [0, { $subtract: ['$balance', downgradedTotal] }] },
                  totalPaidOut: { $add: ['$totalPaidOut', downgradedTotal] },
                },
              },
            ]
          );
        }
      } else {
        await LuckyPrizePool.findOneAndUpdate(
          { key: 'global' },
          [
            {
              $set: {
                balance: { $max: [0, { $subtract: ['$balance', result.totalPayout] }] },
                totalPaidOut: { $add: ['$totalPaidOut', result.totalPayout] },
              },
            },
          ]
        );
      }
    }

    recordSenderLuckyWager(params.senderId, params.totalCost);
    return result;
  },

  simulateRtp(params: {
    totalCost?: number;
    unitPrice?: number;
    quantity?: number;
    rtpPercent?: number;
    minMultiplier?: number;
    maxMultiplier?: number;
    dropCountMin?: number;
    dropCountMax?: number;
    prizeTiers?: ILuckyPrizeTier[];
    iterations?: number;
  }): {
    iterations: number;
    totalWagered: number;
    totalPaidOut: number;
    effectiveRtp: number;
    finalPoolBalance: number;
    tierCounts: Record<0 | 1 | 2 | 3, number>;
    jackpotHits: number;
  } {
    const iterations = Math.min(50000, Math.max(100, params.iterations || 10000));
    const quantity = Math.max(1, params.quantity || 1);
    const unitPrice = Math.max(1, params.unitPrice || Math.floor((params.totalCost || 1000) / quantity));
    const totalCost = unitPrice * quantity;
    const poolTracker = { balance: 0 };
    const tierCounts: Record<0 | 1 | 2 | 3, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };

    let totalWagered = 0;
    let totalPaidOut = 0;
    let jackpotHits = 0;

    for (let i = 0; i < iterations; i++) {
      const res = evaluateLuckyOutcome({
        totalCost,
        unitPrice,
        quantity,
        rtpPercent: params.rtpPercent || 62,
        bigWinThreshold: MEGA_JACKPOT_THRESHOLD,
        poolTracker,
      });
      totalWagered += totalCost;
      totalPaidOut += res.totalPayout;
      jackpotHits += res.jackpotCount;
      for (const u of res.unitOutcomes) {
        tierCounts[u.tier] += 1;
      }
    }

    const effectiveRtp = totalWagered > 0 ? Number(((totalPaidOut / totalWagered) * 100).toFixed(2)) : 0;
    return {
      iterations,
      totalWagered,
      totalPaidOut,
      effectiveRtp,
      finalPoolBalance: poolTracker.balance,
      tierCounts,
      jackpotHits,
    };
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

    const [summaryAgg, byGiftAgg, byDayAgg, poolDoc] = await Promise.all([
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
      LuckyPrizePool.findOne({ key: 'global' }).lean(),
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
      pool: poolDoc
        ? {
            balance: poolDoc.balance,
            totalWagered: poolDoc.totalWagered,
            totalContributed: poolDoc.totalContributed,
            totalPaidOut: poolDoc.totalPaidOut,
            jackpotCount: poolDoc.jackpotCount,
          }
        : { balance: 0, totalWagered: 0, totalContributed: 0, totalPaidOut: 0, jackpotCount: 0 },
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
