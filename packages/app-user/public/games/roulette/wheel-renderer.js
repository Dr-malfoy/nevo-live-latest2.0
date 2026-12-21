import { WHEEL_SEQUENCE, getNumberColor } from './roulette-engine.js';

const POCKET_COUNT = WHEEL_SEQUENCE.length; // 37
const SLICE_RAD = (Math.PI * 2) / POCKET_COUNT;

const COLOR_HEX = {
  red: '#d31414',
  black: '#13161c',
  green: '#00c334'
};

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutQuart(t) {
  return 1 - Math.pow(1 - t, 4);
}

export class WheelRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.wheelAngle = 0;
    this.ballAngle = 0; // Exactly at 0 green pocket at rest (3 o'clock)
    this.ballRadiusRatio = 0.72;
    this.spinning = false;
    this.rafId = null;

    this._resize();
    this._draw();

    window.addEventListener('resize', () => {
      this._resize();
      this._draw();
    });
  }

  _resize() {
    const w = this.canvas.clientWidth || 300;
    this.canvas.width = w * this.dpr;
    this.canvas.height = w * this.dpr;
    this.size = w;
    this.cx = w / 2;
    this.cy = w / 2;
    this.outerR = w * 0.485;
  }

  spinTo(winningNumber, onComplete) {
    cancelAnimationFrame(this.rafId);
    this.spinning = true;

    const targetIdx = WHEEL_SEQUENCE.indexOf(winningNumber);
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      this.wheelAngle = 0;
      this.ballAngle = targetIdx * SLICE_RAD;
      this.ballRadiusRatio = 0.72;
      this.spinning = false;
      this._draw();
      onComplete?.();
      return;
    }

    const duration = 4000; // Aligned with the 3.95s custom spin audio
    const startTime = performance.now();

    // 1. Wheel rotates clockwise by 3 full turns + fractional angle
    const startWheel = this.wheelAngle;
    const wheelRotations = 3;
    const wheelDelta = Math.PI * 2 * wheelRotations + (Math.PI * 2) * 0.42;
    const endWheel = startWheel + wheelDelta;

    // The winning pocket's exact world angle when wheel finishes
    const finalPocketWorldAngle = endWheel + targetIdx * SLICE_RAD;

    // 2. Ball orbits counter-clockwise (strictly decreasing angle)
    // Makes ~5 full revolutions and lands smoothly in finalPocketWorldAngle
    const startBall = this.ballAngle;
    const targetMod = ((finalPocketWorldAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const startMod = ((startBall % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

    let ccwDelta = targetMod - startMod;
    if (ccwDelta >= 0) ccwDelta -= Math.PI * 2; // Strict CCW negative direction
    const ballRevolutions = 5;
    const totalBallDelta = ccwDelta - Math.PI * 2 * ballRevolutions;
    const endBall = startBall + totalBallDelta;

    const trackR = 0.88;
    const pocketR = 0.72;

    const easeWheel = (t) => 1 - Math.pow(1 - t, 3);
    const easeBall = (t) => 1 - Math.pow(1 - t, 2.75);

    const tick = (now) => {
      const elapsed = now - startTime;
      const t = Math.min(elapsed / duration, 1);

      // Smoothly update wheel angle (always clockwise)
      this.wheelAngle = startWheel + wheelDelta * easeWheel(t);

      // Smoothly update ball angle (strictly counter-clockwise, never reverses or double-stops)
      this.ballAngle = startBall + totalBallDelta * easeBall(t);

      // Radial position: on outer track initially, then drops smoothly into pocket
      if (t < 0.65) {
        this.ballRadiusRatio = trackR;
      } else if (t < 0.94) {
        const dropT = (t - 0.65) / (0.94 - 0.65);
        const dropEase = easeOutCubic(dropT);
        const bounce = Math.sin(dropT * Math.PI * 2) * (1 - dropT) * 0.032;
        this.ballRadiusRatio = trackR - (trackR - pocketR) * dropEase + bounce;
      } else {
        this.ballRadiusRatio = pocketR;
      }

      this._draw();

      if (t < 1) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.wheelAngle = endWheel;
        this.ballAngle = finalPocketWorldAngle;
        this.ballRadiusRatio = pocketR;
        this.spinning = false;
        this._draw();
        onComplete?.();
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  _draw() {
    const ctx = this.ctx;
    const { cx, cy, outerR, dpr } = this;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, this.size, this.size);

    // 1. Outer 3D Gold Metallic Rim with authentic bevels
    const goldGrad = ctx.createLinearGradient(cx - outerR, cy - outerR, cx + outerR, cy + outerR);
    goldGrad.addColorStop(0, '#fff4a3');
    goldGrad.addColorStop(0.25, '#f5b018');
    goldGrad.addColorStop(0.55, '#c57404');
    goldGrad.addColorStop(0.85, '#e99d12');
    goldGrad.addColorStop(1, '#ffdf6a');

    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fillStyle = goldGrad;
    ctx.fill();

    // Outer rim bevel ring
    ctx.beginPath();
    ctx.arc(cx, cy, outerR * 0.965, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, outerR * 0.93, 0, Math.PI * 2);
    ctx.strokeStyle = '#9c5304';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 2. Ball Track (Mahogany Wood / Dark Bronze Bowl)
    const trackOuterR = outerR * 0.92;
    const trackGrad = ctx.createRadialGradient(cx, cy, outerR * 0.68, cx, cy, trackOuterR);
    trackGrad.addColorStop(0, '#532204');
    trackGrad.addColorStop(0.65, '#7c380d');
    trackGrad.addColorStop(1, '#3b1602');

    ctx.beginPath();
    ctx.arc(cx, cy, trackOuterR, 0, Math.PI * 2);
    ctx.fillStyle = trackGrad;
    ctx.fill();

    // 8 Diamond Brass Deflectors
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + 0.15;
      const dx = cx + Math.cos(a) * (outerR * 0.885);
      const dy = cy + Math.sin(a) * (outerR * 0.885);
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(a);
      ctx.fillStyle = '#ffdf6a';
      ctx.beginPath();
      ctx.moveTo(0, -4.5);
      ctx.lineTo(2.5, 0);
      ctx.lineTo(0, 4.5);
      ctx.lineTo(-2.5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 3. Rotating Wheel Rotor
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.wheelAngle);

    const ringOuterR = outerR * 0.845;
    const pocketOuterR = outerR * 0.685;
    const coneOuterR = outerR * 0.54;

    for (let i = 0; i < POCKET_COUNT; i++) {
      const num = WHEEL_SEQUENCE[i];
      const colorKey = getNumberColor(num);
      const a0 = i * SLICE_RAD - SLICE_RAD / 2;
      const a1 = a0 + SLICE_RAD;

      // Outer number cell
      ctx.beginPath();
      ctx.moveTo(Math.cos(a0) * coneOuterR, Math.sin(a0) * coneOuterR);
      ctx.arc(0, 0, ringOuterR, a0, a1);
      ctx.arc(0, 0, coneOuterR, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = COLOR_HEX[colorKey];
      ctx.fill();

      // Pocket inner shadow
      ctx.beginPath();
      ctx.arc(0, 0, pocketOuterR, a0, a1);
      ctx.arc(0, 0, coneOuterR, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.fill();

      // Gold fret divider
      ctx.beginPath();
      ctx.moveTo(Math.cos(a0) * coneOuterR, Math.sin(a0) * coneOuterR);
      ctx.lineTo(Math.cos(a0) * ringOuterR, Math.sin(a0) * ringOuterR);
      ctx.strokeStyle = '#e0aa3e';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Number text - significantly larger, bold & high-contrast
      const midA = i * SLICE_RAD;
      ctx.save();
      ctx.rotate(midA + Math.PI / 2);
      ctx.fillStyle = '#ffffff';
      const fontSize = Math.max(12, Math.round(outerR * 0.082));
      ctx.font = `900 ${fontSize}px "Segoe UI", system-ui, -apple-system, Roboto, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
      ctx.shadowBlur = 3;
      ctx.shadowOffsetY = 0.5;
      ctx.fillText(String(num), 0, -outerR * 0.765);
      ctx.restore();
    }

    // Concentric gold rings
    [ringOuterR, pocketOuterR, coneOuterR].forEach((r, idx) => {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = idx === 1 ? 'rgba(255, 225, 120, 0.75)' : '#f3be43';
      ctx.lineWidth = idx === 0 ? 2 : 1.4;
      ctx.stroke();
    });

    // Inner warm mahogany wood bowl
    const woodGrad = ctx.createRadialGradient(-10, -10, 8, 0, 0, coneOuterR);
    woodGrad.addColorStop(0, '#bd6a27');
    woodGrad.addColorStop(0.65, '#874211');
    woodGrad.addColorStop(1, '#522206');

    ctx.beginPath();
    ctx.arc(0, 0, coneOuterR - 1, 0, Math.PI * 2);
    ctx.fillStyle = woodGrad;
    ctx.fill();

    // 4-arm brass turret with spherical knobs
    const armLen = coneOuterR * 0.72;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.32;
      ctx.save();
      ctx.rotate(a);

      // Arm
      const armGrad = ctx.createLinearGradient(0, -3, 0, 3);
      armGrad.addColorStop(0, '#fff5a8');
      armGrad.addColorStop(0.5, '#eab308');
      armGrad.addColorStop(1, '#854d0e');
      ctx.fillStyle = armGrad;
      ctx.fillRect(0, -2.5, armLen, 5);

      // End sphere knob
      const knobGrad = ctx.createRadialGradient(armLen - 1.5, -1.5, 1, armLen, 0, 6.5);
      knobGrad.addColorStop(0, '#fffbeb');
      knobGrad.addColorStop(0.5, '#f59e0b');
      knobGrad.addColorStop(1, '#78350f');
      ctx.beginPath();
      ctx.arc(armLen, 0, 5.8, 0, Math.PI * 2);
      ctx.fillStyle = knobGrad;
      ctx.fill();
      ctx.restore();
    }

    // Center Spire Hub
    const hubGrad = ctx.createRadialGradient(-3, -3, 2, 0, 0, 16);
    hubGrad.addColorStop(0, '#fffbeb');
    hubGrad.addColorStop(0.4, '#f59e0b');
    hubGrad.addColorStop(1, '#78350f');
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fillStyle = hubGrad;
    ctx.fill();

    ctx.restore(); // end rotor

    // 4. White Ivory Roulette Ball
    const bx = cx + Math.cos(this.ballAngle) * (outerR * this.ballRadiusRatio);
    const by = cy + Math.sin(this.ballAngle) * (outerR * this.ballRadiusRatio);
    const ballR = Math.max(5.8, outerR * 0.034);

    // Ball drop shadow
    ctx.beginPath();
    ctx.arc(bx + 1.2, by + 1.5, ballR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fill();

    // Ball highlight
    const ballGrad = ctx.createRadialGradient(bx - ballR * 0.35, by - ballR * 0.35, 1, bx, by, ballR);
    ballGrad.addColorStop(0, '#ffffff');
    ballGrad.addColorStop(0.65, '#f1f5f9');
    ballGrad.addColorStop(1, '#94a3b8');
    ctx.beginPath();
    ctx.arc(bx, by, ballR, 0, Math.PI * 2);
    ctx.fillStyle = ballGrad;
    ctx.fill();

    ctx.restore();
  }
}
