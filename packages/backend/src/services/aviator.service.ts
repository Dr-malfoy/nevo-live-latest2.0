import { AviatorRound, AviatorBet, User, Transaction } from '../models';
import { getIO } from '../socket';
import { AppError } from '../middleware/errorHandler';
import { hostGameRewardService } from './hostGameReward.service';

// ─── Configuration ────────────────────────────────────────────────────
const BET_PHASE_MS = 12000; // time to place bets (12s)
const TICK_MS = 50; // engine tick (multiplier updates at ~20fps)
const RESULT_PAUSE_MS = 2500; // pause between crash and next round (2.5s)
const MIN_BET = 1;
const MAX_BET = 100000;
const MIN_CRASH = 1.0;
const MAX_CRASH = 30.0;
const RTP = 0.97; // ~97% return to player (3% house edge)

type Currency = 'diamond' | 'coin';
type Phase = 'BET' | 'PLAYING' | 'CRASHED';

interface LiveBet {
  _id: string;
  userId: string;
  currency: Currency;
  betAmount: number;
  target: number;
}

// Exponential crash point distribution (mirrors real Aviator mechanics):
// ~30% chance < 2x, ~50% chance 2x-10x, ~20% chance 10x-30x.
// Uses the house-edge formula: crash = 0.99 / u (clamped to [1.0, 30.0]).
function generateCrashPoint(): number {
  // House edge: occasionally crash at 1x to maintain RTP
  if (Math.random() > RTP) return MIN_CRASH;
  const u = Math.random();
  // Exponential: low u → high multiplier, high u → low multiplier
  const crash = Math.max(MIN_CRASH, RTP / Math.max(u, 0.033)); // 0.033 ≈ RTP/MAX_CRASH
  return Math.round(Math.min(crash, MAX_CRASH) * 100) / 100;
}

// ─── Engine state (single shared flight, mirrors roulette.service.ts) ─
let running = false;
let phase: Phase = 'BET';
let phaseStartedAt = 0;
let multiplier = 0;
let currentRound: { roundId: string; roundNumber: number; crashPoint: number } | null = null;
let liveBets: LiveBet[] = [];
let cashedOutBets: any[] = [];
let roundNumber = 0;
let roundTimer: NodeJS.Timeout | null = null;
let tickTimer: NodeJS.Timeout | null = null;
let tickInFlight = false;
let roundStartInFlight = false;

const getRoom = () => 'aviator:room';

function broadcast(event: string, data: any) {
  try {
    getIO().emit(event, data);
    getIO().of('/aviator').emit(event, data);
  } catch {
    // socket not initialized yet
  }
}

function pushBalance(userId: string, currency: Currency, amount: number) {
  try {
    const payload = {
      coins: currency === 'coin' ? amount : undefined,
      diamonds: currency === 'diamond' ? amount : undefined,
    };
    getIO().to(`user:${userId}`).emit('balance:update', payload);
    try {
      getIO().of('/aviator').to(`user:${userId}`).emit('balance:update', payload);
    } catch {}
  } catch {
    // socket not initialized
  }
}

function gameState() {
  const now = Date.now();
  return {
    phase,
    roundNumber,
    multiplier: phase === 'PLAYING' ? multiplier : 0,
    crashPoint: phase === 'CRASHED' ? currentRound?.crashPoint ?? null : null,
    endsAt: phase === 'BET' ? phaseStartedAt + BET_PHASE_MS : phase === 'PLAYING' ? phaseStartedAt : 0,
    serverTime: now,
    liveBetCount: liveBets.length,
  };
}

function broadcastState() {
  broadcast('aviator:state', gameState());
}

function getMultiplier(now: number): number {
  const t = Math.max(0, (now - phaseStartedAt) / 1000);
  const m = 1 + 0.06 * t + Math.pow(0.06 * t, 2) - Math.pow(0.04 * t, 3) + Math.pow(0.04 * t, 4);
  return Math.round(m * 100) / 100;
}

// ─── Engine lifecycle ─────────────────────────────────────────────────

