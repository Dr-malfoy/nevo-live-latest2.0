import React, { useState } from 'react';
import {
  PiXBold as X,
  PiCopyFill,
  PiCheckBold,
  PiUsersFill,
  PiMicrophoneFill,
  PiMicrophoneSlashFill,
  PiSlidersFill,
  PiHeadphonesFill,
  PiSpeakerSimpleSlashFill,
} from 'react-icons/pi';
import type { PartyRoomDetail } from '../../api/party.api';
import { compactNumber, initial } from '../../lib/time';

export interface HostToolsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  isHost: boolean;
  isSeated?: boolean;
  isMySeatMuted?: boolean;
  onAction: (key: string, label: string) => void;
  room?: PartyRoomDetail | null;
  micOn?: boolean;
  areSeatsLocked?: boolean;
  areSeatsMuted?: boolean;
  noiseReduction?: boolean;
  roomAudioMuted?: boolean;
}

/* Crisp multi-tone custom SVG icons */
const LockSvg = ({ locked }: { locked: boolean }) => (
  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
    <path
      d={locked ? 'M7 10V7a5 5 0 0 1 10 0v3' : 'M7 10V7a5 5 0 0 1 9.5-2'}
      stroke="#FBBF24"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <rect x="5" y="10" width="14" height="10" rx="2.5" fill="url(#amberLock)" />
    <circle cx="12" cy="15" r="1.5" fill="#451A03" />
    <defs>
      <linearGradient id="amberLock" x1="5" y1="10" x2="19" y2="20" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FDE68A" />
        <stop offset="1" stopColor="#F59E0B" />
      </linearGradient>
    </defs>
  </svg>
);

const MicSvg = ({ muted }: { muted: boolean }) => (
  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
    <rect x="9" y="3" width="6" height="11" rx="3" fill={muted ? '#FDA4AF' : '#FB7185'} />
    <path
      d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"
      stroke="#FECDD3"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    {muted && <path d="M4 4l16 16" stroke="#FFE4E6" strokeWidth="2.1" strokeLinecap="round" />}
  </svg>
);

const ShareNodesSvg = ({ className = 'w-4 h-4' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none">
    <path d="M8.6 10.7l6.8-3.4M8.6 13.3l6.8 3.4" stroke="#BAE6FD" strokeWidth="1.9" strokeLinecap="round" />
    <circle cx="17.5" cy="6" r="2.6" fill="#38BDF8" />
    <circle cx="6.5" cy="12" r="2.6" fill="#7DD3FC" />
    <circle cx="17.5" cy="18" r="2.6" fill="#0EA5E9" />
  </svg>
);

const InvitePlaneSvg = ({ className = 'w-4 h-4' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none">
    <path
      d="M21 3L10 14M21 3l-6.5 18-4.5-7-7-4.5L21 3z"
      fill="url(#violetPlane)"
      stroke="#EDE9FE"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <defs>
      <linearGradient id="violetPlane" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#E879F9" />
        <stop offset="1" stopColor="#8B5CF6" />
      </linearGradient>
    </defs>
  </svg>
);

const PowerSvg = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
    <path
      d="M12 3v8M7.05 6.05a8 8 0 1 0 9.9 0"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
  </svg>
);

const BeautyWandSvg = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <path d="M4 20L15 9" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M13 7l4 4" stroke="#FDE68A" strokeWidth="2.2" strokeLinecap="round" />
    <path
      d="M18 3l.8 2.2L21 6l-2.2.8L18 9l-.8-2.2L15 6l2.2-.8L18 3zM7 4l.6 1.4L9 6l-1.4.6L7 8l-.6-1.4L5 6l1.4-.6L7 4z"
      fill="#FEF08A"
    />
  </svg>
);

