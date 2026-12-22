import React from 'react';
import { PiGiftFill as GiftIcon } from 'react-icons/pi';
import { getMediaUrl } from '../../../lib/media';
import type { PKTopGifterItem } from './PKTopBar';

interface PKSupportersProps {
  ownSupporters: PKTopGifterItem[];
  opponentSupporters: PKTopGifterItem[];
  onUserClick?: (user: { _id: string; nickname: string; avatar?: string }) => void;
}

export const PKSupporters = React.memo(({
  ownSupporters,
  opponentSupporters,
  onUserClick,
}: PKSupportersProps) => {
  const leftList = ownSupporters.slice(0, 3);
  const rightList = opponentSupporters.slice(0, 3);

  return (
    <div className="relative z-10 flex h-12 shrink-0 items-center justify-between px-3 py-1.5">
      {/* Left: Own team top 3 gifters (pink) */}
      <div className="flex items-center gap-2">
        {[0, 1, 2].map((idx) => {
          const s = leftList[idx];
          return (
            <button
              key={`own-sup-${s?.userId || idx}`}
              type="button"
              onClick={() =>
                s?.userId && onUserClick?.({ _id: s.userId, nickname: s.nickname, avatar: s.avatar })
              }
              aria-label={s ? `${s.nickname} rank ${idx + 1}` : `Empty pink seat ${idx + 1}`}
              className="relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border-2 border-[#FF2D8A] bg-gradient-to-br from-[#FF2D8A]/35 to-[#FF5FA2]/25 shadow-[0_0_10px_rgba(255,45,138,0.35)]"
            >
              {s?.avatar ? (
                <img src={getMediaUrl(s.avatar)} alt={s.nickname} className="h-full w-full object-cover" />
              ) : s ? (
                <span className="text-xs font-bold text-white">{s.nickname.charAt(0).toUpperCase()}</span>
              ) : (
                <GiftIcon className="h-4 w-4 text-pink-300/70" />
              )}
            </button>
          );
        })}
      </div>

      {/* Right: Opponent team top 3 gifters (blue) */}
      <div className="flex items-center gap-2">
        {[0, 1, 2].map((idx) => {
          const s = rightList[idx];
          return (
            <button
              key={`opp-sup-${s?.userId || idx}`}
              type="button"
              onClick={() =>
                s?.userId && onUserClick?.({ _id: s.userId, nickname: s.nickname, avatar: s.avatar })
              }
              aria-label={s ? `${s.nickname} rank ${idx + 1}` : `Empty blue seat ${idx + 1}`}
              className="relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border-2 border-[#2BC4FF] bg-gradient-to-br from-[#2979FF]/35 to-[#2BC4FF]/25 shadow-[0_0_10px_rgba(43,196,255,0.35)]"
            >
              {s?.avatar ? (
                <img src={getMediaUrl(s.avatar)} alt={s.nickname} className="h-full w-full object-cover" />
              ) : s ? (
                <span className="text-xs font-bold text-white">{s.nickname.charAt(0).toUpperCase()}</span>
              ) : (
                <GiftIcon className="h-4 w-4 text-sky-300/70" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
});
PKSupporters.displayName = 'PKSupporters';
