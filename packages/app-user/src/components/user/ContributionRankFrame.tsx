import React, { useEffect, useId, useState } from 'react';
import { getMediaUrl } from '../../lib/media';
import { initial } from '../../lib/time';

export interface ContributionRankFrameProps {
  rank: 1 | 2 | 3;
  size?: 'sm' | 'md' | 'lg';
  theme?: 'light' | 'dark';
  avatar?: string;
  nickname?: string;
  onClick?: () => void;
}

const SIZE_MAP: Record<'sm' | 'md' | 'lg', { box: number; innerPct: number; armchairPct: number }> = {
  sm: { box: 44, innerPct: 54, armchairPct: 56 },
  md: { box: 88, innerPct: 54, armchairPct: 54 },
  lg: { box: 104, innerPct: 54, armchairPct: 54 },
};

const PALETTES = {
  1: {
    lightStop: '#FFF7CC',
    midStop: '#FBBF24',
    richStop: '#F59E0B',
    deepStop: '#B45309',
    stroke: '#FEF08A',
    crestFill: '#EF4444',
    crestStroke: '#FDE047',
    badgeFill: '#B91C1C',
    badgeAccent: '#F59E0B',
    armchairFill: '#F5C451',
    armchairShade: '#D99B26',
  },
  2: {
    lightStop: '#F0F9FF',
    midStop: '#BAE6FD',
    richStop: '#38BDF8',
    deepStop: '#0369A1',
    stroke: '#E0F2FE',
    crestFill: '#38BDF8',
    crestStroke: '#F8FAFC',
    badgeFill: '#334155',
    badgeAccent: '#94A3B8',
    armchairFill: '#CBD5E1',
    armchairShade: '#94A3B8',
  },
  3: {
    lightStop: '#FFF1E6',
    midStop: '#FDBA74',
    richStop: '#C2784A',
    deepStop: '#7C4327',
    stroke: '#FED7AA',
    crestFill: '#C084FC',
    crestStroke: '#FDE68A',
    badgeFill: '#7C2D12',
    badgeAccent: '#D97706',
    armchairFill: '#F2B996',
    armchairShade: '#C8845C',
  },
} as const;

