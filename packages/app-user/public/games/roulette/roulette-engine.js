/**
 * Framework-agnostic European Roulette Engine + Web Audio FX.
 * Designed for easy drop-in integration with any UI or backend server.
 */

export const WHEEL_SEQUENCE = Object.freeze([
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26
]);

export const RED_NUMBERS = new Set([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36
]);

export function getNumberColor(num) {
  if (num === 0) return 'green';
  return RED_NUMBERS.has(num) ? 'red' : 'black';
}

export const DEFAULT_ZONES = Object.freeze({
  zero:   { label: '0',     multiplier: 0, match: (n) => n === 0 },
  dozen1: { label: '1-12',  multiplier: 1, match: (n) => n >= 1 && n <= 12 },
  dozen2: { label: '13-24', multiplier: 2, match: (n) => n >= 13 && n <= 24 },
  dozen3: { label: '25-36', multiplier: 3, match: (n) => n >= 25 && n <= 36 },
  odd:    { label: 'ODD',   multiplier: 1, dynamic: true, match: (n) => n !== 0 && n % 2 === 1 },
  even:   { label: 'EVEN',  multiplier: 1, dynamic: true, match: (n) => n !== 0 && n % 2 === 0 }
});

export function formatCompact(value) {
  const num = Number(value) || 0;
  if (num >= 1_000_000) {
    const m = num / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(2).replace(/\.?0+$/, '')}M`;
  }
  if (num >= 1_000) {
    const k = num / 1_000;
    return `${Number.isInteger(k) ? k : k.toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(Math.round(num));
}

export function cryptoRandomInt(maxExclusive) {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const array = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    let rand;
    do {
      crypto.getRandomValues(array);
      rand = array[0];
    } while (rand >= limit);
    return rand % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

/**
 * Lightweight zero-asset sound effects using Web Audio API.
 */
export class SoundFX {
  constructor(enabled = true) {
    this.enabled = enabled;
    this.ctx = null;
    this._customSpinBuffer = null;
    this._htmlSpinAudio = null;
    this._activeSpinSource = null;
    this._activeSpinGain = null;
    this._activeOscillators = [];

    if (typeof window !== 'undefined') {
      this._loadCustomSpinAudio('audio/roulette-spin.mp3');
    }
  }

  async _loadCustomSpinAudio(url) {
    try {
      this._htmlSpinAudio = new Audio(url);
      this._htmlSpinAudio.preload = 'auto';

      const resp = await fetch(url);
      if (!resp.ok) return;
      const arrayBuf = await resp.arrayBuffer();
      const ctx = this._ensureCtx();
      if (ctx) {
        this._customSpinBuffer = await ctx.decodeAudioData(arrayBuf);
      }
    } catch (_) {
      // Procedural synthesis fallback remains active
    }
  }

  _ensureCtx() {
    if (!this.enabled) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    // If ctx became available after fetch, decode custom buffer if pending
    if (this.ctx && !this._customSpinBuffer && this._htmlSpinAudio?.src) {
      fetch(this._htmlSpinAudio.src)
        .then(r => r.arrayBuffer())
        .then(b => this.ctx.decodeAudioData(b))
        .then(decoded => { this._customSpinBuffer = decoded; })
        .catch(() => {});
    }
    return this.ctx;
  }

  playChip() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1150, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.055);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  playTick(urgent = false) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(urgent ? 880 : 660, now);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  /**
   * Authentic roulette spin sound:
   * Uses the user's custom high-fidelity audio recording (roulette-spin.mp3)
   * with seamless fallback to procedural Web Audio synthesis.
   */
  playSpin(duration = 4.0) {
    if (!this.enabled) return;
    this.stopSpin();

    const ctx = this._ensureCtx();

    // 1. Preferred: Web Audio decoded buffer for zero-latency instant start
    if (ctx && this._customSpinBuffer) {
      const source = ctx.createBufferSource();
      source.buffer = this._customSpinBuffer;
      const gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(0.95, ctx.currentTime);
      source.connect(gainNode).connect(ctx.destination);
      source.start(ctx.currentTime);
      this._activeSpinSource = source;
      this._activeSpinGain = gainNode;
      return;
    }

    // 2. HTML5 Audio element fallback
    if (this._htmlSpinAudio) {
      try {
        this._htmlSpinAudio.currentTime = 0;
        this._htmlSpinAudio.volume = 0.95;
        const playPromise = this._htmlSpinAudio.play();
        if (playPromise !== undefined) {
          playPromise.catch(() => {});
        }
        return;
      } catch (_) {}
    }

    // 3. Procedural multi-stage synthesis fallback
    if (!ctx) return;
    const now = ctx.currentTime;
    const sampleRate = ctx.sampleRate;
    const bufferSize = Math.floor(sampleRate * Math.min(duration + 0.2, 5.5));
    const noiseBuffer = ctx.createBuffer(1, bufferSize, sampleRate);
    const output = noiseBuffer.getChannelData(0);

    let lastOut = 0.0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      output[i] = (lastOut + 0.022 * white) / 1.022;
      lastOut = output[i];
      output[i] *= 3.8;
    }

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.8, now);
    filter.frequency.setValueAtTime(1750, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + duration * 0.72);

    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(0.001, now);
    gainNode.gain.exponentialRampToValueAtTime(0.20, now + 0.12);
    gainNode.gain.setValueAtTime(0.20, now + duration * 0.50);
    gainNode.gain.exponentialRampToValueAtTime(0.001, now + duration * 0.78);

    noiseSource.connect(filter).connect(gainNode).connect(ctx.destination);
    noiseSource.start(now);
    noiseSource.stop(now + duration * 0.82);

    this._activeSpinSource = noiseSource;
    this._activeSpinGain = gainNode;

    const bounceOffsets = [0.65, 0.71, 0.77, 0.83, 0.88, 0.93, 0.97, 1.0];
    const bouncePitches = [1680, 1450, 1300, 1120, 960, 830, 720, 560];
    const bounceGains = [0.14, 0.13, 0.12, 0.11, 0.10, 0.09, 0.08, 0.12];

    this._activeOscillators = [];

    bounceOffsets.forEach((ratio, idx) => {
      const bounceTime = now + duration * ratio;
      const freq = bouncePitches[idx];
      const vol = bounceGains[idx];

      const osc = ctx.createOscillator();
      const bGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, bounceTime);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.42, bounceTime + 0.036);

      bGain.gain.setValueAtTime(vol, bounceTime);
      bGain.gain.exponentialRampToValueAtTime(0.001, bounceTime + 0.040);

      osc.connect(bGain).connect(ctx.destination);
      osc.start(bounceTime);
      osc.stop(bounceTime + 0.042);
      this._activeOscillators.push(osc);
    });
  }

  stopSpin() {
    if (this._activeSpinSource) {
      try {
        this._activeSpinSource.stop();
        this._activeSpinSource.disconnect();
      } catch (_) {}
      this._activeSpinSource = null;
    }
    if (this._activeSpinGain) {
      try {
        this._activeSpinGain.disconnect();
      } catch (_) {}
      this._activeSpinGain = null;
    }
    if (this._htmlSpinAudio) {
      try {
        this._htmlSpinAudio.pause();
        this._htmlSpinAudio.currentTime = 0;
      } catch (_) {}
    }
    if (this._activeOscillators && this._activeOscillators.length) {
      for (const osc of this._activeOscillators) {
        try {
          osc.stop();
          osc.disconnect();
        } catch (_) {}
      }
      this._activeOscillators = [];
    }
  }

  playWin() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.12, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.25);
    });
  }
}

