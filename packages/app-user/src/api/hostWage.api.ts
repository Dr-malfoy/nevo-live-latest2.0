import client from './client';
import type { ApiResponse } from '../types';

export interface HostWageTier {
  threshold: number;
  hourlyRate: number;
  maxHoursPerDay: number;
  maxDailyReward: number;
  label: string;
}

export interface ComputedWageTier extends HostWageTier {
  isBase: boolean;
  nextTier: HostWageTier | null;
  stillNeedForNext: number;
}

export type HostWageStatus =
  | { eligible: false }
  | {
      eligible: true;
      dateKey: string;
      cycleStart: string;
      cycleEnd: string;
      cycleLabel: string;
      countedCoins: number;
      baseRate: number;
      currentTier: ComputedWageTier;
      tiers: HostWageTier[];
      currentHourlyRate: number;
      currentPoints: number;
      nextLevelTargetPoints: number;
      pointsLeftToLevelUp: number;
      progressPercent: number;
      upcomingTiers: number[];
      liveMinutes: number;
      liveSeconds?: number;
      isLive?: boolean;
      completedHours: number;
      claimedHours: number;
      maxHoursPerDay: number;
      claimableHours: number;
      maxHoursReached: boolean;
      currentHourMinutes: number;
      currentHourSeconds?: number;
      targetMinutesPerHour: number;
      targetSecondsPerHour?: number;
      rewardEarnedToday: number;
    };

export interface HostWageClaimResult {
  rewardCoins: number;
  tier: ComputedWageTier;
  claimedHours: number;
  maxHoursPerDay: number;
  liveMinutes: number;
  countedCoins: number;
  balance: { coins: number; diamonds: number };
}

export const hostWageApi = {
  getStatus: () => client.get<ApiResponse<HostWageStatus>>('/host-wage/status'),
  claimHour: () => client.post<ApiResponse<HostWageClaimResult>>('/host-wage/claim'),
};
