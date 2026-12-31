import React from 'react';
import {
  GUARDIAN_THEMES,
  getGuardianSvgaSrc,
  type GuardianTierKey,
} from '../../lib/guardianConfig';
import { SvgaPlayer } from '../user/SvgaPlayer';

interface GuardianEmblemProps {
  tier: GuardianTierKey;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZES = {
  sm: 'w-36 h-28',
  md: 'w-56 h-40',
  lg: 'w-[280px] h-[205px]',
};

export const GuardianEmblem: React.FC<GuardianEmblemProps> = ({
  tier,
  size = 'lg',
  className = '',
}) => {
  const theme = GUARDIAN_THEMES[tier];
  const svgaSrc = getGuardianSvgaSrc(tier);

  return (
    <div className={`relative flex items-center justify-center select-none ${SIZES[size]} ${className}`}>
      {/* Pulsing radial halo behind SVGA emblem */}
      <div
        className="absolute inset-4 rounded-full blur-2xl animate-pulse pointer-events-none"
        style={{
          background: `radial-gradient(circle, ${theme.glowRgba} 0%, transparent 72%)`,
        }}
      />

      {/* Transparent SVGA Guardian Emblem */}
      <SvgaPlayer
        key={svgaSrc}
        src={svgaSrc}
        contentMode="AspectFit"
        loops={0}
        className="relative z-10 w-full h-full drop-shadow-[0_10px_24px_rgba(0,0,0,0.45)]"
      />
    </div>
  );
};