async function startRound() {
  if (roundStartInFlight) return;
  roundStartInFlight = true;
  if (roundTimer) {
    clearTimeout(roundTimer);
    roundTimer = null;
  }

  try {
    const crashPoint = generateCrashPoint();

    // Bounded retry: read the DB max, insert, and on a unique-index race
    // (duplicate roundNumber from a competing instance/restart) re-read and
    // retry instead of wedging the engine forever.
    let attempts = 0;
    while (attempts < 5) {
      attempts += 1;
      try {
        const last = await AviatorRound.findOne().sort({ roundNumber: -1 }).select('roundNumber');
        roundNumber = (last?.roundNumber || 0) + 1;
        const round = await AviatorRound.create({
          roundNumber,
          crashPoint,
          status: 'waiting',
        });
        currentRound = { roundId: String(round._id), roundNumber, crashPoint };
        break;
      } catch (e: any) {
        const isDup = e?.code === 11000;
        if (!isDup || attempts >= 5) throw e;
        // Duplicate key — another instance grabbed the same number. Retry.
      }
    }

    // Mark the previous round's active bets as lost
    if (liveBets.length > 0) {
      await AviatorBet.updateMany(
        { _id: { $in: liveBets.map((b) => b._id) }, status: 'active' },
        { $set: { status: 'lost' } }
      );
    }
    liveBets = [];
    cashedOutBets = [];

    phase = 'BET';
    multiplier = 0;
    phaseStartedAt = Date.now();

    broadcast('aviator:history', await getHistoryNumbers());
    broadcastState();
  } finally {
    roundStartInFlight = false;
  }
}

async function fly() {
  // Guard: only the first BET→PLAYING transition broadcasts.
  if (phase === 'PLAYING' || phase === 'CRASHED') return;

  phase = 'PLAYING';
  multiplier = 1;
  phaseStartedAt = Date.now();
  if (currentRound) {
    await AviatorRound.updateOne(
      { _id: currentRound.roundId },
      { $set: { status: 'flying', startedAt: new Date() } }
    );
  }
  broadcastState();
}

// Settle a bet at a given multiplier (atomic win credit)
async function settleBet(bet: LiveBet, at: number) {
  // Pure integer win diamonds (no decimal / dot values)
  const win = Math.floor(bet.betAmount * at);
  await AviatorBet.updateOne(
    { _id: bet._id },
    { $set: { status: 'cashed_out', cashOutAt: at, winAmount: win } }
  );
  const updated = await User.findOneAndUpdate(
    { _id: bet.userId },
    { $inc: { diamonds: win } },
    { new: true }
  );
  await Transaction.create({
    userId: bet.userId,
    type: 'game_win',
    amount: win,
    currency: 'diamond',
    status: 'completed',
    description: `Fly High cash-out at ${at}x (bet ${bet.betAmount} diamonds)`,
  });
  if (updated) {
    pushBalance(bet.userId, 'diamond', updated.diamonds);
    if (win > 0) {
      Promise.all([
        import('../models').then((m) => m.GiftEconomyConfig.getConfig()),
        import('./roomFeed.service'),
      ])
        .then(([cfg, { roomFeedService }]) => {
          const threshold = cfg.globalFeed?.gameWinThreshold ?? 1000;
          if (win >= threshold) {
            roomFeedService.announceLargeGameWin({
              source: 'aviator',
              username: updated.nickname || 'Player',
              amount: win,
              gameName: 'Aviator',
              ctaTarget: '/game/aviator',
            });
          }
        })
        .catch(() => {});
    }
  }
  cashedOutBets.push({
    betId: bet._id,
    userId: bet.userId,
    betAmount: bet.betAmount,
    status: 'cashed_out',
    cashOutAt: at,
    winAmount: win,
  });

  hostGameRewardService
    .rewardHostForCompletedRound({
      playerId: bet.userId,
      gameKey: 'aviator',
      roundId: currentRound?.roundId || bet._id,
    })
    .catch((err) => console.error('[Aviator] host reward error:', err));

  return updated;
}

// Auto cash-out when the multiplier reaches each bet's target
async function processAutoCashOuts() {
  const toCashOut = liveBets.filter(
    (b) => b.target > 0 && multiplier >= b.target
  );
  for (const bet of toCashOut) {
    await settleBet(bet, multiplier);
    liveBets = liveBets.filter((b) => b._id !== bet._id);
  }
  if (toCashOut.length > 0) broadcastState();
}

