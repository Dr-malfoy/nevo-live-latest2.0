import { Lucky99RoundHistory, Lucky99Slot } from '../models';
import { getIO } from '../socket';

const BET_PHASE_MS = 15000;
const SPIN_PHASE_MS = 5000;

const SLOT_MULTIPLIERS: Record<Lucky99Slot, number> = {
  watermelon: 2,
  '99': 3,
  plum: 2,
};

let running = false;
let phase: 'betting' | 'spinning' = 'betting';
let roundNumber = 0;
let phaseEndsAt = 0;
let timer: NodeJS.Timeout | null = null;

function pickWinningSlot(): Lucky99Slot {
  const r = Math.random();
  if (r < 0.42) return 'watermelon';
  if (r < 0.84) return 'plum';
  return '99';
}

async function getLatestHistory(limit = 25) {
  const docs = await Lucky99RoundHistory.find()
    .sort({ createdAt: -1 })
    .limit(limit)
    .select('roundNumber winningSlot multiplier createdAt')
    .lean();
  return docs;
}

async function startBettingPhase() {
  if (!running) return;
  phase = 'betting';
  roundNumber += 1;
  phaseEndsAt = Date.now() + BET_PHASE_MS;

  try {
    getIO().emit('lucky99:state', {
      roundNumber,
      phase,
      endsAt: phaseEndsAt,
      serverTime: Date.now(),
    });
  } catch {}

  timer = setTimeout(() => {
    startSpinPhase().catch((e) => console.error('[Lucky99] spin error:', e));
  }, BET_PHASE_MS);
}

async function startSpinPhase() {
  if (!running) return;
  phase = 'spinning';
  phaseEndsAt = Date.now() + SPIN_PHASE_MS;

  const winningSlot = pickWinningSlot();
  const multiplier = SLOT_MULTIPLIERS[winningSlot];

  try {
    await Lucky99RoundHistory.create({
      roundNumber,
      winningSlot,
      multiplier,
    });
  } catch (e: any) {
    if (e?.code !== 11000) {
      console.error('[Lucky99] save history error:', e);
    }
  }

  try {
    getIO().emit('lucky99:round_result', {
      roundNumber,
      winningSlot,
      multiplier,
      createdAt: new Date().toISOString(),
    });
  } catch {}

  timer = setTimeout(() => {
    startBettingPhase().catch((e) => console.error('[Lucky99] betting error:', e));
  }, SPIN_PHASE_MS);
}

export const lucky99Service = {
  async start() {
    if (running) return;
    running = true;
    const last = await Lucky99RoundHistory.findOne().sort({ roundNumber: -1 }).select('roundNumber').lean();
    roundNumber = last?.roundNumber || 0;
    console.log('🍀 Lucky 99 game engine started');
    await startBettingPhase();
  },

  stop() {
    running = false;
    if (timer) clearTimeout(timer);
    timer = null;
  },

  async getState() {
    const history = await getLatestHistory(25);
    return {
      roundNumber,
      phase,
      endsAt: phaseEndsAt,
      serverTime: Date.now(),
      history,
    };
  },
};
