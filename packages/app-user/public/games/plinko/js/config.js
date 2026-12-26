/**
 * Plinko Game Configuration
 * Contains multipliers, rows, risk settings, physics parameters and theme colors
 */

const PLINKO_CONFIG = {
  // Multipliers for different row counts and risk levels
  multipliers: {
    12: {
      regular: [33, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 33],
      low:     [10, 5, 2.5, 1.6, 1.2, 0.8, 0.5, 0.8, 1.2, 1.6, 2.5, 5, 10],
      high:    [170, 24, 8, 3, 1.2, 0.3, 0.2, 0.3, 1.2, 3, 8, 24, 170]
    },
    14: {
      regular: [58, 15, 7, 4, 1.9, 1, 0.5, 0.2, 0.5, 1, 1.9, 4, 7, 15, 58],
      low:     [15, 7, 3.5, 1.8, 1.4, 0.9, 0.5, 0.3, 0.5, 0.9, 1.4, 1.8, 3.5, 7, 15],
      high:    [420, 56, 18, 5, 1.9, 0.3, 0.2, 0.1, 0.2, 0.3, 1.9, 5, 18, 56, 420]
    },
    16: {
      regular: [110, 41, 10, 5, 3, 1.5, 1, 0.5, 0.3, 0.5, 1, 1.5, 3, 5, 10, 41, 110],
      low:     [16, 9, 4, 2.5, 1.7, 1.3, 1, 0.5, 0.5, 0.5, 1, 1.3, 1.7, 2.5, 4, 9, 16],
      high:    [1000, 130, 26, 9, 4, 2, 0.3, 0.2, 0.2, 0.2, 0.3, 2, 4, 9, 26, 130, 1000]
    }
  },

  // Color mapping by normalized multiplier intensity
  getSlotColor: function(multiplier, rowCount, riskLevel = 'regular') {
    const list = this.multipliers[rowCount][riskLevel];
    const minVal = Math.min(...list);
    const maxVal = Math.max(...list);
    
    // Calculate relative index from center to edge
    const centerIdx = (list.length - 1) / 2;
    // Map based on value
    if (multiplier >= 100) return { bg: '#c90022', text: '#ffffff', glow: 'rgba(201, 0, 34, 0.8)' };
    if (multiplier >= 40)  return { bg: '#e62200', text: '#ffffff', glow: 'rgba(230, 34, 0, 0.8)' };
    if (multiplier >= 15)  return { bg: '#f25000', text: '#ffffff', glow: 'rgba(242, 80, 0, 0.8)' };
    if (multiplier >= 7)   return { bg: '#f87d00', text: '#ffffff', glow: 'rgba(248, 125, 0, 0.8)' };
    if (multiplier >= 4)   return { bg: '#ff9d00', text: '#111122', glow: 'rgba(255, 157, 0, 0.8)' };
    if (multiplier >= 2)   return { bg: '#ebb900', text: '#111122', glow: 'rgba(235, 185, 0, 0.8)' };
    if (multiplier >= 1.5) return { bg: '#b2d900', text: '#111122', glow: 'rgba(178, 217, 0, 0.8)' };
    if (multiplier >= 1.0) return { bg: '#00cc44', text: '#ffffff', glow: 'rgba(0, 204, 68, 0.8)' };
    if (multiplier >= 0.5) return { bg: '#00c982', text: '#111122', glow: 'rgba(0, 201, 130, 0.8)' };
    return { bg: '#00d2c4', text: '#111122', glow: 'rgba(0, 210, 196, 0.8)' };
  },

  // Default initial game state
  defaults: {
    initialDiamonds: 26932300,
    betAmount: 1000,
    minBet: 10,
    maxBet: 5000000,
    betStep: 100,
    rows: 16,
    risk: 'regular', // 'low' | 'regular' | 'high'
    autoDropInterval: 340, // ms between drops in auto mode
  },

  // Tightened Probability Configuration:
  // - Outer edge (1000x / max): 0.5% total (0.25% left + 0.25% right = 1 in 200 drops)
  // - Secondary big wins (>= 10x, non-edge): 2.5%
  // - Center low/break-even & small-mid (< 10x): 97.0%
  probabilities: {
    edgeMax: 0.005, // 0.5%
    bigWin: 0.025,  // 2.5%
    low: 0.82,      // 82%
    mid: 0.15       // 15%
  },

  // Helper to categorize slots into low, mid, and high
  getBucketTiers: function(rowCount, riskLevel = 'regular') {
    const list = this.multipliers[rowCount] ? this.multipliers[rowCount][riskLevel] : this.multipliers[16].regular;
    const tiers = { low: [], mid: [], high: [] };

    list.forEach((val, idx) => {
      if (val <= 1.0) {
        tiers.low.push(idx);       // Center low multipliers (e.g. 0.2x - 1x)
      } else if (val < 10) {
        tiers.mid.push(idx);       // Mid multipliers (e.g. 1.1x - 7x)
      } else {
        tiers.high.push(idx);      // High multipliers (e.g. 10x - 110x+)
      }
    });

    if (tiers.low.length === 0) tiers.low.push(Math.floor(list.length / 2));
    if (tiers.mid.length === 0) tiers.mid = [...tiers.low];
    if (tiers.high.length === 0) tiers.high = [0, list.length - 1];

    return tiers;
  },

  // Pick target bucket according to tightened probabilities (0.5% edge max, 2.5% big win, 97% center/mid)
  pickTargetBucket: function(rowCount, riskLevel = 'regular') {
    const list = this.multipliers[rowCount] ? this.multipliers[rowCount][riskLevel] : this.multipliers[16].regular;
    const tiers = this.getBucketTiers(rowCount, riskLevel);
    const rand = Math.random();

    if (rand < this.probabilities.edgeMax) {
      return Math.random() < 0.5 ? 0 : list.length - 1;
    }
    if (rand < this.probabilities.edgeMax + this.probabilities.bigWin) {
      const innerHigh = tiers.high.filter((idx) => idx !== 0 && idx !== list.length - 1);
      const pool = innerHigh.length > 0 ? innerHigh : tiers.high;
      return pool[Math.floor(Math.random() * pool.length)];
    }
    if (rand < this.probabilities.edgeMax + this.probabilities.bigWin + this.probabilities.low) {
      return tiers.low[Math.floor(Math.random() * tiers.low.length)];
    }
    return tiers.mid[Math.floor(Math.random() * tiers.mid.length)];
  },

  // Physics simulation tuning (sweet spot: snappy, bouncy, yet clear and natural)
  physics: {
    gravity: 0.20,           // slightly faster, snappy arcade drop
    ballRestitution: 0.60,   // crisp responsive bounce
    pegRestitution: 0.56,
    ballFriction: 0.994,     // natural air resistance
    ballRadiusScale: 0.015,  // Scaled relative to canvas width
    pegRadiusScale: 0.009,
    pegHitGlowDuration: 300, // ms
    jitterRange: 0.26,       // Micro horizontal variance on collision
  }
};

window.PLINKO_CONFIG = PLINKO_CONFIG;
