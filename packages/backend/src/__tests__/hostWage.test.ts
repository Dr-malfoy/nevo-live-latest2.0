import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeTier, BASE_HOURLY_RATE, HOST_WAGE_TIERS } from '../constants/hostWageTiers';
import { hostWageService, formatCycleLabel } from '../services/hostWage.service';

describe('Mandatory Task Reward System (Hourly Wage)', () => {
  it('returns base 1,000/h rate below 300,000 coins', () => {
    const t0 = computeTier(0);
    assert.equal(t0.hourlyRate, BASE_HOURLY_RATE);
    assert.equal(t0.isBase, true);
    assert.equal(t0.maxHoursPerDay, 1);
    assert.equal(t0.nextTier?.threshold, 300_000);
    assert.equal(t0.stillNeedForNext, 300_000);

    const t299 = computeTier(299_999);
    assert.equal(t299.hourlyRate, 1_000);
    assert.equal(t299.isBase, true);
    assert.equal(t299.stillNeedForNext, 1);
  });

  it('matches exact tier boundaries from 300K up to 12M+', () => {
    assert.equal(computeTier(300_000).hourlyRate, 3_000);
    assert.equal(computeTier(500_000).hourlyRate, 5_000);
    assert.equal(computeTier(900_000).hourlyRate, 9_000);
    assert.equal(computeTier(1_200_000).hourlyRate, 12_000);
    assert.equal(computeTier(1_800_000).hourlyRate, 18_000);
    assert.equal(computeTier(2_800_000).hourlyRate, 28_000);
    assert.equal(computeTier(4_000_000).hourlyRate, 40_000);
    assert.equal(computeTier(5_000_000).hourlyRate, 50_000);

    const t7m = computeTier(7_000_000);
    assert.equal(t7m.hourlyRate, 70_000);
    assert.equal(t7m.maxHoursPerDay, 5);

    const t12m = computeTier(12_000_000);
    assert.equal(t12m.hourlyRate, 120_000);
    assert.equal(t12m.maxHoursPerDay, 6);
    assert.equal(t12m.nextTier, null);
    assert.equal(t12m.stillNeedForNext, 0);

    assert.equal(computeTier(25_000_000).hourlyRate, 120_000);
  });

  it('simulates the 3-day cumulative scenario and day-8 cycle reset', () => {
    // Day 1: receives 300K -> tier 3,000/h, max 4h = 12,000
    let cumulative = 300_000;
    const day1 = computeTier(cumulative);
    assert.equal(day1.hourlyRate, 3_000);
    assert.equal(day1.maxHoursPerDay, 4);
    assert.equal(day1.hourlyRate * 1, 3_000);
    assert.equal(day1.hourlyRate * day1.maxHoursPerDay, 12_000);

    // Day 2: receives 200K more -> cumulative 500K -> 5,000/h, max 4h = 20,000
    cumulative += 200_000;
    const day2 = computeTier(cumulative);
    assert.equal(cumulative, 500_000);
    assert.equal(day2.hourlyRate, 5_000);
    assert.equal(day2.hourlyRate * day2.maxHoursPerDay, 20_000);

    // Day 3: receives 1,000K more -> cumulative 1,500K -> highest matching tier 1.2M -> 12,000/h, max 4h = 48,000
    cumulative += 1_000_000;
    const day3 = computeTier(cumulative);
    assert.equal(cumulative, 1_500_000);
    assert.equal(day3.threshold, 1_200_000);
    assert.equal(day3.hourlyRate, 12_000);
    assert.equal(day3.hourlyRate * day3.maxHoursPerDay, 48_000);

    // Day 8 (new cycle): cumulative resets to 0, rate back to 1,000/h
    cumulative = 0;
    const day8 = computeTier(cumulative);
    assert.equal(day8.hourlyRate, 1_000);
    assert.equal(day8.isBase, true);
  });

  it('enforces Female ID + face verification eligibility', () => {
    assert.equal(hostWageService.isEligible({ gender: 'female', verification: { faceVerified: true } }), true);
    assert.equal(hostWageService.isEligible({ gender: 'female', verification: { verified: true } }), true);
    assert.equal(hostWageService.isEligible({ gender: 'female', verification: { faceVerified: false } }), false);
    assert.equal(hostWageService.isEligible({ gender: 'male', verification: { faceVerified: true } }), false);
    assert.equal(hostWageService.isEligible({ gender: 'unspecified', verification: { faceVerified: true } }), false);
    assert.equal(hostWageService.isEligible(null), false);
  });

  it('formats 7-day cycle label in Bangladesh time (DD/MM - DD/MM)', () => {
    // 2026-11-29 00:00:00 +06:00 -> 2026-11-28T18:00:00.000Z
    const start = new Date('2026-11-28T18:00:00.000Z');
    // 7 days later (exclusive end: 2026-12-06 00:00:00 +06:00)
    const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
    assert.equal(formatCycleLabel(start, end), '29/11 - 5/12');
    assert.equal(HOST_WAGE_TIERS.length, 10);
  });
});