export class RouletteGame {
  /**
   * @param {Object} options
   * @param {number} [options.initialBalance=10000]
   * @param {number} [options.bettingSeconds=30]
   * @param {number[]} [options.chipValues=[100, 1000, 10000, 100000]]
   * @param {boolean} [options.autoCountdown=true]
   * @param {boolean} [options.simulateTableBets=true]
   * @param {number[]} [options.initialHistory=[27, 14, 0, 32, 8, 19, 2, 35]]
   * @param {Function} [options.onStateChange]
   * @param {Function} [options.onBetPlace]
   * @param {Function} [options.onSpinStart]
   * @param {Function} [options.onSpinRequest] - Async hook returning { winningNumber } from backend
   * @param {Function} [options.onRoundResult]
   * @param {Function} [options.onError]
   * @param {Function} [options.onExit]
   */
  constructor(options = {}) {
    this.config = {
      initialBalance: 10_000,
      bettingSeconds: 30,
      resultDisplayMs: 3200,
      chipValues: [100, 1000, 10_000, 100_000],
      autoCountdown: true,
      simulateTableBets: true,
      initialHistory: [27, 14, 0, 32, 8, 19, 2, 35],
      zones: DEFAULT_ZONES,
      ...options
    };

    this.sound = new SoundFX(true);
    this.balance = this.config.initialBalance;
    this.selectedChip = this.config.chipValues[0];
    this.phase = 'BETTING'; // 'BETTING' | 'SPINNING' | 'RESULT'
    this.timeLeft = this.config.bettingSeconds;
    this.roundId = 1;
    this.playerCount = this.config.simulateTableBets ? 12 : 1;
    try {
      const saved = localStorage.getItem('roulette_round_history');
      const parsed = saved ? JSON.parse(saved) : null;
      this.history = Array.isArray(parsed) && parsed.length > 0
        ? parsed.slice(0, 25)
        : [...this.config.initialHistory];
    } catch {
      this.history = [...this.config.initialHistory];
    }
    this.lastRoundBets = null;
    this.lastResult = null;

    this.myBets = this._emptyBets();
    this.tableBets = this._emptyBets();
    this._timerId = null;
    this._resultTimeoutId = null;
  }

