import client from './client';
import type { ApiResponse } from '../types';
import type { GuardianDurationMonths, GuardianTierKey } from '../lib/guardianConfig';

export interface GuardianUserSummary {
  _id: string;
  uid: string;
  nickname: string;
  avatar?: string;
  cover?: string;
  level?: number;
  wealthLevel?: number;
  liveLevel?: number;
  hostBadge?: string;
  role?: string;
  online?: boolean;
  isLive?: boolean;
  isInParty?: boolean;
  source?: string;
}

export interface GuardianRecord {
  _id: string;
  tier: GuardianTierKey;
  tierName: string;
  durationMonths: GuardianDurationMonths;
  totalDiamonds: number;
  startedAt: string;
  expiresAt: string;
  remainingDays: number;
  status: 'active' | 'expired';
  renewCount?: number;
  guardianUser?: GuardianUserSummary;
  targetUser?: GuardianUserSummary;
}

export interface UserGuardiansResponse {
  targetUserId: string;
  highestTier: GuardianTierKey | null;
  primaryGuardian: GuardianRecord | null;
  alternateMembers: GuardianRecord[];
  totalCount: number;
}

export interface GuardianConfigResponse {
  currency: 'diamond';
  durations: GuardianDurationMonths[];
  tiers: {
    key: GuardianTierKey;
    name: string;
    rank: number;
    pricePerMonthDiamonds: number;
    tagline: string;
  }[];
  revenueSplit: {
    hostPercent: number;
    agencyPercent: number;
    platformPercent: number;
  };
}

export interface ActivateGuardianResponse {
  guardian: GuardianRecord | null;
  totalDiamonds: number;
  senderDiamonds: number;
  senderCoins: number;
  receiverEarnedCoins: number;
  agencyEarnedCoins: number;
  adminEarnedCoins: number;
  split: {
    grossAmount: number;
    hostShare: number;
    agencyShare: number;
    platformShare: number;
    hostPercent: number;
    agencyPercent: number;
    platformPercent: number;
  };
  unlockedEffects?: {
    badge?: any;
    tier: GuardianTierKey;
    entryEffect: string;
    avatarFrame: string;
  };
}

export const guardianApi = {
  getConfig: () => client.get<ApiResponse<GuardianConfigResponse>>('/guardian/config'),

  getUserGuardians: (targetUserId: string) =>
    client.get<ApiResponse<UserGuardiansResponse>>(`/guardian/user/${targetUserId}`),

  getMyGuardians: () => client.get<ApiResponse<GuardianRecord[]>>('/guardian/my'),

  getGuardMe: () => client.get<ApiResponse<GuardianRecord[]>>('/guardian/guard-me'),

  getPickerUsers: (q?: string) =>
    client.get<ApiResponse<GuardianUserSummary[]>>('/guardian/users', {
      params: q ? { q } : undefined,
    }),

  activate: (payload: {
    targetUserId: string;
    tier: GuardianTierKey;
    durationMonths: GuardianDurationMonths;
    idempotencyKey?: string;
  }) => client.post<ApiResponse<ActivateGuardianResponse>>('/guardian/activate', payload),
};
