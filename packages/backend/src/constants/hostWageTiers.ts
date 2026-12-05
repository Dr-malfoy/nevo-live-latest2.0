export interface HostWageTier {
  threshold: number;
  hourlyRate: number;
  maxHoursPerDay: number;
  maxDailyReward: number;
  label: string;
}

export const BASE_HOURLY_RATE = 1_000;
export const BASE_MAX_HOURS_PER_DAY = 1;
export const MINUTES_PER_HOUR = 60;
export const CYCLE_DAYS = 7;

/**
 * Mandatory Task Reward System (Hourly Wage) tiers.
 * Ordered ascending by cumulative 7-day cycle gift coin threshold.
 */
export const HOST_WAGE_TIERS: readonly HostWageTier[] = [
  { threshold: 300_000, hourlyRate: 3_000, maxHoursPerDay: 4, maxDailyReward: 12_000, label: '3,000/h' },
  { threshold: 500_000, hourlyRate: 5_000, maxHoursPerDay: 4, maxDailyReward: 20_000, label: '5,000/h' },
  { threshold: 900_000, hourlyRate: 9_000, maxHoursPerDay: 4, maxDailyReward: 36_000, label: '9,000/h' },
  { threshold: 1_200_000, hourlyRate: 12_000, maxHoursPerDay: 4, maxDailyReward: 48_000, label: '12,000/h' },
  { threshold: 1_800_000, hourlyRate: 18_000, maxHoursPerDay: 4, maxDailyReward: 72_000, label: '18,000/h' },
  { threshold: 2_800_000, hourlyRate: 28_000, maxHoursPerDay: 4, maxDailyReward: 112_000, label: '28,000/h' },
  { threshold: 4_000_000, hourlyRate: 40_000, maxHoursPerDay: 4, maxDailyReward: 160_000, label: '40,000/h' },
  { threshold: 5_000_000, hourlyRate: 50_000, maxHoursPerDay: 4, maxDailyReward: 200_000, label: '50,000/h' },
  { threshold: 7_000_000, hourlyRate: 70_000, maxHoursPerDay: 5, maxDailyReward: 350_000, label: '70,000/h' },
  { threshold: 12_000_000, hourlyRate: 120_000, maxHoursPerDay: 6, maxDailyReward: 720_000, label: '120,000/h' },
] as const;

export interface ComputedWageTier {
  threshold: number;
  hourlyRate: number;
  maxHoursPerDay: number;
  maxDailyReward: number;
  label: string;
  isBase: boolean;
  nextTier: HostWageTier | null;
  stillNeedForNext: number;
}

/**
 * Computes the active hourly wage tier for a given cumulative 7-day gift coin count.
 * Returns the highest tier whose threshold <= countedCoins, or the base 1,000/h rate.
 */
export function computeTier(countedCoins: number): ComputedWageTier {
  const safeCount = Math.max(0, Number.isFinite(countedCoins) ? countedCoins : 0);

  let matched: HostWageTier | null = null;
  for (const tier of HOST_WAGE_TIERS) {
    if (safeCount >= tier.threshold) {
      matched = tier;
    } else {
      break;
    }
  }

  const nextTier = HOST_WAGE_TIERS.find((t) => safeCount < t.threshold) ?? null;
  const stillNeedForNext = nextTier ? Math.max(0, nextTier.threshold - safeCount) : 0;

  if (!matched) {
    return {
      threshold: 0,
      hourlyRate: BASE_HOURLY_RATE,
      maxHoursPerDay: BASE_MAX_HOURS_PER_DAY,
      maxDailyReward: BASE_HOURLY_RATE * BASE_MAX_HOURS_PER_DAY,
      label: `${BASE_HOURLY_RATE.toLocaleString('en-US')}/h`,
      isBase: true,
      nextTier,
      stillNeedForNext,
    };
  }

  return {
    ...matched,
    isBase: false,
    nextTier,
    stillNeedForNext,
  };
}