  _emptyBets() {
    const map = {};
    for (const key of Object.keys(this.config.zones)) {
      map[key] = 0;
    }
    return map;
  }

  start() {
    this._beginBettingRound();
  }

  destroy() {
    clearInterval(this._timerId);
    clearTimeout(this._resultTimeoutId);
    this.sound.stopSpin();
  }

  setSoundEnabled(enabled) {
    this.sound.enabled = Boolean(enabled);
    if (!this.sound.enabled) {
      this.sound.stopSpin();
    }
    this._emitState();
  }

  setSimulateTableBets(enabled) {
    this.config.simulateTableBets = Boolean(enabled);
    if (!this.config.simulateTableBets) {
      this.playerCount = 1;
      this.tableBets = { ...this.myBets };
    } else {
      this.playerCount = 6 + cryptoRandomInt(14);
      if (this.phase === 'BETTING') {
        this._seedAmbientBets();
      }
    }
    this._emitState();
  }

  selectChip(value) {
    if (!this.config.chipValues.includes(value)) return false;
    this.selectedChip = value;
    this.sound.playChip();
    this._emitState();
    return true;
  }

  placeBet(zoneId, amount = this.selectedChip) {
    if (this.phase !== 'BETTING') {
      this._emitError('Betting is closed for this spin.');
      return false;
    }
    if (!this.config.zones[zoneId]) return false;
    if (amount <= 0 || this.balance < amount) {
      this._emitError('Insufficient balance for this chip.');
      return false;
    }

    this.balance -= amount;
    this.myBets[zoneId] += amount;
    this.tableBets[zoneId] += amount;
    this.sound.playChip();

    this.config.onBetPlace?.({
      roundId: this.roundId,
      zoneId,
      amount,
      myBet: this.myBets[zoneId],
      balance: this.balance
    });

    this._emitState({ addedChip: { zoneId, amount, isMine: true } });
    return true;
  }

  repeatLastBets() {
    if (this.phase !== 'BETTING' || !this.lastRoundBets) return false;
    const needed = Object.values(this.lastRoundBets).reduce((a, b) => a + b, 0);
    if (needed === 0) return false;
    if (this.balance < needed) {
      this._emitError('Not enough balance to repeat previous bets.');
      return false;
    }

    for (const [zoneId, amt] of Object.entries(this.lastRoundBets)) {
      if (amt > 0) {
        this.balance -= amt;
        this.myBets[zoneId] += amt;
        this.tableBets[zoneId] += amt;
        this._emitState({ addedChip: { zoneId, amount: amt, isMine: true } });
      }
    }
    this.sound.playChip();
    this._emitState();
    return true;
  }