async function crash() {
  // Guard + set the phase synchronously BEFORE any await so a second tick
  // racing in cannot double-broadcast the result.
  if (phase === 'CRASHED') return;
  phase = 'CRASHED';
  phaseStartedAt = Date.now();

  if (currentRound) {
    await AviatorRound.updateOne(
      { _id: currentRound.roundId },
      { $set: { status: 'crashed', crashedAt: new Date() } }
    );
  }
  multiplier = currentRound?.crashPoint ?? MIN_CRASH;

  // Remaining active bets lose
  const losers = [...liveBets];
  if (losers.length > 0) {
    await AviatorBet.updateMany(
      { _id: { $in: losers.map((b) => b._id) }, status: 'active' },
      { $set: { status: 'lost' } }
    );
    const roundId = currentRound?.roundId;
    if (roundId) {
      const uniqueLosers = Array.from(new Set(losers.map((b) => b.userId)));
      for (const loserId of uniqueLosers) {
        hostGameRewardService
          .rewardHostForCompletedRound({
            playerId: loserId,
            gameKey: 'aviator',
            roundId,
          })
          .catch((err) => console.error('[Aviator] host reward error:', err));
      }
    }
  }
  liveBets = [];

  const hist = await getHistoryNumbers();

  broadcast('aviator:result', {
    roundNumber: currentRound?.roundNumber ?? 0,
    crashPoint: multiplier,
    results: [
      ...cashedOutBets,
      ...losers.map((b) => ({ betId: b._id, userId: b.userId, betAmount: b.betAmount, status: 'lost' })),
    ],
  });

  // Broadcast fresh history AFTER the round has crashed and saved to history
  broadcast('aviator:history', hist);

  broadcastState();

  if (roundTimer) clearTimeout(roundTimer);
  roundTimer = setTimeout(() => {
    startRound().catch((e) => console.error('[Aviator] startRound failed:', e?.message));
  }, RESULT_PAUSE_MS);
}

// Main loop
async function tick() {
  if (!running || tickInFlight) return;
  tickInFlight = true;

  try {
    const now = Date.now();
    if (phase === 'BET') {
      if (!currentRound) {
        await startRound();
      } else if (now - phaseStartedAt >= BET_PHASE_MS) {
        await fly();
      }
    } else if (phase === 'PLAYING') {
      if (!currentRound) {
        await crash();
      } else {
        multiplier = getMultiplier(now);
        await processAutoCashOuts();
        broadcastState();

        const crashPoint = currentRound?.crashPoint ?? MIN_CRASH;
        if (multiplier >= crashPoint) {
          multiplier = crashPoint;
          await crash();
        }
      }
    } else if (phase === 'CRASHED') {
      // Watchdog: if roundTimer failed or was missed, recover automatically
      if (!roundStartInFlight && now - phaseStartedAt >= RESULT_PAUSE_MS + 1500) {
        await startRound();
      }
    }
  } catch (e) {
    console.error('[Aviator] tick error:', e);
  } finally {
    tickInFlight = false;
  }
}

async function getHistoryNumbers() {
  const rounds = await AviatorRound.find({ status: 'crashed' })
    .sort({ roundNumber: -1 })
    .limit(40)
    .select('roundNumber crashPoint');
  const seen = new Set<number>();
  const unique: { roundNumber: number; crashPoint: number }[] = [];
  for (const r of rounds) {
    if (seen.has(r.roundNumber)) continue;
    seen.add(r.roundNumber);
    unique.push({ roundNumber: r.roundNumber, crashPoint: r.crashPoint });
    if (unique.length >= 25) break;
  }
  return unique;
}

// ─── Public API ───────────────────────────────────────────────────────

