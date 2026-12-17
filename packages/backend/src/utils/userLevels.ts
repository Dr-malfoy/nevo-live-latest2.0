export const MAX_LEVEL = 1000;
export const MAX_WEALTH_EXP = 100_000_000;
export const MAX_WEALTH_DIAMONDS = 100_000_000; // Alias for backwards compatibility
export const MAX_LIVE_EXP = 100_000_000;

export interface LevelInfo {
  level: number;
  currentPoints: number;
  tierMin: number;
  tierNext: number;
  progress: number;
  remaining: number;
}

export interface LevelMilestone {
  level: number;
  min: number;
  next: number;
}

/**
 * Generates level milestones with exact formula:
 * Level 1 needs 100,000 diamonds to reach Level 2.
 * Each subsequent level increases the requirement by 50,000 diamonds (Level 2 requires 150,000 more, etc.).
 * Level 1: min 0, next 100,000
 * Level 2: min 100,000, next 250,000
 * Level 3: min 250,000, next 450,000
 * Level 4: min 450,000, next 700,000
 */
function generateExpMilestones(): LevelMilestone[] {
  const milestones: LevelMilestone[] = [];
  let currentMin = 0;
  for (let lvl = 1; lvl <= MAX_LEVEL; lvl++) {
    milestones.push({ level: lvl, min: currentMin, next: 0 });
    const stepNeeded = 100_000 + (lvl - 1) * 50_000;
    currentMin += stepNeeded;
  }
  for (let i = 0; i < milestones.length - 1; i++) {
    milestones[i].next = milestones[i + 1].min;
  }
  milestones[milestones.length - 1].next = Infinity;
  return milestones;
}

export const WEALTH_MILESTONES: LevelMilestone[] = generateExpMilestones();
export const LIVE_MILESTONES: LevelMilestone[] = generateExpMilestones();

export function formatLiveTime(minutes: number): string {
  if (minutes < 60) {
    return `${minutes} min${minutes === 1 ? '' : 's'}`;
  }
  const hours = Math.floor(minutes / 60);
  const remainingMins = minutes % 60;
  if (remainingMins === 0) {
    return `${hours} hr${hours === 1 ? '' : 's'}`;
  }
  return `${hours}h ${remainingMins}m`;
}

function computeLevelFromMilestones(exp: number, milestones: LevelMilestone[]): LevelInfo {
  const points = Math.max(0, exp || 0);

  let matched = milestones[0];
  for (let i = milestones.length - 1; i >= 0; i--) {
    if (points >= milestones[i].min) {
      matched = milestones[i];
      break;
    }
  }

  const level = Math.max(1, matched.level);

  if (matched.next === Infinity) {
    return {
      level,
      currentPoints: Math.max(points, matched.min),
      tierMin: matched.min,
      tierNext: matched.min,
      progress: 100,
      remaining: 0,
    };
  }

  const effectivePoints = Math.max(points, matched.min);
  const span = matched.next - matched.min;
  const currentInTier = Math.max(0, effectivePoints - matched.min);
  const progress = span > 0 ? Math.min(100, Math.max(0, (currentInTier / span) * 100)) : 100;
  const remaining = Math.max(0, matched.next - effectivePoints);

  return {
    level,
    currentPoints: effectivePoints,
    tierMin: matched.min,
    tierNext: matched.next,
    progress: Number(progress.toFixed(1)),
    remaining,
  };
}

/**
 * Wealth Level is calculated strictly from gifts sent and coins/diamonds spent.
 */
export function calculateWealthLevel(wealthExp: number = 0, _fallbackLevel?: number): LevelInfo {
  return computeLevelFromMilestones(wealthExp, WEALTH_MILESTONES);
}

/**
 * Live Level is calculated strictly from gifts received.
 */
export function calculateLiveLevel(liveExp: number = 0, _fallbackLevel?: number): LevelInfo {
  return computeLevelFromMilestones(liveExp, LIVE_MILESTONES);
}
