/**
 * Lightweight Web Audio API Synthesizer for Teen Patti Gold Sound Effects
 * Requires no external audio assets.
 */
class SoundManager {
  constructor() {
    this.enabled = true;
    this.ctx = null;
  }

  setEnabled(value) {
    this.enabled = Boolean(value);
  }

  _ensureContext() {
    if (!this.enabled || typeof window === "undefined") return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _tone(freq, duration, type = "sine", gainPeak = 0.12, delay = 0) {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playChip() {
    this._tone(1320, 0.06, "triangle", 0.12, 0);
    this._tone(1980, 0.05, "sine", 0.08, 0.02);
  }

  playCardFlip() {
    this._tone(520, 0.08, "triangle", 0.09, 0);
    this._tone(780, 0.07, "sine", 0.06, 0.03);
  }

  playTick() {
    this._tone(880, 0.05, "square", 0.04, 0);
  }

  playWin() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this._tone(n, 0.22, "triangle", 0.12, idx * 0.08);
    });
  }

  playClick() {
    this._tone(640, 0.045, "sine", 0.07, 0);
  }
}

export const sound = new SoundManager();