const CameraRotateSvg = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <path
      d="M4 8.5A2.5 2.5 0 0 1 6.5 6h2l1.2-1.6A1.5 1.5 0 0 1 10.9 4h2.2a1.5 1.5 0 0 1 1.2.6L15.5 6h2A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-8z"
      fill="rgba(255,255,255,0.22)"
      stroke="#FFFFFF"
      strokeWidth="1.7"
    />
    <path
      d="M9.2 11.2a3.3 3.3 0 0 1 5.3-.9l.5.5M14.8 13.8a3.3 3.3 0 0 1-5.3.9l-.5-.5"
      stroke="#E0F2FE"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

const CrossedSwordsSvg = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <path d="M5 19l5-5m-3 3l2 2M19 5l-9 9" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
    <path d="M19 19l-5-5m3 3l-2 2M5 5l9 9" stroke="#FEF08A" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

const GiftBoxSvg = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <rect x="4" y="9" width="16" height="3.5" rx="1" fill="#FFFFFF" />
    <rect x="5.5" y="12.5" width="13" height="7.5" rx="1.5" fill="rgba(255,255,255,0.85)" />
    <path d="M12 9v11" stroke="#F43F5E" strokeWidth="2" />
    <path
      d="M12 9c-1.8 0-3.5-1.1-3.5-2.6 0-1.1 1-1.9 2-1.9 1.1 0 1.5 1.3 1.5 4.5zm0 0c1.8 0 3.5-1.1 3.5-2.6 0-1.1-1-1.9-2-1.9-1.1 0-1.5 1.3-1.5 4.5z"
      stroke="#FFE4E6"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
  </svg>
);

const StarWishSvg = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <path
      d="M12 3.5l2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8L12 3.5z"
      fill="#FFFFFF"
      stroke="#FEF08A"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
  </svg>
);

const GamepadSvg = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <rect x="3.5" y="7.5" width="17" height="9.5" rx="4.5" fill="rgba(255,255,255,0.9)" />
    <path d="M8.5 10.5v3.5M6.75 12.25h3.5" stroke="#6D28D9" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="15.2" cy="11.3" r="1" fill="#7C3AED" />
    <circle cx="17.2" cy="13.2" r="1" fill="#EC4899" />
  </svg>
);

const TrophySvg = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <path
      d="M7 5h10v4a5 5 0 0 1-10 0V5z"
      fill="#FFFFFF"
    />
    <path d="M7 6.5H4.5a2 2 0 0 0 2 3M17 6.5h2.5a2 2 0 0 1-2 3M12 14v4M8.5 19.5h7" stroke="#FEF08A" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

const StoreSvg = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <path d="M4 9l1.5-4h13L20 9" fill="#FFFFFF" />
    <path d="M4 9a2.5 2.5 0 0 0 4 2 2.5 2.5 0 0 0 4 0 2.5 2.5 0 0 0 4 0 2.5 2.5 0 0 0 4-2" stroke="#CCFBF1" strokeWidth="1.6" />
    <rect x="5.5" y="12.5" width="13" height="7" rx="1.5" fill="rgba(255,255,255,0.88)" />
    <rect x="10" y="15" width="4" height="4.5" rx="0.8" fill="#0D9488" />
  </svg>
);

const SparkleSvg = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <path
      d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6-5.6-1.9 5.6-1.9L12 3z"
      fill="#FFFFFF"
    />
    <circle cx="18.5" cy="5.5" r="1.3" fill="#BAE6FD" />
    <circle cx="5.5" cy="18.5" r="1.1" fill="#BAE6FD" />
  </svg>
);

