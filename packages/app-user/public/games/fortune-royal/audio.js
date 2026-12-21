// Synthesized Web Audio sound effects for Fortune Royal
window.SlotAudio = (() => {
  let ctx = null;
  let enabled = true;

  function ensureContext() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, duration, type = "sine", volume = 0.12, delay = 0) {
    const c = ensureContext();
    if (!c) return;
    const t = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  return {
    setEnabled(val) {
      enabled = Boolean(val);
    },
    isEnabled() {
      return enabled;
    },
    click() {
      tone(680, 0.05, "triangle", 0.08);
    },
    spinStart() {
      tone(320, 0.09, "triangle", 0.1);
      tone(480, 0.11, "triangle", 0.1, 0.05);
    },
    reelStop(index) {
      tone(140 + index * 28, 0.09, "square", 0.08);
    },
    wheelTick() {
      tone(920, 0.03, "triangle", 0.06);
    },
    win() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => tone(n, 0.18, "triangle", 0.12, i * 0.07));
    },
    bigWin() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
      notes.forEach((n, i) => tone(n, 0.28, "sawtooth", 0.08, i * 0.08));
    }
  };
})();
