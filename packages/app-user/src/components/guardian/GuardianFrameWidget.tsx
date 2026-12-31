import React, { useEffect, useState } from 'react';
import { PiArmchairFill as ArmchairIcon } from 'react-icons/pi';
import { getGuardianFrameSrc, type GuardianTierKey } from '../../lib/guardianConfig';
import { getMediaUrl } from '../../lib/media';
import { initial } from '../../lib/time';

interface GuardianFrameWidgetProps {
  tier?: GuardianTierKey | null;
  avatar?: string | null;
  nickname?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  onClick?: () => void;
  className?: string;
  showEmptySeatWhenNone?: boolean;
}

const FRAME_SIZES: Record<'sm' | 'md' | 'lg' | 'xl', string> = {
  sm: 'w-14 h-14',
  md: 'w-16 h-16',
  lg: 'w-28 h-28',
  xl: 'w-36 h-36',
};

const APERTURE: Record<
  GuardianTierKey,
  { left: string; top: string; width: string; height: string }
> = {
  silver: { left: '29.8%', top: '43.6%', width: '40.4%', height: '38.4%' },
  gold: { left: '30.2%', top: '38.2%', width: '39.6%', height: '36.4%' },
  diamond: { left: '29.5%', top: '38.8%', width: '41.0%', height: '38.6%' },
};

export const GuardianFrameWidget: React.FC<GuardianFrameWidgetProps> = ({
  tier,
  avatar,
  nickname,
  size = 'md',
  onClick,
  className = '',
  showEmptySeatWhenNone = true,
}) => {
  const effectiveTier: GuardianTierKey = tier || 'silver';
  const frameSrc = getGuardianFrameSrc(effectiveTier);
  const aperture = APERTURE[effectiveTier];
  const resolvedAvatar = avatar ? getMediaUrl(avatar) : '';
  const [imgErr, setImgErr] = useState(false);

  useEffect(() => {
    setImgErr(false);
  }, [resolvedAvatar]);

  const hasGuardianUser = Boolean(resolvedAvatar || nickname);

  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      aria-label={hasGuardianUser ? `${nickname || 'Guardian'} (${effectiveTier} guardian)` : 'Open Guardian seat'}
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${
        onClick ? 'cursor-pointer active:scale-95 transition-transform' : ''
      } ${FRAME_SIZES[size]} ${className}`}
    >
      {/* Inner Avatar or Empty Seat */}
      <div
        className="absolute z-0 rounded-full overflow-hidden flex items-center justify-center bg-gradient-to-b from-slate-800/90 to-slate-950/95"
        style={aperture}
      >
        {hasGuardianUser ? (
          resolvedAvatar && !imgErr ? (
            <img
              src={resolvedAvatar}
              alt={nickname || 'Guardian'}
              referrerPolicy="no-referrer"
              onError={() => setImgErr(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="w-full h-full bg-gradient-to-tr from-indigo-600 to-purple-500 text-white font-bold flex items-center justify-center text-[11px] uppercase">
              {initial(nickname || '') || 'G'}
            </span>
          )
        ) : showEmptySeatWhenNone ? (
          <div className="w-full h-full bg-gradient-to-b from-amber-500/80 to-orange-600/90 flex items-center justify-center text-amber-100/95">
            <ArmchairIcon className="w-[58%] h-[58%] drop-shadow" />
          </div>
        ) : null}
      </div>

      {/* Guardian Avatar Frame PNG Overlay */}
      <img
        src={frameSrc}
        alt={`${effectiveTier} guardian frame`}
        className="relative z-10 w-full h-full object-contain pointer-events-none drop-shadow-[0_3px_8px_rgba(0,0,0,0.45)]"
      />
    </Wrapper>
  );
};
