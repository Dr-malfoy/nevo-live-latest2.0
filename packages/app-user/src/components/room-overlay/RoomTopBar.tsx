import { PiCrownFill as CrownIcon, PiHeartFill as HeartIcon, PiLeafFill as LeafIcon, PiMinusBold as MinIcon, PiPlusBold as PlusIcon, PiXBold as CloseIcon } from 'react-icons/pi';
import { getMediaUrl } from '../../lib/media';
import type { RoomLevelState, TopGifterItem } from '../../api/roomOverlay.api';

interface RoomTopBarProps {
  roomId: string;
  host: {
    _id: string;
    uid?: string | number;
    nickname: string;
    avatar?: string;
  };
  isHost: boolean;
  isFollowing: boolean;
  topGifters: TopGifterItem[];
  roomLevel: RoomLevelState;
  viewers: any[];
  viewerCount: number;
  onToggleFollow?: () => void;
  onUserClick?: (user: { _id: string; nickname: string; avatar?: string }) => void;
  onOpenViewers?: () => void;
  onMinimize?: () => void;
  onClose: () => void;
}

export const RoomTopBar = ({
  roomId,
  host,
  isHost,
  isFollowing,
  topGifters,
  roomLevel,
  viewers,
  viewerCount,
  onToggleFollow,
  onUserClick,
  onOpenViewers,
  onMinimize,
  onClose,
}: RoomTopBarProps) => {
  const topGifter = topGifters[0];
  const displayId = host.uid || roomId.slice(-8);

  return (
    <div className="w-full px-2.5 pt-4 flex items-start justify-between gap-2 pointer-events-none select-none">
      {/* Top-Left: Host Profile Pill + Top Gifter Crown Seat + Live Level Pill */}
      <div className="flex flex-col items-start gap-1.5 min-w-0 pointer-events-auto">
        <div className="flex items-center gap-1.5">
          {/* Host Profile Pill */}
          <div className="flex items-center gap-1.5 bg-zinc-500/50 backdrop-blur-md rounded-[50px] pl-1 pr-1.5 py-0.5 max-w-[215px]">
            <button
              type="button"
              onClick={() => onUserClick?.(host)}
              className="w-8 h-8 rounded-full overflow-hidden bg-white/10 shrink-0"
            >
              {host.avatar ? (
                <img
                  src={getMediaUrl(host.avatar)}
                  alt={host.nickname}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs font-bold text-white">
                  {(host.nickname || 'H').charAt(0).toUpperCase()}
                </div>
              )}
            </button>
            <button
              type="button"
              onClick={() => onUserClick?.(host)}
              className="min-w-0 text-left"
            >
              <div className="text-[13px] font-extrabold leading-tight text-white truncate max-w-[100px]">
                {host.nickname}
              </div>
              <div className="text-[9px] text-white/65 tabular-nums">
                ♡ {topGifters.reduce((s, g) => s + (g.totalDiamonds || 0), 0).toLocaleString()}
              </div>
            </button>
            {!isHost && !isFollowing && onToggleFollow && (
              <button
                type="button"
                onClick={onToggleFollow}
                aria-label="Follow host"
                className="h-6 px-2 rounded-full bg-gradient-to-r from-pink-500 to-rose-500 flex items-center justify-center text-white shadow-sm shrink-0 active:scale-90 transition-transform"
              >
                <HeartIcon className="w-3 h-3" />
                <PlusIcon className="w-2.5 h-2.5 -ml-0.5" />
              </button>
            )}
          </div>

          {/* Top Gifter / Contribution Crown Seat (Pic 2 & Pic 8) */}
          <button
            type="button"
            onClick={() =>
              topGifter
                ? onUserClick?.({
                    _id: topGifter.userId,
                    nickname: topGifter.nickname,
                    avatar: topGifter.avatar,
                  })
                : onOpenViewers?.()
            }
            className="relative w-8 h-8 rounded-full bg-gradient-to-b from-amber-400/35 to-yellow-600/35 border border-amber-300/70 flex items-center justify-center shrink-0 shadow-sm"
            title={topGifter ? `Top Gifter: ${topGifter.nickname}` : 'Top Gifter'}
          >
            {topGifter?.avatar ? (
              <img
                src={getMediaUrl(topGifter.avatar)}
                alt={topGifter.nickname}
                className="w-full h-full rounded-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <CrownIcon className="w-4 h-4 text-amber-300" />
            )}
            <span className="absolute -top-1.5 -right-1 w-3.5 h-3.5 rounded-full bg-amber-400 text-black flex items-center justify-center shadow">
              <CrownIcon className="w-2.5 h-2.5" />
            </span>
          </button>
        </div>

        {/* Live Level Pill (Pic 5: Leaf + Level + Progress Bar + 35.28%) */}
        <div className="inline-flex items-center gap-1.5 bg-black/45 backdrop-blur-md rounded-full pr-2.5 pl-0.5 py-0.5">
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-gradient-to-r from-lime-500 to-emerald-500 text-white text-[10px] font-black shadow-xs">
            <LeafIcon className="w-2.5 h-2.5" />
            {roomLevel.level}
          </span>
          <div className="relative w-16 h-2 rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-lime-400 to-emerald-400 transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(2, roomLevel.progressPercent))}%` }}
            />
          </div>
          <span className="text-[10px] font-bold text-white/95 tabular-nums">
            {roomLevel.progressPercent.toFixed(2)}%
          </span>
        </div>
      </div>

      {/* Top-Right: Horizontal Viewer Avatars + Total Count + Minimize + Close + ID */}
      <div className="flex flex-col items-end gap-1 shrink-0 pointer-events-auto">
        <div className="flex items-center gap-1.5">
          {/* Scrollable Viewer Avatars Row (3 visible + fade + horizontal scroll) */}
          {viewers.length > 0 && (
            <div
              data-room-scrollable="true"
              style={{
                WebkitMaskImage:
                  viewers.length > 3
                    ? 'linear-gradient(to right, black 75%, transparent 100%)'
                    : undefined,
                maskImage:
                  viewers.length > 3
                    ? 'linear-gradient(to right, black 75%, transparent 100%)'
                    : undefined,
              }}
              className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-[92px]"
            >
              {viewers.slice(0, 12).map((v: any, idx: number) => {
                const uid = String(v._id || v.userId || idx);
                return (
                  <button
                    key={uid}
                    type="button"
                    onClick={() =>
                      v._id && onUserClick?.({ _id: String(v._id), nickname: v.nickname || 'Viewer', avatar: v.avatar })
                    }
                    className="w-7 h-7 rounded-full overflow-hidden bg-white/15 shrink-0 flex items-center justify-center text-[10px] font-bold text-white"
                  >
                  {v.avatar ? (
                    <img
                      src={getMediaUrl(v.avatar)}
                      alt={v.nickname || 'Viewer'}
                      loading="lazy"
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    (v.nickname || 'V').charAt(0).toUpperCase()
                  )}
                </button>
              );
            })}
            </div>
          )}

          {/* Total Viewer Count (hidden when 0) */}
          {viewerCount > 0 && (
            <button
              type="button"
              onClick={onOpenViewers}
              className="h-7 px-2 rounded-full bg-black/45 backdrop-blur-md text-[11px] font-bold text-white tabular-nums shrink-0"
            >
              {viewerCount}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close room"
            className="w-7 h-7 rounded-full bg-black/45 hover:bg-black/65 flex items-center justify-center text-white/85 shrink-0"
          >
            <CloseIcon className="w-3.5 h-3.5" />
          </button>
        </div>

        <span className="text-[10px] font-mono text-white/70 pr-1 drop-shadow-sm">
          ID:{displayId}
        </span>
      </div>
    </div>
  );
};