export const ContributionRankFrame: React.FC<ContributionRankFrameProps> = ({
  rank,
  size = 'md',
  theme = 'dark',
  avatar,
  nickname,
  onClick,
}) => {
  const rawId = useId();
  const uid = rawId.replace(/:/g, '_');
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatar]);

  const dims = SIZE_MAP[size];
  const palette = PALETTES[rank];
  const resolvedAvatar = getMediaUrl(avatar);
  const hasUser = Boolean(resolvedAvatar || nickname);

  const gradMain = `${uid}_grad_${rank}`;
  const gradRibbon = `${uid}_rib_${rank}`;
  const gradGem = `${uid}_gem_${rank}`;

  const innerSizeStyle: React.CSSProperties = {
    width: `${dims.innerPct}%`,
    height: `${dims.innerPct}%`,
  };

  const innerBgClass =
    theme === 'light'
      ? 'bg-white/85 border border-black/5'
      : 'bg-[#1E2034]/85 border border-white/10';

  const content = (
    <div
      className="relative inline-flex items-center justify-center shrink-0 select-none"
      style={{ width: dims.box, height: dims.box }}
    >
      {/* Inner Avatar or Empty Armchair Slot */}
      <div
        className={`relative z-0 rounded-full overflow-hidden flex items-center justify-center ${innerBgClass}`}
        style={innerSizeStyle}
      >
        {hasUser ? (
          resolvedAvatar && !imgError ? (
            <img
              src={resolvedAvatar}
              alt={nickname || `Rank ${rank}`}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-tr from-[#6C5CE7] to-[#FD79A8] text-white flex items-center justify-center font-bold uppercase text-xs">
              {initial(nickname || '') || 'U'}
            </div>
          )
        ) : (
          <svg
            viewBox="0 0 40 40"
            style={{ width: `${dims.armchairPct}%`, height: `${dims.armchairPct}%` }}
            fill="none"
            aria-hidden="true"
          >
            {/* Cushion Backrest */}
            <path
              d="M11 11C11 8.8 12.8 7 15 7H25C27.2 7 29 8.8 29 11V20H11V11Z"
              fill={palette.armchairFill}
            />
            {/* Seat Cushion */}
            <rect x="9" y="19" width="22" height="8" rx="3" fill={palette.armchairFill} />
            {/* Left & Right Armrests */}
            <rect x="6" y="15" width="5" height="12" rx="2.5" fill={palette.armchairShade} />
            <rect x="29" y="15" width="5" height="12" rx="2.5" fill={palette.armchairShade} />
            {/* Legs */}
            <rect x="10" y="27" width="3" height="5" rx="1.2" fill={palette.armchairShade} />
            <rect x="27" y="27" width="3" height="5" rx="1.2" fill={palette.armchairShade} />
          </svg>
        )}
      </div>

      {/* Ornate Wreath & Crest Frame Overlay */}
      <svg
        viewBox="0 0 120 120"
        className="absolute inset-0 w-full h-full pointer-events-none z-10"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradMain} x1="15" y1="10" x2="105" y2="110" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.lightStop} />
            <stop offset="35%" stopColor={palette.midStop} />
            <stop offset="70%" stopColor={palette.richStop} />
            <stop offset="100%" stopColor={palette.deepStop} />
          </linearGradient>
          <linearGradient id={gradRibbon} x1="40" y1="88" x2="80" y2="112" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.badgeAccent} />
            <stop offset="50%" stopColor={palette.badgeFill} />
            <stop offset="100%" stopColor={palette.deepStop} />
          </linearGradient>
          <radialGradient id={gradGem} cx="60" cy="18" r="10" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="45%" stopColor={palette.crestFill} />
            <stop offset="100%" stopColor={palette.deepStop} />
          </radialGradient>
        </defs>

        {/* Outer Glow Ring */}
        <circle
          cx="60"
          cy="60"
          r="38"
          stroke={`url(#${gradMain})`}
          strokeWidth={rank === 1 ? '4.5' : '3.8'}
        />

        {/* Inner Fine Highlight Rim */}
        <circle
          cx="60"
          cy="60"
          r="34.5"
          stroke={palette.stroke}
          strokeWidth="1"
          strokeOpacity="0.8"
        />

        {/* Left Laurel / Flame Leaves */}
        <g fill={`url(#${gradMain})`} stroke={palette.stroke} strokeWidth="0.6">
          <path d="M24 79C16 74 12 66 14 58C18 63 21 69 24 79Z" />
          <path d="M21 66C13 60 11 50 15 43C18 49 20 57 21 66Z" />
          <path d="M22 52C16 44 16 34 22 29C23 36 23 44 22 52Z" />
          <path d="M28 38C24 30 26 22 33 19C32 26 30 32 28 38Z" />
          <path d="M37 28C35 21 39 15 46 14C44 20 40 24 37 28Z" />
          {/* Outer wing tip for Rank 1 */}
          {rank === 1 && (
            <path d="M18 57C9 52 7 41 12 34C14 42 16 50 18 57Z" opacity="0.9" />
          )}
        </g>

        {/* Right Laurel / Flame Leaves */}
        <g fill={`url(#${gradMain})`} stroke={palette.stroke} strokeWidth="0.6">
          <path d="M96 79C104 74 108 66 106 58C102 63 99 69 96 79Z" />
          <path d="M99 66C107 60 109 50 105 43C102 49 100 57 99 66Z" />
          <path d="M98 52C104 44 104 34 98 29C97 36 97 44 98 52Z" />
          <path d="M92 38C96 30 94 22 87 19C88 26 90 32 92 38Z" />
          <path d="M83 28C85 21 81 15 74 14C76 20 80 24 83 28Z" />
          {rank === 1 && (
            <path d="M102 57C111 52 113 41 108 34C106 42 104 50 102 57Z" opacity="0.9" />
          )}
        </g>

        {/* Top Crown / Crest */}
        {rank === 1 ? (
          <g>
            <path
              d="M47 22L52 12L60 17L68 12L73 22L60 25L47 22Z"
              fill={`url(#${gradMain})`}
              stroke={palette.stroke}
              strokeWidth="0.8"
            />
            <path d="M60 10L64 16L60 22L56 16Z" fill={`url(#${gradGem})`} stroke={palette.crestStroke} strokeWidth="0.8" />
          </g>
        ) : (
          <g>
            <path
              d="M52 21L60 12L68 21L60 25Z"
              fill={`url(#${gradMain})`}
              stroke={palette.stroke}
              strokeWidth="0.8"
            />
            <circle cx="60" cy="18.5" r="3.2" fill={`url(#${gradGem})`} stroke={palette.crestStroke} strokeWidth="0.7" />
          </g>
        )}

        {/* Bottom Ribbon & Rank Number Crest */}
        <path
          d="M36 89L45 96L60 93L75 96L84 89L78 103L60 99L42 103Z"
          fill={`url(#${gradMain})`}
          stroke={palette.stroke}
          strokeWidth="0.7"
        />
        <circle
          cx="60"
          cy="97"
          r="9"
          fill={`url(#${gradRibbon})`}
          stroke={palette.stroke}
          strokeWidth="1.2"
        />
        <text
          x="60"
          y="100.8"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="10.5"
          fontWeight="800"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          {rank}
        </text>
      </svg>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center justify-center active:scale-95 transition-transform"
        aria-label={nickname ? `${nickname} rank ${rank}` : `Rank ${rank}`}
      >
        {content}
      </button>
    );
  }

  return content;
};
