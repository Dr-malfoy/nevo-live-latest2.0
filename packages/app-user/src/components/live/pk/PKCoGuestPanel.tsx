import React, { useState } from 'react';
import { PiGiftFill as GiftIcon, PiHeartFill as Heart, PiMicrophoneSlashFill as MicOff, PiUserMinusBold as RemoveIcon } from 'react-icons/pi';
import { getMediaUrl } from '../../../lib/media';

export interface PKCoGuestItem {
  userId: string;
  nickname: string;
  avatar?: string;
  muted?: boolean;
  giftCount?: number;
}

interface PKCoGuestPanelProps {
  guests: PKCoGuestItem[];
  isHost: boolean;
  onMuteGuest?: (userId: string, muted: boolean) => void;
  onRemoveGuest?: (userId: string) => void;
  onUserClick?: (user: { _id: string; nickname: string; avatar?: string }) => void;
}

export const PKCoGuestPanel = React.memo(({
  guests,
  isHost,
  onMuteGuest,
  onRemoveGuest,
  onUserClick,
}: PKCoGuestPanelProps) => {
  const [expanded, setExpanded] = useState(false);

  if (!guests || guests.length === 0) return null;

  const visibleGuests = expanded ? guests.slice(0, 5) : [guests[0]];

  return (
    <div className="flex flex-col items-end gap-1.5">
      {visibleGuests.map((guest, idx) => (
        <div
          key={guest.userId}
          className="relative flex w-[84px] flex-col items-center overflow-hidden rounded-xl border border-white/15 bg-black/55 p-1.5 backdrop-blur-md shadow-lg"
        >
          {/* Top-right gift count */}
          <div className="flex w-full items-center justify-end gap-0.5 text-[10px] font-bold text-white tabular-nums">
            <GiftIcon className="h-3 w-3 text-pink-400" />
            <span>{guest.giftCount ?? 0}</span>
          </div>

          {/* Avatar */}
          <button
            type="button"
            onClick={() =>
              guests.length > 1 && idx === 0
                ? setExpanded((v) => !v)
                : onUserClick?.({ _id: guest.userId, nickname: guest.nickname, avatar: guest.avatar })
            }
            className="my-1 h-10 w-10 overflow-hidden rounded-full border border-white/40 bg-white/10"
          >
            {guest.avatar ? (
              <img src={getMediaUrl(guest.avatar)} alt={guest.nickname} className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-xs font-bold text-white">
                {guest.nickname.charAt(0).toUpperCase()}
              </span>
            )}
          </button>

          {/* Name + muted icon */}
          <div className="flex w-full items-center justify-center gap-0.5">
            {guest.muted && <MicOff className="h-2.5 w-2.5 shrink-0 text-white/75" />}
            <span className="truncate text-[9px] font-bold text-white">{guest.nickname}</span>
          </div>

          {/* Host controls (mute / remove) */}
          {isHost && (
            <div className="mt-1 flex w-full items-center justify-center gap-1.5">
              {onMuteGuest && (
                <button
                  type="button"
                  onClick={() => onMuteGuest(guest.userId, !guest.muted)}
                  aria-label={guest.muted ? `Unmute ${guest.nickname}` : `Mute ${guest.nickname}`}
                  className="flex h-5 w-5 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
                >
                  <MicOff className="h-2.5 w-2.5" />
                </button>
              )}
              {onRemoveGuest && (
                <button
                  type="button"
                  onClick={() => onRemoveGuest(guest.userId)}
                  aria-label={`Remove ${guest.nickname}`}
                  className="flex h-5 w-5 items-center justify-center rounded-full bg-red-500/40 text-white hover:bg-red-500/70"
                >
                  <RemoveIcon className="h-2.5 w-2.5" />
                </button>
              )}
            </div>
          )}
        </div>
      ))}

      {/* Expand/collapse indicator or heart pill */}
      <button
        type="button"
        onClick={() => guests.length > 1 && setExpanded((v) => !v)}
        className="flex h-6 w-[56px] items-center justify-center gap-1 rounded-full border border-white/15 bg-black/45 text-[9px] font-bold text-white backdrop-blur-md"
      >
        <Heart className="h-3 w-3 text-white" />
        {guests.length > 1 && <span>{expanded ? '▲' : `+${guests.length - 1}`}</span>}
      </button>
    </div>
  );
});
PKCoGuestPanel.displayName = 'PKCoGuestPanel';
