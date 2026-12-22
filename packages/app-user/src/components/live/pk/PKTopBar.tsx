import React from 'react';
import {
  PiCrownFill as Crown,
  PiFlameFill as Flame,
  PiGiftFill as GiftIcon,
  PiHeartFill as Heart,
  PiLeafFill as LeafIcon,
  PiPlusBold as PlusIcon,
  PiTreasureChestFill as ChestIcon,
  PiXBold as X,
} from 'react-icons/pi';
import { getMediaUrl } from '../../../lib/media';
import type { PKHostData } from '../PKBattleView';
import { WishWidget } from '../../room-overlay/WishWidget';
import type { RoomWishState } from '../../../api/roomOverlay.api';

export interface PKViewerItem {
  userId: string;
  nickname: string;
  avatar?: string;
}

export interface PKTopGifterItem {
  userId?: string;
  nickname: string;
  avatar?: string;
  amount?: number;
}

export interface PKWishData {
  name?: string;
  icon?: string;
  targetCount?: number;
  receivedCount?: number;
}

interface PKTopBarProps {
  ownHost: PKHostData;
  likeCount: number;
  isFollowing?: boolean;
  onFollow?: () => void;
  topGifter?: PKTopGifterItem | null;
  viewers: PKViewerItem[];
  mergedViewerCount: number;
  roomIdDisplay: string;
  isHost?: boolean;
  roomLevel?: { level: number; progressPercent: number };
  wish?: RoomWishState | null;
  onOpenWish?: () => void;
  onViewerSendWish?: (giftId: string) => void;
  rewardSecondsLeft?: number;
  rewardClaimed?: boolean;
  rewardClaiming?: boolean;
  onClaimReward?: () => void;
  onOpenViewers?: () => void;
  onOpenVipBanner?: () => void;
  onClose: () => void;
  onUserClick?: (user: { _id: string; nickname: string; avatar?: string }) => void;
}

const formatCompact = (n: number) => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
};