  pickBalancedWinningNumber() {
    // 60% chance to land on 0
    if (cryptoRandomInt(100) < 60) {
      return 0;
    }

    // 1. Analyze recent colors from history for the remaining 40%
    const recent = this.history.slice(0, 6);
    const last1 = recent[0];
    const last2 = recent[1];
    const last1IsBlack = last1 !== undefined && last1 !== 0 && !RED_NUMBERS.has(last1);
    const last2IsBlack = last2 !== undefined && last2 !== 0 && !RED_NUMBERS.has(last2);
    const last1IsRed = last1 !== undefined && RED_NUMBERS.has(last1);
    const last2IsRed = last2 !== undefined && RED_NUMBERS.has(last2);

    const blackCount = recent.filter(n => n !== 0 && !RED_NUMBERS.has(n)).length;
    const redCount = recent.filter(n => RED_NUMBERS.has(n)).length;

    let targetColor;
    // Strict anti-streak rule: If 2 Blacks in a row, FORCE Red!
    if (last1IsBlack && last2IsBlack) {
      targetColor = 'red';
    } else if (last1IsRed && last2IsRed) {
      // If 2 Reds in a row, FORCE Black!
      targetColor = 'black';
    } else if (blackCount > redCount) {
      // Re-balance when Black is ahead
      targetColor = Math.random() < 0.75 ? 'red' : 'black';
    } else if (redCount > blackCount) {
      targetColor = Math.random() < 0.75 ? 'black' : 'red';
    } else {
      // Balanced coin flip between red and black
      targetColor = cryptoRandomInt(2) === 0 ? 'red' : 'black';
    }

    // 2. Select balanced number from candidate pool avoiding repetition
    const recentSet = new Set(this.history.slice(0, 5));
    const allCandidates = targetColor === 'red'
      ? Array.from(RED_NUMBERS)
      : Array.from({ length: 36 }, (_, i) => i + 1).filter(n => !RED_NUMBERS.has(n));

    const freshCandidates = allCandidates.filter(n => !recentSet.has(n));
    const pool = freshCandidates.length > 0 ? freshCandidates : allCandidates;

    // Pick uniformly from the balanced candidate pool
    return pool[cryptoRandomInt(pool.length)];
  }

  async spinNow() {
    if (this.phase !== 'BETTING') return;
    clearInterval(this._timerId);
    this.phase = 'SPINNING';
    this.timeLeft = 0;

    // Save non-zero user bets for Repeat button next round
    const totalUserBet = Object.values(this.myBets).reduce((a, b) => a + b, 0);
    if (totalUserBet > 0) {
      this.lastRoundBets = { ...this.myBets };
    }

    this._emitState();

    let winningNumber;
    try {
      if (typeof this.config.onSpinRequest === 'function') {
        const res = await this.config.onSpinRequest({
          roundId: this.roundId,
          bets: { ...this.myBets }
        });
        winningNumber = Number(res?.winningNumber);
      }
    } catch (err) {
      this._emitError(err?.message || 'Spin request failed, using local RNG.');
    }

    if (!Number.isInteger(winningNumber) || winningNumber < 0 || winningNumber > 36) {
      winningNumber = this.pickBalancedWinningNumber();
    }

    this.sound.playSpin(4.0);

    this.config.onSpinStart?.({
      roundId: this.roundId,
      winningNumber,
      bets: { ...this.myBets }
    });
  }

  /**
   * Called by the UI/renderer once the wheel spin animation finishes.
   */
  completeSpin(winningNumber) {
    if (this.phase !== 'SPINNING') return;

    this.sound.stopSpin();
    this.phase = 'RESULT';
    const color = getNumberColor(winningNumber);
    const winningZones = [];
    let totalBet = 0;
    let totalWin = 0;

    for (const [zoneId, zone] of Object.entries(this.config.zones)) {
      const stake = this.myBets[zoneId] || 0;
      totalBet += stake;
      if (zone.match(winningNumber)) {
        winningZones.push(zoneId);
        if (stake > 0) {
          const mult = this.zoneMultipliers?.[zoneId] ?? zone.multiplier;
          totalWin += Math.round(stake * mult);
        }
      }
    }

    this.balance += totalWin;
    if (totalWin > 0) {
      this.sound.playWin();
    }

    this.history = [winningNumber, ...this.history].slice(0, 25);
    try { localStorage.setItem('roulette_round_history', JSON.stringify(this.history)); } catch {}
    this.lastResult = {
      roundId: this.roundId,
      winningNumber,
      color,
      winningZones,
      totalBet,
      totalWin,
      netProfit: totalWin - totalBet,
      balance: this.balance
    };

    this.config.onRoundResult?.(this.lastResult);
    this._emitState();

    this._resultTimeoutId = setTimeout(() => {
      this.roundId += 1;
      this._beginBettingRound();
    }, this.config.resultDisplayMs);
  }

