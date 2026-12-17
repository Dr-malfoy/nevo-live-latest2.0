import { AppError } from '../middleware/errorHandler';
import type { IRevenueSplitConfig } from '../models/GiftEconomyConfig';

export interface RevenueSplitResult {
  grossAmount: number;
  hostShare: number;
  agencyShare: number;
  platformShare: number;
  hostPercent: number;
  agencyPercent: number;
  platformPercent: number;
}

export function validateSplitConfig(split: Partial<IRevenueSplitConfig>): {
  hostPercent: number;
  agencyPercent: number;
  platformPercent: number;
  noAgencyFallback: 'platform' | 'host';
} {
  const hostPercent = Number(split.hostPercent);
  const agencyPercent = Number(split.agencyPercent);
  const platformPercent = Number(split.platformPercent);

  if (
    !Number.isInteger(hostPercent) ||
    !Number.isInteger(agencyPercent) ||
    !Number.isInteger(platformPercent) ||
    hostPercent < 0 ||
    agencyPercent < 0 ||
    platformPercent < 0
  ) {
    throw new AppError('Revenue split percentages must be non-negative integers', 400);
  }

  if (hostPercent + agencyPercent + platformPercent !== 100) {
    throw new AppError('Revenue split percentages must total exactly 100%', 400);
  }

  const noAgencyFallback = split.noAgencyFallback === 'host' ? 'host' : 'platform';
  return { hostPercent, agencyPercent, platformPercent, noAgencyFallback };
}

/**
 * Integer-math revenue split so `hostShare + agencyShare + platformShare === grossAmount`
 * with zero coin loss or creation.
 */
export function calculateRevenueSplit(
  grossAmount: number,
  hasAgency: boolean,
  config: IRevenueSplitConfig
): RevenueSplitResult {
  const safeGross = Math.max(0, Math.floor(grossAmount));
  const { hostPercent, agencyPercent, platformPercent, noAgencyFallback } = config;

  let hostShare = Math.floor((safeGross * hostPercent) / 100);
  const agencyShare = hasAgency ? Math.floor((safeGross * agencyPercent) / 100) : 0;

  if (!hasAgency && noAgencyFallback === 'host') {
    hostShare += Math.floor((safeGross * agencyPercent) / 100);
  }

  const platformShare = safeGross - hostShare - agencyShare;

  return {
    grossAmount: safeGross,
    hostShare,
    agencyShare,
    platformShare,
    hostPercent,
    agencyPercent: hasAgency ? agencyPercent : 0,
    platformPercent: hasAgency ? platformPercent : 100 - (noAgencyFallback === 'host' ? hostPercent + agencyPercent : hostPercent),
  };
}
