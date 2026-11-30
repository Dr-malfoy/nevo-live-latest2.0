import React from 'react';
import { PiCheckBold as CheckIcon, PiXBold as CloseIcon, PiChairFill as SeatIcon } from 'react-icons/pi';
import { Avatar } from '../user';

export interface SeatInvitePayload {
  roomId: string;
  seatIndex: number;
  hostUserId: string;
  hostNickname: string;
  hostAvatar?: string;
}

interface SeatInviteBannerProps {
  invite: SeatInvitePayload | null;
  onAccept: (invite: SeatInvitePayload) => void;
  onDecline: (invite: SeatInvitePayload) => void;
}

export const SeatInviteBanner: React.FC<SeatInviteBannerProps> = ({
  invite,
  onAccept,
  onDecline,
}) => {
  if (!invite) return null;

  return (
    <div className="fixed top-16 inset-x-3 z-50 max-w-md mx-auto animate-fade-in">
      <div className="bg-[#231447] border border-purple-400/40 rounded-2xl p-3.5 shadow-2xl flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Avatar src={invite.hostAvatar} name={invite.hostNickname} size="sm" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate flex items-center gap-1">
              <SeatIcon className="w-3.5 h-3.5 text-purple-400 shrink-0" />
              <span>Seat {invite.seatIndex} Invitation</span>
            </p>
            <p className="text-[11px] text-white/70 truncate">
              {invite.hostNickname} invited you to sit on Seat {invite.seatIndex}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onDecline(invite)}
            aria-label="Decline seat invite"
            className="w-8 h-8 rounded-full bg-white/10 text-white/80 flex items-center justify-center hover:bg-rose-500/30 active:scale-95 transition"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onAccept(invite)}
            aria-label="Accept seat invite"
            className="px-3 h-8 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-xs font-bold flex items-center gap-1 shadow active:scale-95 transition"
          >
            <CheckIcon className="w-3.5 h-3.5" />
            <span>Accept</span>
          </button>
        </div>
      </div>
    </div>
  );
};
