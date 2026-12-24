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

export function calculateGiftShare(amount: number, percent: number): number {
  const safeAmount = Math.max(0, Number(amount) || 0);
  const safePercent = Math.max(0, Number(percent) || 0);
  return Math.round((safeAmount * safePercent / 100 + Number.EPSILON) * 100) / 100;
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

/** Split gift revenue to two decimal places without losing or creating coins. */
export function calculateRevenueSplit(
  grossAmount: number,
  hasAgency: boolean,
  config: IRevenueSplitConfig
): RevenueSplitResult {
  const safeGross = calculateGiftShare(grossAmount, 100);
  const { hostPercent, agencyPercent, platformPercent, noAgencyFallback } = config;

  let hostShare = calculateGiftShare(safeGross, hostPercent);
  const agencyShare = hasAgency ? calculateGiftShare(safeGross, agencyPercent) : 0;

  if (!hasAgency && noAgencyFallback === 'host') {
    hostShare += calculateGiftShare(safeGross, agencyPercent);
  }

  const platformShare = Math.round((safeGross - hostShare - agencyShare + Number.EPSILON) * 100) / 100;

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