const formatTimer = (secs: number) => {
  const safe = Math.max(0, Math.floor(secs));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

export const PKTopBar = React.memo(({
  ownHost,
  likeCount,
  isFollowing,
  onFollow,
  topGifter,
  viewers,
  mergedViewerCount,
  roomIdDisplay,
  isHost = false,
  roomLevel,
  wish,
  onOpenWish,
  onViewerSendWish,
  rewardSecondsLeft = 237,
  rewardClaimed = false,
  rewardClaiming = false,
  onClaimReward,
  onOpenViewers,
  onOpenVipBanner,
  onClose,
  onUserClick,
}: PKTopBarProps) => {
  const rewardReady = !rewardClaimed && rewardSecondsLeft <= 0;
  const displayLiveLevel = roomLevel?.level ?? ownHost.level ?? 1;
  const levelProgressPct = Math.min(100, Math.max(0, Number(roomLevel?.progressPercent ?? 0)));

  return (
    <div className="relative z-30 flex flex-col gap-1.5 px-2.5 pt-2 pb-1">
      {/* Row 1: Host profile pill + Follow + Crown seat | Viewers + Close */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="flex h-11 min-w-0 items-center gap-2 rounded-full border border-white/10 bg-black/40 pl-1 pr-2 backdrop-blur-md">
            <button
              type="button"
              onClick={() => onUserClick?.({ _id: ownHost.userId, nickname: ownHost.nickname, avatar: ownHost.avatar })}
              className="flex min-w-0 items-center gap-2"
            >
              <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full border border-white/40 bg-white/10">
                {ownHost.avatar ? (
                  <img src={getMediaUrl(ownHost.avatar)} alt={ownHost.nickname} className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-xs font-bold text-white">
                    {ownHost.nickname.charAt(0).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="min-w-0 text-left">
                <div className="max-w-[74px] truncate text-[13px] font-bold leading-tight text-white">
                  {ownHost.nickname}
                </div>
                <div className="flex items-center gap-1 text-[10px] text-white/70 tabular-nums">
                  <Heart className="h-2.5 w-2.5 text-white/60" />
                  <span>{formatCompact(likeCount)}</span>
                </div>
              </div>
            </button>

            {!isFollowing && (
              <button
                type="button"
                onClick={onFollow}
                aria-label={`Follow ${ownHost.nickname}`}
                className="flex h-[28px] w-[34px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#FF2D8A] to-[#FF5FA2] text-white shadow-md active:scale-95 transition"
              >
                <PlusIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              topGifter?.userId &&
              onUserClick?.({ _id: topGifter.userId, nickname: topGifter.nickname, avatar: topGifter.avatar })
            }
            aria-label="Top gifter seat"
            className="relative flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#FFC83D] to-[#FF9F1C] p-[2px] shadow-md"
          >
            {topGifter?.avatar ? (
              <img
                src={getMediaUrl(topGifter.avatar)}
                alt={topGifter.nickname}
                className="h-full w-full rounded-full object-cover"
              />
            ) : (
              <Crown className="h-5 w-5 text-white drop-shadow" />
            )}
          </button>
        </div>

        {/* Right: Viewers cluster + Close */}
        <div className="flex shrink-0 flex-col items-end">
          <div className="flex items-center gap-1.5">
            <div className="flex max-w-[96px] items-center -space-x-2 overflow-x-auto no-scrollbar">
              {viewers.slice(0, 6).map((v, idx) => (
                <button
                  key={v.userId}
                  type="button"
                  onClick={() => onUserClick?.({ _id: v.userId, nickname: v.nickname, avatar: v.avatar })}
                  className="relative h-[30px] w-[30px] shrink-0 overflow-hidden rounded-full border border-white/60 bg-white/15 text-[10px] font-bold text-white"
                >
                  {v.avatar ? (
                    <img src={getMediaUrl(v.avatar)} alt={v.nickname} className="h-full w-full object-cover" />
                  ) : (
                    v.nickname.charAt(0).toUpperCase()
                  )}
                  {idx === 0 && (
                    <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 rounded-full bg-[#3b82f6] px-1 text-[7px] font-black leading-tight text-white">
                      {formatCompact(mergedViewerCount)}
                    </span>
                  )}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onOpenViewers}
              aria-label="Viewers list"
              className="flex h-[30px] min-w-[30px] items-center justify-center rounded-full border border-white/10 bg-black/40 px-2 text-[11px] font-bold text-white tabular-nums backdrop-blur-md"
            >
              {formatCompact(mergedViewerCount)}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close PK"
              className="flex h-7 w-7 items-center justify-center text-white/95 active:scale-95 transition"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <span className="mt-0.5 text-[10px] font-medium tracking-tight text-white/75 tabular-nums">
            ID:{roomIdDisplay}
          </span>
        </div>
      </div>

      {/* Row 2: Pop 100+ & Live Level Pill (just like Live Room) */}
      <div className="flex items-center gap-1.5">
        <div className="flex h-[26px] items-center gap-1 rounded-full border border-white/10 bg-black/40 px-2.5 text-[11px] font-bold backdrop-blur-md">
          <Flame className="h-3.5 w-3.5 text-[#FFC83D]" />
          <span className="text-[#FFC83D]">Pop</span>
          <span className="text-white">100+</span>
        </div>

        <div className="relative flex h-[26px] items-center gap-1.5 overflow-hidden rounded-full border border-white/10 bg-black/40 pl-0.5 pr-2.5 backdrop-blur-md">
          <span
            className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#A6E55F]/20 to-[#5BBF3A]/15"
            style={{ width: `${levelProgressPct}%` }}
          />
          <span className="relative flex h-[20px] min-w-[28px] items-center justify-center gap-0.5 rounded-md bg-gradient-to-br from-[#A6E55F] to-[#5BBF3A] px-1.5 text-[11px] font-extrabold text-[#16420A]">
            <LeafIcon className="h-3 w-3" />
            <span>{displayLiveLevel}</span>
          </span>
          <span className="relative text-[11px] font-semibold text-white/90 tabular-nums">
            {levelProgressPct.toFixed(2)}%
          </span>
        </div>
      </div>

      {/* Row 3: Make a Wish (same WishWidget as Live) + Reward Box */}
      <div className="flex items-center gap-1.5">
        <WishWidget
          wish={wish ?? null}
          isHost={isHost}
          onHostOpenWishModal={() => onOpenWish?.()}
          onViewerSendWish={(giftId) => onViewerSendWish?.(giftId)}
        />

        <button
          type="button"
          onClick={rewardReady && !rewardClaiming ? onClaimReward : undefined}
          disabled={!rewardReady || rewardClaiming}
          aria-label={rewardReady ? 'Claim watch reward' : `Watch reward in ${formatTimer(rewardSecondsLeft)}`}
          className={`relative flex h-[34px] w-[42px] flex-col items-center justify-center rounded-xl border backdrop-blur-md transition ${
            rewardReady
              ? 'animate-bounce border-amber-300 bg-amber-500/30 shadow-[0_0_14px_rgba(251,191,36,0.65)] active:scale-95'
              : 'border-white/10 bg-black/40'
          }`}
        >
          <ChestIcon className={`h-4 w-4 ${rewardClaimed ? 'text-white/40' : 'text-amber-300'}`} />
          <span className="text-[8px] font-extrabold leading-none text-white tabular-nums">
            {rewardClaimed ? 'Done' : rewardReady ? 'Claim' : formatTimer(rewardSecondsLeft)}
          </span>
        </button>
      </div>
    </div>
  );
});
PKTopBar.displayName = 'PKTopBar';