  resetDemoBalance() {
    if (this.phase === 'SPINNING') return;
    this.balance = this.config.initialBalance;
    this._emitState();
  }

  _beginBettingRound() {
    clearInterval(this._timerId);
    clearTimeout(this._resultTimeoutId);

    this.phase = 'BETTING';
    this.timeLeft = this.config.bettingSeconds;
    this.myBets = this._emptyBets();
    this.tableBets = this._emptyBets();
    this.lastResult = null;
    this.zoneMultipliers = this._rollZoneMultipliers();

    if (this.config.simulateTableBets) {
      this.playerCount = 6 + cryptoRandomInt(14);
      this._seedAmbientBets();
    } else {
      this.playerCount = 1;
    }

    this._emitState({ clearChips: true });

    if (this.config.autoCountdown) {
      this._timerId = setInterval(() => {
        if (this.phase !== 'BETTING') return;
        this.timeLeft -= 1;
        if (this.config.simulateTableBets && this.timeLeft > 1) {
          this._tickAmbientBet();
        }
        if (this.timeLeft <= 3 && this.timeLeft > 0) {
          this.sound.playTick(this.timeLeft === 1);
        }
        this._emitState();
        if (this.timeLeft <= 0) {
          this.spinNow();
        }
      }, 1000);
    }
  }

  _rollZoneMultipliers() {
    const map = {};
    for (const [id, zone] of Object.entries(this.config.zones)) {
      if (zone.dynamic || id === 'odd' || id === 'even') {
        map[id] = 1 + cryptoRandomInt(3); // Random 1X to 3X
      } else {
        map[id] = zone.multiplier;
      }
    }
    return map;
  }

  _seedAmbientBets() {
    const screenshotPresets = {
      zero: [100, 1000],
      dozen1: [1000, 1000, 1000, 1000, 100, 100, 100, 100],
      dozen2: [1000, 1000, 100, 100, 100, 100],
      dozen3: [1000, 1000, 100],
      odd: [1000, 1000, 100, 100],
      even: [1000, 1000, 1000, 1000, 1000]
    };

    for (const [zoneId, chips] of Object.entries(screenshotPresets)) {
      if (this.tableBets[zoneId] !== undefined) {
        for (const amount of chips) {
          this.tableBets[zoneId] += amount;
          this._emitState({ addedChip: { zoneId, amount, isMine: false } });
        }
      }
    }
  }

  _tickAmbientBet() {
    if (cryptoRandomInt(10) > 6) return;
    const keys = Object.keys(this.config.zones);
    const chips = [100, 1000, 1000];
    const zoneId = keys[cryptoRandomInt(keys.length)];
    const amount = chips[cryptoRandomInt(chips.length)];
    this.tableBets[zoneId] += amount;
    this._emitState({ addedChip: { zoneId, amount, isMine: false } });
  }

  _emitState(meta = {}) {
    this.config.onStateChange?.(this.getSnapshot(), meta);
  }

  _emitError(message) {
    this.config.onError?.(message);
  }

  getSnapshot() {
    return {
      roundId: this.roundId,
      phase: this.phase,
      timeLeft: this.timeLeft,
      balance: this.balance,
      selectedChip: this.selectedChip,
      playerCount: this.playerCount,
      myBets: { ...this.myBets },
      tableBets: { ...this.tableBets },
      zoneMultipliers: { ...(this.zoneMultipliers || {}) },
      canRepeat: Boolean(this.lastRoundBets) && this.phase === 'BETTING',
      history: [...this.history],
      lastResult: this.lastResult,
      soundEnabled: this.sound.enabled,
      simulateCrowd: this.config.simulateTableBets
    };
  }
}
