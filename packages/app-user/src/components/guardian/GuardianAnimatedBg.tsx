import React, { useEffect, useRef } from 'react';
import { GUARDIAN_THEMES, type GuardianTierKey } from '../../lib/guardianConfig';

interface GuardianAnimatedBgProps {
  tier: GuardianTierKey;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  alphaSpeed: number;
  colorIdx: number;
  kind: 'orb' | 'shard' | 'dust';
  rotation: number;
  rotSpeed: number;
}

export const GuardianAnimatedBg: React.FC<GuardianAnimatedBgProps> = ({ tier }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tierRef = useRef<GuardianTierKey>(tier);
  tierRef.current = tier;

  const theme = GUARDIAN_THEMES[tier];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = parent ? parent.clientWidth : window.innerWidth;
      height = parent ? parent.clientHeight : window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const particles: Particle[] = Array.from({ length: 42 }, (_, i) => ({
      x: Math.random() * (width || 400),
      y: Math.random() * (height || 800),
      vx: (Math.random() - 0.5) * 0.35,
      vy: -(0.18 + Math.random() * 0.45),
      size: i % 5 === 0 ? 3.5 + Math.random() * 3.5 : 1.2 + Math.random() * 2.4,
      alpha: 0.15 + Math.random() * 0.65,
      alphaSpeed: (Math.random() > 0.5 ? 1 : -1) * (0.004 + Math.random() * 0.008),
      colorIdx: i % 4,
      kind: i % 6 === 0 ? 'shard' : i % 3 === 0 ? 'orb' : 'dust',
      rotation: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 0.025,
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      const activeTheme = GUARDIAN_THEMES[tierRef.current];
      const colors = activeTheme.particleColors;

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.rotSpeed;
        p.alpha += p.alphaSpeed;

        if (p.alpha >= 0.85 || p.alpha <= 0.12) {
          p.alphaSpeed *= -1;
          p.alpha = Math.max(0.12, Math.min(0.85, p.alpha));
        }

        if (p.y < -20) {
          p.y = height + 15;
          p.x = Math.random() * width;
        }
        if (p.x < -20) p.x = width + 15;
        if (p.x > width + 20) p.x = -15;

        const color = colors[p.colorIdx % colors.length];
        ctx.save();
        ctx.globalAlpha = p.alpha;

        if (tierRef.current === 'diamond' && p.kind === 'shard') {
          // Shimmering diamond prism facet
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = color;
          ctx.shadowColor = color;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.moveTo(0, -p.size * 1.6);
          ctx.lineTo(p.size * 1.05, 0);
          ctx.lineTo(0, p.size * 1.6);
          ctx.lineTo(-p.size * 1.05, 0);
          ctx.closePath();
          ctx.fill();
        } else if (p.kind === 'orb') {
          // Soft glowing light orb
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 3.2);
          grad.addColorStop(0, color);
          grad.addColorStop(1, 'transparent');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 3.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Floating mist/dust sparkle
          ctx.fillStyle = color;
          ctx.shadowColor = color;
          ctx.shadowBlur = 6;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden transition-all duration-700"
      style={{
        background: `linear-gradient(180deg, ${theme.bgFrom} 0%, ${theme.bgVia} 46%, ${theme.bgTo} 100%)`,
      }}
      aria-hidden="true"
    >
      {/* Top radial aura behind the Guardian Emblem */}
      <div
        className="absolute -top-16 left-1/2 -translate-x-1/2 w-[140%] h-[390px] rounded-full blur-3xl transition-all duration-700"
        style={{
          background: `radial-gradient(circle at 50% 45%, ${theme.mistColorA} 0%, ${theme.mistColorB} 45%, transparent 75%)`,
        }}
      />

      {/* Ambient drifting mist clouds */}
      <div
        className="absolute top-36 -left-20 w-80 h-44 rounded-full blur-3xl opacity-75 animate-pulse transition-colors duration-700"
        style={{ background: theme.mistColorA }}
      />
      <div
        className="absolute top-44 -right-20 w-80 h-44 rounded-full blur-3xl opacity-70 animate-pulse transition-colors duration-700"
        style={{ background: theme.mistColorB, animationDelay: '1.2s' }}
      />
      <div
        className="absolute bottom-20 left-1/2 -translate-x-1/2 w-[120%] h-56 rounded-full blur-3xl opacity-55 transition-colors duration-700"
        style={{ background: theme.mistColorA }}
      />

      {/* Subtle horizontal mist wave beneath crest */}
      <svg
        viewBox="0 0 400 90"
        preserveAspectRatio="none"
        className="absolute top-[220px] left-0 w-full h-24 opacity-45 transition-all duration-700"
      >
        <defs>
          <linearGradient id={`mist-wave-${tier}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={theme.accentHex} stopOpacity="0" />
            <stop offset="35%" stopColor={theme.accentSoftHex} stopOpacity="0.4" />
            <stop offset="65%" stopColor={theme.accentHex} stopOpacity="0.45" />
            <stop offset="100%" stopColor={theme.accentHex} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M0 55 Q 100 15 200 45 T 400 38 L 400 90 L 0 90 Z"
          fill={`url(#mist-wave-${tier})`}
        />
      </svg>

      {/* Canvas Floating Particles */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
    </div>
  );
};
