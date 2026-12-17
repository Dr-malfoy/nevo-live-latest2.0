export const MAX_LEVEL = 100;
export const MAX_WEALTH_EXP = 100_000_000;
export const MAX_WEALTH_DIAMONDS = 100_000_000; // Alias for backwards compatibility
export const MAX_LIVE_EXP = 100_000_000;

export interface LevelInfo {
  level: number;
  currentPoints: number;
  tierMin: number;
  tierNext: number;
  progress: number; // 0 to 100
  remaining: number;
}

export interface LevelMilestone {
  level: number;
  min: number;
  next: number;
}

/**
 * Generates progressive milestones from Level 1 (0 EXP)
 * up to Level 100 (targetMaxExp, default 100,000,000 EXP).
 */
function generateExpMilestones(targetMaxExp: number = 100_000_000, power: number = 2.5): LevelMilestone[] {
  const milestones: LevelMilestone[] = [];
  for (let lvl = 1; lvl <= MAX_LEVEL; lvl++) {
    if (lvl === 1) {
      milestones.push({ level: lvl, min: 0, next: 0 });
      continue;
    }
    if (lvl === MAX_LEVEL) {
      milestones.push({ level: lvl, min: targetMaxExp, next: Infinity });
      continue;
    }
    const ratio = (lvl - 1) / (MAX_LEVEL - 1);
    let min = Math.round(targetMaxExp * Math.pow(ratio, power));
    if (min >= 10_000_000) min = Math.round(min / 100_000) * 100_000;
    else if (min >= 1_000_000) min = Math.round(min / 10_000) * 10_000;
    else if (min >= 100_000) min = Math.round(min / 1_000) * 1_000;
    else if (min >= 10_000) min = Math.round(min / 100) * 100;
    else if (min >= 1_000) min = Math.round(min / 50) * 50;
    else min = Math.round(min / 10) * 10;

    const prevMin = milestones[milestones.length - 1].min;
    if (min <= prevMin) {
      min = prevMin + 50;
    }

    milestones.push({ level: lvl, min, next: 0 });
  }
  for (let i = 0; i < MAX_LEVEL - 1; i++) {
    milestones[i].next = milestones[i + 1].min;
  }
  return milestones;
}

// 100-Level Ladders for Wealth Level (Gifts Sent & Spending) & Live Level (Gifts Received)
export const WEALTH_MILESTONES: LevelMilestone[] = generateExpMilestones(MAX_WEALTH_EXP, 2.5);
export const LIVE_MILESTONES: LevelMilestone[] = generateExpMilestones(MAX_LIVE_EXP, 2.5);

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

  const level = Math.min(MAX_LEVEL, Math.max(1, matched.level));

  if (level >= MAX_LEVEL) {
    return {
      level: MAX_LEVEL,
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
