import { motion } from 'framer-motion';
import { PiPlusBold as Plus, PiCheckBold as Check } from 'react-icons/pi';
import { Avatar } from '../user';
import { calculateLiveLevel } from '../../lib/userLevels';
import type { UserPublic } from '../../types';

interface HostCardProps {
  host: UserPublic;
  isFollowing: boolean;
  followBusy?: boolean;
  onFollowToggle: () => void;
  onClick?: () => void;
}

export const HostCard = ({
  host,
  isFollowing,
  followBusy,
  onFollowToggle,
  onClick,
}: HostCardProps) => {
  const liveExp = (host as any)?.liveExp || 0;
  const liveInfo = calculateLiveLevel(liveExp);
  const currentLiveLevel = (host as any)?.liveLevel || liveInfo.level || 1;
  const progressPercent = liveInfo.progress || 0;

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (onClick && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick();
        }
      }}
      className="inline-flex items-center gap-2 bg-black/40 backdrop-blur-md border border-white/15 rounded-full pl-1 pr-2 py-1 cursor-pointer select-none max-w-[220px] shadow-lg transition-transform active:scale-[0.98]"
    >
      {/* Avatar with subtle ring */}
      <div className="relative shrink-0">
        <Avatar
          src={host.avatar}
          nickname={host.nickname}
          size="sm"
          className="w-8 h-8 rounded-full border border-white/40 ring-1 ring-white/10"
        />
      </div>

      {/* Host info: Nickname + Live Level & Progress % */}
      <div className="flex flex-col min-w-0 justify-center flex-1">
        <span className="font-bold text-xs text-white leading-tight truncate max-w-[85px] sm:max-w-[110px]">
          {host.nickname}
        </span>
        <div className="flex items-center gap-1 mt-0.5">
          <span className="text-[9px] font-extrabold text-amber-300 bg-amber-500/20 px-1 rounded-sm leading-none shrink-0 border border-amber-400/30">
            Lv.{currentLiveLevel}
          </span>
          <div className="w-10 h-1.5 bg-white/20 rounded-full overflow-hidden shrink-0 relative">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${progressPercent}%` }}
              transition={{ duration: 0.4 }}
              className="h-full bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 rounded-full"
            />
          </div>
          <span className="text-[9px] font-semibold text-white/90 tabular-nums shrink-0">
            {progressPercent.toFixed(0)}%
          </span>
        </div>
      </div>

      {/* Follow Button */}
      <motion.button
        onClick={(e) => {
          e.stopPropagation();
          onFollowToggle();
        }}
        whileTap={{ scale: 0.86 }}
        disabled={followBusy}
        aria-pressed={isFollowing}
        aria-label={isFollowing ? `Unfollow ${host.nickname}` : `Follow ${host.nickname}`}
        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-all disabled:opacity-50 ${
          isFollowing
            ? 'bg-white/20 text-white/80'
            : 'bg-gradient-to-r from-[#5b5cff] to-[#7f5cff] text-white shadow-[0_0_8px_rgba(91,92,255,0.6)]'
        }`}
      >
        {followBusy ? (
          <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
        ) : isFollowing ? (
          <Check className="w-3 h-3 text-white" />
        ) : (
          <Plus className="w-3 h-3 text-white" />
        )}
      </motion.button>
    </div>
  );
};