export const HostToolsSheet = ({
  isOpen,
  onClose,
  isHost,
  isSeated = true,
  isMySeatMuted = false,
  onAction,
  room,
  micOn = false,
  areSeatsLocked = false,
  areSeatsMuted = false,
  noiseReduction = true,
  roomAudioMuted = false,
}: HostToolsSheetProps) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleCopyId = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!room?._id) return;
    navigator.clipboard
      .writeText(room._id)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {});
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 animate-fade-in">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="relative w-full max-w-md rounded-none bg-[#0f0a1a]/50 backdrop-blur-md border-t border-white/15 max-h-[65vh] flex flex-col shadow-2xl animate-slide-up text-white z-10 overflow-hidden">
        {/* Grab Handle */}
        <div className="w-10 h-1 rounded-full bg-white/30 mx-auto my-2 shrink-0" />

        {/* Top Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-1.5 shrink-0 border-b border-white/10">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)] animate-pulse shrink-0" />
            <h3 className="text-sm sm:text-base font-extrabold tracking-wide text-white truncate">
              {isHost ? 'Host Controls & Tools' : 'Party Room Tools'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 active:scale-95 flex items-center justify-center text-white/85 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-3.5 sm:px-4 pt-2.5 pb-8 pb-safe space-y-3 no-scrollbar">
          {/* Room Info Quick Card */}
          {room && (
            <div className="p-3 sm:p-3.5 rounded-2xl bg-white/[0.08] border border-white/15 flex items-center justify-between gap-2.5 shadow-inner">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden bg-gradient-to-tr from-purple-500 to-pink-500 p-0.5 shrink-0 shadow-md">
                  <div className="w-full h-full rounded-full overflow-hidden bg-black/40 flex items-center justify-center">
                    {room.ownerId?.avatar ? (
                      <img src={room.ownerId.avatar} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-white text-sm font-bold">
                        {initial(room.ownerId?.nickname)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-white truncate">
                      {room.name || 'Party Room'}
                    </p>
                    {room.isPrivate && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/25 text-amber-200 border border-amber-400/35 shrink-0">
                        🔒 Private
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 mt-1 text-[11px] text-white/75">
                    <span className="flex items-center gap-1 shrink-0">
                      <PiUsersFill className="w-3 h-3 text-white/60" />
                      {compactNumber(room.viewerCount || 0)} Live
                    </span>
                    <span className="text-white/40">•</span>
                    <span className="font-semibold text-purple-200 truncate">
                      {room.seatCount || 8} Seats
                    </span>
                  </div>
                </div>
              </div>

              {/* Copy Room ID Button */}
              <button
                type="button"
                onClick={handleCopyId}
                className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/20 active:scale-95 border border-white/15 text-[11px] font-semibold flex items-center gap-1.5 text-white shrink-0 transition-colors"
                title="Copy Room ID"
              >
                {copied ? (
                  <>
                    <PiCheckBold className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Copied</span>
                  </>
                ) : (
                  <>
                    <PiCopyFill className="w-3.5 h-3.5 text-amber-300" />
                    <span>Copy ID</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* 1. Host Room Management Controls (Host Only) */}
          {isHost && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] sm:text-[12px] font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                  <span>👑</span> Host Controls
                </span>
                <span className="text-[10px] text-white/55 font-medium">Room Management</span>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                {/* Lock / Unlock Guest Seats */}
                <button
                  type="button"
                  onClick={() => onAction('lock_all', areSeatsLocked ? 'Unlock Seats' : 'Lock Seats')}
                  className={`p-3 rounded-2xl border text-left flex items-start justify-between gap-1.5 transition-all active:scale-[0.98] ${
                    areSeatsLocked
                      ? 'bg-gradient-to-br from-amber-500/25 to-orange-600/15 border-amber-400/45 shadow-sm'
                      : 'bg-white/[0.08] border-white/15 hover:bg-white/[0.12]'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/25 flex items-center justify-center">
                      <LockSvg locked={areSeatsLocked} />
                    </div>
                    <p className="text-xs font-bold text-white pt-1 truncate">
                      {areSeatsLocked ? 'Unlock Seats' : 'Lock Seats'}
                    </p>
                    <p className="text-[10px] text-white/65 leading-tight">
                      {areSeatsLocked ? 'Tap to open seats' : 'Prevent guest seating'}
                    </p>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-black shrink-0 ${
                      areSeatsLocked ? 'bg-amber-400 text-black' : 'bg-white/15 text-white/80'
                    }`}
                  >
                    {areSeatsLocked ? 'LOCKED' : 'OPEN'}
                  </span>
                </button>

                {/* Mute / Unmute Guest Seats */}
                <button
                  type="button"
                  onClick={() => onAction('mute_all', areSeatsMuted ? 'Unmute All' : 'Mute All')}
                  className={`p-3 rounded-2xl border text-left flex items-start justify-between gap-1.5 transition-all active:scale-[0.98] ${
                    areSeatsMuted
                      ? 'bg-gradient-to-br from-rose-500/25 to-red-600/15 border-rose-400/45 shadow-sm'
                      : 'bg-white/[0.08] border-white/15 hover:bg-white/[0.12]'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-rose-500/20 border border-rose-400/25 flex items-center justify-center">
                      <MicSvg muted={areSeatsMuted} />
                    </div>
                    <p className="text-xs font-bold text-white pt-1 truncate">
                      {areSeatsMuted ? 'Unmute All' : 'Mute All'}
                    </p>
                    <p className="text-[10px] text-white/65 leading-tight">
                      {areSeatsMuted ? 'Tap to unmute guests' : 'Mute all guest mics'}
                    </p>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-black shrink-0 ${
                      areSeatsMuted ? 'bg-rose-500 text-white' : 'bg-white/15 text-white/80'
                    }`}
                  >
                    {areSeatsMuted ? 'MUTED' : 'ACTIVE'}
                  </span>
                </button>

                {/* Share Room Link */}
                <button
                  type="button"
                  onClick={() => onAction('share', 'Share Party')}
                  className="p-3 rounded-2xl bg-white/[0.08] border border-white/15 hover:bg-white/[0.12] active:scale-[0.98] text-left flex items-start justify-between gap-1.5 transition-all"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-sky-500/20 border border-sky-400/25 flex items-center justify-center">
                      <ShareNodesSvg />
                    </div>
                    <p className="text-xs font-bold text-white pt-1 truncate">Share Party</p>
                    <p className="text-[10px] text-white/65 leading-tight">Invite friends via link</p>
                  </div>
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-sky-500/25 text-sky-200 shrink-0">
                    LINK
                  </span>
                </button>

                {/* Invite Friends */}
                <button
                  type="button"
                  onClick={() => onAction('invite', 'Invite Friends')}
                  className="p-3 rounded-2xl bg-white/[0.08] border border-white/15 hover:bg-white/[0.12] active:scale-[0.98] text-left flex items-start justify-between gap-1.5 transition-all"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-violet-500/20 border border-violet-400/25 flex items-center justify-center">
                      <InvitePlaneSvg />
                    </div>
                    <p className="text-xs font-bold text-white pt-1 truncate">Invite</p>
                    <p className="text-[10px] text-white/65 leading-tight">Send in-app chat invite</p>
                  </div>
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-violet-500/25 text-violet-200 shrink-0">
                    CHAT
                  </span>
                </button>

                {/* End / Close Party */}
                <button
                  type="button"
                  onClick={() => onAction('close_party', 'End Party')}
                  className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/30 hover:border-rose-400/55 active:scale-[0.98] text-left flex items-start justify-between gap-1.5 transition-all group"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-rose-500/25 text-rose-300 group-hover:bg-rose-500 group-hover:text-white transition-colors flex items-center justify-center">
                      <PowerSvg />
                    </div>
                    <p className="text-xs font-bold text-rose-200 pt-1 truncate">End Party</p>
                    <p className="text-[10px] text-rose-200/75 leading-tight">Close room safely</p>
                  </div>
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-rose-500 text-white shrink-0">
                    END
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* 2. Interactive Party Features (Both Host & Members) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] sm:text-[12px] font-bold text-pink-300 uppercase tracking-wider flex items-center gap-1.5">
                <span>✨</span> Party Features
              </span>
              <span className="text-[10px] text-white/55 font-medium">Interactive</span>
            </div>

            <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
              {/* Beauty & AR Stickers (Seated Users) */}
              {isSeated && (
                <>
                  <button
                    type="button"
                    onClick={() => onAction('beauty', 'Beauty & AR')}
                    className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-white/[0.08] border border-white/10 hover:bg-white/[0.14] active:scale-95 transition-all text-center group min-w-0"
                  >
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-fuchsia-500 to-pink-500 flex items-center justify-center shadow-lg shadow-pink-500/25 group-hover:shadow-pink-500/45 shrink-0">
                      <BeautyWandSvg />
                    </div>
                    <span className="text-[11px] font-bold text-white truncate w-full">Beauty</span>
                    <span className="text-[9px] text-white/60 truncate w-full">Face &amp; AR</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onAction('camera_rotate', 'Camera Rotate')}
                    className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-white/[0.08] border border-white/10 hover:bg-white/[0.14] active:scale-95 transition-all text-center group min-w-0"
                  >
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-blue-500 to-cyan-400 flex items-center justify-center shadow-lg shadow-cyan-500/25 group-hover:shadow-cyan-500/45 shrink-0">
                      <CameraRotateSvg />
                    </div>
                    <span className="text-[11px] font-bold text-white truncate w-full">Rotate</span>
                    <span className="text-[9px] text-white/60 truncate w-full">Flip Cam</span>
                  </button>
                </>
              )}

              {/* PK Battle */}
              <button
                type="button"
                onClick={() => onAction('pk', 'PK Battle')}
                className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-white/[0.08] border border-white/10 hover:bg-white/[0.14] active:scale-95 transition-all text-center group min-w-0"
              >
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center shadow-lg shadow-orange-500/25 group-hover:shadow-orange-500/45 shrink-0">
                  <CrossedSwordsSvg />
                </div>
                <span className="text-[11px] font-bold text-white truncate w-full">PK Battle</span>
                <span className="text-[9px] text-white/60 truncate w-full">1v1 &amp; Team</span>
              </button>

              {/* Send Gift */}
              <button
                type="button"
                onClick={() => onAction('gift', 'Send Gift')}
                className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-white/[0.08] border border-white/10 hover:bg-white/[0.14] active:scale-95 transition-all text-center group min-w-0"
              >
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-pink-500 to-rose-500 flex items-center justify-center shadow-lg shadow-rose-500/25 group-hover:shadow-rose-500/45 shrink-0">
                  <GiftBoxSvg />
                </div>
                <span className="text-[11px] font-bold text-white truncate w-full">Send Gift</span>
                <span className="text-[9px] text-white/60 truncate w-full">Gift Shop</span>
              </button>

              {isHost && (
                <button
                  type="button"
                  onClick={() => onAction('wish', 'Make A Wish')}
                  className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-white/[0.08] border border-white/10 hover:bg-white/[0.14] active:scale-95 transition-all text-center group min-w-0"
                >
                  <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-amber-400 to-yellow-500 flex items-center justify-center shadow-lg shadow-amber-500/25 shrink-0">
                    <StarWishSvg />
                  </div>
                  <span className="text-[11px] font-bold text-white truncate w-full">Make A Wish</span>
                  <span className="text-[9px] text-white/60 truncate w-full">Room Goal</span>
                </button>
              )}

              {/* Party Games */}
              <button
                type="button"
                onClick={() => onAction('game', 'Party Games')}
                className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-white/[0.08] border border-white/10 hover:bg-white/[0.14] active:scale-95 transition-all text-center group min-w-0"
              >
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-violet-500 to-purple-600 flex items-center justify-center shadow-lg shadow-purple-500/25 group-hover:shadow-purple-500/45 shrink-0">
                  <GamepadSvg />
                </div>
                <span className="text-[11px] font-bold text-white truncate w-full">Games</span>
                <span className="text-[9px] text-white/60 truncate w-full">Play Along</span>
              </button>

              {/* Leaderboard / Rank */}
              <button
                type="button"
                onClick={() => onAction('rank', 'Leaderboard')}
                className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-white/[0.08] border border-white/10 hover:bg-white/[0.14] active:scale-95 transition-all text-center group min-w-0"
              >
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-yellow-400 to-amber-500 flex items-center justify-center shadow-lg shadow-yellow-500/25 group-hover:shadow-yellow-500/45 shrink-0">
                  <TrophySvg />
                </div>
                <span className="text-[11px] font-bold text-white truncate w-full">Rankings</span>
                <span className="text-[9px] text-white/60 truncate w-full">Top Gifters</span>
              </button>

              {/* Room Themes & Store */}
              <button
                type="button"
                onClick={() => onAction('store', 'Party Store')}
                className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-white/[0.08] border border-white/10 hover:bg-white/[0.14] active:scale-95 transition-all text-center group min-w-0"
              >
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-500 flex items-center justify-center shadow-lg shadow-teal-500/25 group-hover:shadow-teal-500/45 shrink-0">
                  <StoreSvg />
                </div>
                <span className="text-[11px] font-bold text-white truncate w-full">Store</span>
                <span className="text-[9px] text-white/60 truncate w-full">Themes</span>
              </button>

              {/* Rewards */}
              <button
                type="button"
                onClick={() => onAction('rewards', 'Daily Rewards')}
                className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-white/[0.08] border border-white/10 hover:bg-white/[0.14] active:scale-95 transition-all text-center group min-w-0"
              >
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-cyan-400 to-blue-500 flex items-center justify-center shadow-lg shadow-blue-500/25 group-hover:shadow-blue-500/45 shrink-0">
                  <SparkleSvg />
                </div>
                <span className="text-[11px] font-bold text-white truncate w-full">Rewards</span>
                <span className="text-[9px] text-white/60 truncate w-full">Daily Coins</span>
              </button>

              {/* Fan Club */}
              <button
                type="button"
                onClick={() => onAction('fan_club', 'Fan Club')}
                className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-white/[0.08] border border-white/10 hover:bg-white/[0.14] active:scale-95 transition-all text-center group min-w-0"
              >
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-indigo-500 to-blue-600 flex items-center justify-center shadow-lg shadow-indigo-500/25 group-hover:shadow-indigo-500/45 shrink-0">
                  <StarWishSvg />
                </div>
                <span className="text-[11px] font-bold text-white truncate w-full">Fan Club</span>
                <span className="text-[9px] text-white/60 truncate w-full">Host Club</span>
              </button>

              {/* Share Party (Member View) */}
              {!isHost && (
                <>
                  <button
                    type="button"
                    onClick={() => onAction('share', 'Share Party')}
                    className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-white/[0.08] border border-white/10 hover:bg-white/[0.14] active:scale-95 transition-all text-center group min-w-0"
                  >
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-blue-500 to-cyan-500 flex items-center justify-center shadow-lg shadow-cyan-500/25 group-hover:shadow-cyan-500/45 shrink-0">
                      <ShareNodesSvg className="w-6 h-6" />
                    </div>
                    <span className="text-[11px] font-bold text-white truncate w-full">Share</span>
                    <span className="text-[9px] text-white/60 truncate w-full">Link</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onAction('invite', 'Invite Friends')}
                    className="flex flex-col items-center gap-1.5 p-2 rounded-2xl bg-white/[0.08] border border-white/10 hover:bg-white/[0.14] active:scale-95 transition-all text-center group min-w-0"
                  >
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-fuchsia-500 to-indigo-500 flex items-center justify-center shadow-lg shadow-fuchsia-500/25 group-hover:shadow-fuchsia-500/45 shrink-0">
                      <InvitePlaneSvg className="w-6 h-6" />
                    </div>
                    <span className="text-[11px] font-bold text-white truncate w-full">Invite</span>
                    <span className="text-[9px] text-white/60 truncate w-full">Friends</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 3. Audio & Voice Settings */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] sm:text-[12px] font-bold text-purple-300 uppercase tracking-wider flex items-center gap-1.5">
                <span>🎙️</span> Voice &amp; Sound
              </span>
              <span className="text-[10px] text-white/55 font-medium">Audio Controls</span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {/* Mic Toggle */}
              <button
                type="button"
                onClick={() => {
                  if (!isSeated || isMySeatMuted) return;
                  onAction('mic', micOn ? 'Mute Mic' : 'Turn Mic On');
                }}
                disabled={!isSeated || isMySeatMuted}
                className={`p-3 rounded-2xl border flex flex-col items-center gap-1.5 text-center transition-all ${
                  !isSeated
                    ? 'bg-white/[0.04] border-white/10 opacity-45 cursor-not-allowed text-white/40'
                    : isMySeatMuted
                      ? 'bg-red-500/15 border-red-500/35 opacity-65 cursor-not-allowed text-red-300'
                      : micOn
                        ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200 active:scale-95'
                        : 'bg-white/[0.08] border-white/15 text-white/85 active:scale-95'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                    !isSeated
                      ? 'bg-white/10 text-white/40'
                      : isMySeatMuted
                        ? 'bg-red-500/25 text-red-300'
                        : micOn
                          ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/30'
                          : 'bg-red-500/25 text-red-300'
                  }`}
                >
                  {micOn && isSeated && !isMySeatMuted ? (
                    <PiMicrophoneFill className="w-5 h-5" />
                  ) : (
                    <PiMicrophoneSlashFill className="w-5 h-5" />
                  )}
                </div>
                <span className="text-[11px] font-bold text-white leading-tight">
                  {!isSeated ? 'Mic: DISABLED' : isMySeatMuted ? 'Mic: MUTED (Host)' : micOn ? 'Mic: ON' : 'Mic: MUTED'}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[8px] font-black ${
                    !isSeated
                      ? 'bg-white/15 text-white/60'
                      : isMySeatMuted
                        ? 'bg-red-500/35 text-red-200'
                        : micOn
                          ? 'bg-emerald-400 text-black'
                          : 'bg-red-500 text-white'
                  }`}
                >
                  {!isSeated ? 'NOT SEATED' : isMySeatMuted ? 'HOST MUTED' : micOn ? 'TALKING' : 'MUTED'}
                </span>
              </button>

              {/* Noise Reduction */}
              <button
                type="button"
                onClick={() => onAction('noise_reduction', 'Noise Reduction')}
                className={`p-3 rounded-2xl border flex flex-col items-center gap-1.5 text-center transition-all active:scale-95 ${
                  noiseReduction
                    ? 'bg-purple-500/20 border-purple-400/45 text-purple-200'
                    : 'bg-white/[0.08] border-white/15 text-white/85'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                    noiseReduction ? 'bg-purple-600 text-white shadow-md shadow-purple-500/30' : 'bg-white/15 text-white/60'
                  }`}
                >
                  <PiSlidersFill className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-bold text-white leading-tight">Noise Filter</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[8px] font-black ${
                    noiseReduction ? 'bg-purple-500 text-white' : 'bg-white/15 text-white/65'
                  }`}
                >
                  {noiseReduction ? 'ACTIVE' : 'OFF'}
                </span>
              </button>

              {/* Room Sound */}
              <button
                type="button"
                onClick={() => onAction('mute_room', 'Room Audio')}
                className={`p-3 rounded-2xl border flex flex-col items-center gap-1.5 text-center transition-all active:scale-95 ${
                  roomAudioMuted
                    ? 'bg-red-500/20 border-red-400/45 text-red-200'
                    : 'bg-white/[0.08] border-white/15 text-white/85'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                    roomAudioMuted ? 'bg-red-500 text-white' : 'bg-blue-500/25 text-blue-300'
                  }`}
                >
                  {roomAudioMuted ? (
                    <PiSpeakerSimpleSlashFill className="w-5 h-5" />
                  ) : (
                    <PiHeadphonesFill className="w-5 h-5" />
                  )}
                </div>
                <span className="text-[11px] font-bold text-white leading-tight">Speaker</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[8px] font-black ${
                    roomAudioMuted ? 'bg-red-500 text-white' : 'bg-blue-500/25 text-blue-200'
                  }`}
                >
                  {roomAudioMuted ? 'MUTED' : 'HEARING'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