export const aviatorService = {
  async start() {
    if (running) return;
    running = true;
    console.log('✈️ Aviator game engine started');

    try {
      // Seed the next round number from the DB (max + 1)
      const last = await AviatorRound.findOne().sort({ roundNumber: -1 }).select('roundNumber');
      roundNumber = last?.roundNumber || 0;

      // Reconcile orphaned bets/rounds from a previous run
      await AviatorBet.updateMany({ status: 'active' }, { $set: { status: 'lost' } });
      await AviatorRound.updateMany(
        { status: { $in: ['waiting', 'flying'] } },
        { $set: { status: 'crashed', crashedAt: new Date() } }
      );

      await startRound();
    } catch (e) {
      console.error('[Aviator] initial startRound failed (tick watchdog will retry):', e);
    }

    if (tickTimer) clearInterval(tickTimer);
    tickTimer = setInterval(tick, TICK_MS);
  },

  stop() {
    if (tickTimer) clearInterval(tickTimer);
    if (roundTimer) clearTimeout(roundTimer);
    tickTimer = null;
    roundTimer = null;
    running = false;
    console.log('✈️ Aviator game engine stopped');
  },

  isRunning() {
    return running;
  },

  getState() {
    return gameState();
  },

  getHistoryNumbers() {
    return getHistoryNumbers();
  },

  async placeBet(userId: string, data: { betAmount?: number; target?: number; currency?: Currency }) {
    const { betAmount: rawAmount, target: rawTarget } = data;

    if (phase !== 'BET' || !currentRound) {
      throw new AppError('Bets are closed for this round', 400);
    }
    // Strictly integer bet amount in diamonds (no dot / decimals)
    const betAmount = Math.floor(Number(rawAmount));
    if (!betAmount || betAmount < MIN_BET || betAmount > MAX_BET) {
      throw new AppError(`Bet must be between ${MIN_BET} and ${MAX_BET} diamonds`, 400);
    }
    // Manual cash-out by default (target = 0). Do NOT auto cash out at 1.01x!
    let target = Number(rawTarget) || 0;
    if (target > MAX_CRASH) target = MAX_CRASH; // max 30x
    const currency: Currency = 'diamond';

    // Atomic diamond balance check + deduct
    const updated = await User.findOneAndUpdate(
      { _id: userId, diamonds: { $gte: betAmount } },
      { $inc: { diamonds: -betAmount } },
      { new: true }
    );
    if (!updated) {
      throw new AppError('Your diamond balance is not enough', 400);
    }

    await Transaction.create({
      userId,
      type: 'game_bet',
      amount: betAmount,
      currency: 'diamond',
      status: 'completed',
      description: `Fly High bet (${betAmount} diamonds)`,
    });

    const bet = await AviatorBet.create({
      userId,
      roundId: currentRound.roundId,
      currency: 'diamond',
      betAmount,
      target,
      status: 'active',
      winAmount: 0,
    });
    liveBets.push({
      _id: String(bet._id),
      userId,
      currency: 'diamond',
      betAmount,
      target,
    });
    pushBalance(userId, 'diamond', updated.diamonds);

    return { success: true, betId: String(bet._id), balance: updated.diamonds };
  },

  async cashOut(userId: string, betId?: string) {
    if (phase !== 'PLAYING') {
      throw new AppError('Game is not flying', 400);
    }

    const bet = betId
      ? liveBets.find((b) => b.userId === userId && b._id === betId)
      : liveBets.find((b) => b.userId === userId);

    if (!bet) throw new AppError('No active bet found', 404);

    const at = multiplier;
    const updated = await settleBet(bet, at);
    liveBets = liveBets.filter((b) => b._id !== bet._id);
    broadcastState();

    return {
      betId: bet._id,
      cashOutAt: at,
      winAmount: Math.floor(bet.betAmount * at),
      balance: updated?.diamonds,
    };
  },

  async getUserHistory(userId: string, page: number, limit: number) {
    const total = await AviatorBet.countDocuments({ userId });
    const data = await AviatorBet.find({ userId })
      .populate('roundId', 'crashPoint roundNumber status')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);
    return { data, total };
  },

  async getStats() {
    const [totalBets, totalWins, rounds] = await Promise.all([
      AviatorBet.countDocuments(),
      AviatorBet.countDocuments({ status: 'cashed_out' }),
      AviatorRound.countDocuments(),
    ]);
    return { totalBets, totalWins, rounds };
  },
};
