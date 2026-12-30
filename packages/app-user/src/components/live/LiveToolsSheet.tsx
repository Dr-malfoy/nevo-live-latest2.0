import React from 'react';
import {
  PiXBold as X,
  PiPhonePlusFill as PhonePlus,
  PiVideoCameraFill as VideoSmall,
} from 'react-icons/pi';
import { MouthIcon, MouthOffIcon } from './MouthIcons';
import { useUIStore, useLivePlayerStore } from '../../stores';
import { useNavigate } from 'react-router-dom';

export interface LiveToolsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  isHost: boolean;
  videoEnabled?: boolean;
  cameraOn?: boolean;
  micOn?: boolean;
  isSpeaker?: boolean;
  micRequestPending?: boolean;
  mirrorOn?: boolean;
  noiseReductionOn?: boolean;
  cameraFitMode?: 'contain' | 'cover';
  onToggleCameraFit?: () => void;
  speakers?: import('./TopGifterSeats').LiveSpeakerItem[];
  pendingMicRequester?: import('./MicRequestBanner').MicRequester | null;
  onAcceptMicRequest?: (requester: import('./MicRequestBanner').MicRequester) => void;
  onDeclineMicRequest?: (requester: import('./MicRequestBanner').MicRequester) => void;
  cameraApproved?: boolean;
  cameraRequestPending?: boolean;
  onRequestCamera?: () => void;
  pendingCameraRequester?: import('./MicRequestBanner').MicRequester | null;
  onAcceptCameraRequest?: (requester: import('./MicRequestBanner').MicRequester) => void;
  onDeclineCameraRequest?: (requester: import('./MicRequestBanner').MicRequester) => void;
  onToggleSpeakerCamera?: (userId: string, cameraOn: boolean) => void;
  onMuteSpeaker?: (userId: string, isMuted: boolean) => void;
  onKickSpeaker?: (userId: string) => void;
  onOpenInviteCall?: () => void;
  onToggleCamera?: () => void;
  onToggleMic?: () => void;
  onRequestMic?: () => void;
  onSwitchCamera?: () => void;
  onToggleFilters?: () => void;
  onOpenGift?: () => void;
  onShare?: () => void;
  onInvite?: () => void;
  onReport?: () => void;
  onOpenLiveData?: () => void;
  onOpenMessenger?: () => void;
  onOpenBeauty?: () => void;
  onToggleMirror?: () => void;
  onToggleNoiseReduction?: () => void;
  onOpenPK?: () => void;
  onOpenPKRank?: () => void;
  onOpenRewards?: () => void;
  onOpenBag?: () => void;
  onOpenStore?: () => void;
  onOpenGiftGallery?: () => void;
  onOpenVIP?: () => void;
  onOpenLuckyBox?: () => void;
  onOpenAdmins?: () => void;
  onOpenGames?: () => void;
  onOpenMakeAWish?: () => void;
}

/* ── Custom Multi-Tone Gradient SVG Icons ── */

const LiveDataIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-livedata" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FDE047" />
        <stop offset="0.55" stopColor="#F59E0B" />
        <stop offset="1" stopColor="#EA580C" />
      </linearGradient>
    </defs>
    <path
      d="M12 2.5l2.85 5.77 6.37.93-4.61 4.49 1.09 6.35L12 17.04l-5.7 3 1.09-6.35L2.78 9.2l6.37-.93L12 2.5z"
      fill="url(#lt-livedata)"
    />
    <path
      d="M8.5 14.5v-2m3.5 2V10m3.5 4.5v-3.2"
      stroke="#1E1B2E"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
  </svg>
);

const MessageGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-msg" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#60A5FA" />
        <stop offset="1" stopColor="#2563EB" />
      </linearGradient>
    </defs>
    <path
      d="M12 3C6.75 3 2.5 6.72 2.5 11.3c0 2.48 1.24 4.71 3.22 6.23-.24 1.38-.92 2.66-1.92 3.47 1.75-.08 3.45-.68 4.74-1.64 1.08.3 2.24.46 3.46.46 5.25 0 9.5-3.72 9.5-8.52C21.5 6.72 17.25 3 12 3z"
      fill="url(#lt-msg)"
    />
    <circle cx="8.5" cy="11.4" r="1.2" fill="#EFF6FF" />
    <circle cx="12" cy="11.4" r="1.2" fill="#EFF6FF" />
    <circle cx="15.5" cy="11.4" r="1.2" fill="#EFF6FF" />
  </svg>
);

const VideoGradIcon = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-vid-on" x1="2" y1="5" x2="22" y2="19" gradientUnits="userSpaceOnUse">
        <stop stopColor="#34D399" />
        <stop offset="1" stopColor="#0D9488" />
      </linearGradient>
      <linearGradient id="lt-vid-off" x1="2" y1="5" x2="22" y2="19" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FB7185" />
        <stop offset="1" stopColor="#E11D48" />
      </linearGradient>
    </defs>
    <rect
      x="2.5"
      y="6"
      width="13.5"
      height="12"
      rx="3"
      fill={on ? 'url(#lt-vid-on)' : 'url(#lt-vid-off)'}
    />
    <path
      d="M17.2 9.4l3.5-2.1a.9.9 0 011.3.78v7.84a.9.9 0 01-1.3.78l-3.5-2.1V9.4z"
      fill={on ? '#5EEAD4' : '#FDA4AF'}
    />
    {!on && (
      <path d="M4 4l16 16" stroke="#FFF1F2" strokeWidth="2.1" strokeLinecap="round" />
    )}
  </svg>
);

const MicGradIcon = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-mic-on" x1="6" y1="2" x2="18" y2="22" gradientUnits="userSpaceOnUse">
        <stop stopColor="#34D399" />
        <stop offset="1" stopColor="#059669" />
      </linearGradient>
      <linearGradient id="lt-mic-off" x1="6" y1="2" x2="18" y2="22" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FB7185" />
        <stop offset="1" stopColor="#E11D48" />
      </linearGradient>
    </defs>
    <rect
      x="8.5"
      y="2.5"
      width="7"
      height="11.5"
      rx="3.5"
      fill={on ? 'url(#lt-mic-on)' : 'url(#lt-mic-off)'}
    />
    <path
      d="M5.5 11.2a6.5 6.5 0 0013 0M12 17.7V21m-3 0h6"
      stroke={on ? '#6EE7B7' : '#FDA4AF'}
      strokeWidth="2"
      strokeLinecap="round"
    />
    {!on && (
      <path d="M4.5 4.5l15 15" stroke="#FFF1F2" strokeWidth="2.1" strokeLinecap="round" />
    )}
  </svg>
);

const WishStarIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-wish" x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FEF08A" />
        <stop offset="0.5" stopColor="#FBBF24" />
        <stop offset="1" stopColor="#F59E0B" />
      </linearGradient>
    </defs>
    <path
      d="M12 2.5l2.7 5.5 6.05.88-4.38 4.27 1.03 6.03L12 16.33l-5.4 2.85 1.03-6.03L3.25 8.88l6.05-.88L12 2.5z"
      fill="url(#lt-wish)"
    />
    <circle cx="19" cy="4.5" r="1.2" fill="#FDE047" />
    <circle cx="5" cy="18.5" r="1" fill="#FDE047" />
  </svg>
);

const SwitchCamGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-swcam" x1="2" y1="4" x2="22" y2="20" gradientUnits="userSpaceOnUse">
        <stop stopColor="#67E8F9" />
        <stop offset="1" stopColor="#0891B2" />
      </linearGradient>
    </defs>
    <path
      d="M8.5 5l1.2-1.8A1.5 1.5 0 0110.95 2.5h2.1a1.5 1.5 0 011.25.7L15.5 5H19a2.5 2.5 0 012.5 2.5v10A2.5 2.5 0 0119 20H5a2.5 2.5 0 01-2.5-2.5v-10A2.5 2.5 0 015 5h3.5z"
      fill="url(#lt-swcam)"
    />
    <path
      d="M9 11.5a3.2 3.2 0 015.4-1.8m.6 2.8a3.2 3.2 0 01-5.4 1.8"
      stroke="#083344"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <path d="M14.8 8.2v2.1h-2.1M9.2 15.8v-2.1h2.1" stroke="#083344" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const BeautyGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-beauty" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#E879F9" />
        <stop offset="1" stopColor="#9333EA" />
      </linearGradient>
    </defs>
    <path
      d="M15.8 3.6l4.6 4.6a1.4 1.4 0 010 2L9.2 21.4a1.4 1.4 0 01-2 0l-4.6-4.6a1.4 1.4 0 010-2L13.8 3.6a1.4 1.4 0 012 0z"
      fill="url(#lt-beauty)"
    />
    <path d="M12.5 6.9l4.6 4.6" stroke="#FAE8FF" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M6.5 3.5v3M5 5h3M19 15.5v3M17.5 17h3" stroke="#F0ABFC" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

const MirrorGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-mirror" x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
        <stop stopColor="#818CF8" />
        <stop offset="1" stopColor="#2DD4BF" />
      </linearGradient>
    </defs>
    <path
      d="M12 3.5v17"
      stroke="#A5B4FC"
      strokeWidth="1.8"
      strokeDasharray="2.5 2.5"
      strokeLinecap="round"
    />
    <path
      d="M8.5 7.5L4 12l4.5 4.5V7.5zM15.5 7.5L20 12l-4.5 4.5V7.5z"
      fill="url(#lt-mirror)"
    />
  </svg>
);

const CameraSizeGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-camsize" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FBBF24" />
        <stop offset="1" stopColor="#10B981" />
      </linearGradient>
    </defs>
    <path
      d="M4 9V5.5A1.5 1.5 0 015.5 4H9M15 4h3.5A1.5 1.5 0 0120 5.5V9M20 15v3.5a1.5 1.5 0 01-1.5 1.5H15M9 20H5.5A1.5 1.5 0 014 18.5V15"
      stroke="url(#lt-camsize)"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <rect x="8.5" y="8.5" width="7" height="7" rx="1.5" fill="url(#lt-camsize)" opacity="0.35" />
  </svg>
);

const ShareGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-share" x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#38BDF8" />
        <stop offset="1" stopColor="#0284C7" />
      </linearGradient>
    </defs>
    <path d="M8.5 11l7-3.8M8.5 13l7 3.8" stroke="#7DD3FC" strokeWidth="2.1" strokeLinecap="round" />
    <circle cx="6.2" cy="12" r="2.8" fill="url(#lt-share)" />
    <circle cx="17.5" cy="6.2" r="2.8" fill="url(#lt-share)" />
    <circle cx="17.5" cy="17.8" r="2.8" fill="url(#lt-share)" />
  </svg>
);

const InviteGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-invite" x1="2" y1="3" x2="22" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#C084FC" />
        <stop offset="1" stopColor="#EC4899" />
      </linearGradient>
    </defs>
    <path
      d="M21 3.5L2.8 10.6a.9.9 0 00.06 1.7l6.6 2.2 2.2 6.6a.9.9 0 001.7.06L21 3.5z"
      fill="url(#lt-invite)"
    />
    <path d="M9.5 14.5L20.5 4" stroke="#FDF2F8" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

const NoiseGradIcon = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-noise" x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
        <stop stopColor={on ? '#2DD4BF' : '#94A3B8'} />
        <stop offset="1" stopColor={on ? '#10B981' : '#64748B'} />
      </linearGradient>
    </defs>
    <path
      d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"
      stroke="url(#lt-noise)"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
  </svg>
);

const PKGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-pk" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FB7185" />
        <stop offset="0.5" stopColor="#EC4899" />
        <stop offset="1" stopColor="#8B5CF6" />
      </linearGradient>
    </defs>
    <path
      d="M4 20l5.5-5.5M14.5 9.5L20 4m0 0h-4.5M20 4v4.5M4 4l5.5 5.5M14.5 14.5L20 20M4 4h4.5M4 4v4.5"
      stroke="url(#lt-pk)"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="M6.5 14.5l3 3M14.5 6.5l3 3" stroke="#FBCFE8" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

const GamesGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-games" x1="2" y1="6" x2="22" y2="18" gradientUnits="userSpaceOnUse">
        <stop stopColor="#C084FC" />
        <stop offset="1" stopColor="#7C3AED" />
      </linearGradient>
    </defs>
    <path
      d="M6.5 7h11a4.5 4.5 0 014.4 5.4l-.8 3.8a2.5 2.5 0 01-4.3 1.1L15 15.5H9l-1.8 1.8a2.5 2.5 0 01-4.3-1.1l-.8-3.8A4.5 4.5 0 016.5 7z"
      fill="url(#lt-games)"
    />
    <path d="M8 10.5v3M6.5 12h3" stroke="#F5F3FF" strokeWidth="1.7" strokeLinecap="round" />
    <circle cx="15.5" cy="11" r="1" fill="#FDE047" />
    <circle cx="17.5" cy="13" r="1" fill="#67E8F9" />
  </svg>
);

const RankGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-rank" x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FDE047" />
        <stop offset="1" stopColor="#D97706" />
      </linearGradient>
    </defs>
    <path
      d="M7 4h10v5.5a5 5 0 01-10 0V4z"
      fill="url(#lt-rank)"
    />
    <path
      d="M7 5.5H4.5a1.5 1.5 0 00-1.5 1.5v1a3 3 0 003 3h1M17 5.5h2.5A1.5 1.5 0 0121 7v1a3 3 0 01-3 3h-1M12 14.5v4M8.5 20h7"
      stroke="#FBBF24"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

const CoinsGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-coins" x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FEF08A" />
        <stop offset="1" stopColor="#EAB308" />
      </linearGradient>
    </defs>
    <ellipse cx="9.5" cy="16.5" rx="6" ry="2.5" fill="#CA8A04" />
    <ellipse cx="9.5" cy="13.5" rx="6" ry="2.5" fill="#EAB308" />
    <ellipse cx="9.5" cy="10.5" rx="6" ry="2.5" fill="url(#lt-coins)" />
    <circle cx="16.5" cy="11.5" r="4.5" fill="url(#lt-coins)" stroke="#FEF9C3" strokeWidth="1" />
    <path d="M16.5 9.5v4M15 11.5h3" stroke="#854D0E" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

const StoreGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-store" x1="4" y1="4" x2="20" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FB7185" />
        <stop offset="1" stopColor="#E11D48" />
      </linearGradient>
    </defs>
    <path
      d="M5 8.5h14l1 11a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 19.5l1-11z"
      fill="url(#lt-store)"
    />
    <path d="M8.5 8.5V6.5a3.5 3.5 0 017 0v2" stroke="#FECDD3" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

const BagGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-bag" x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#38BDF8" />
        <stop offset="1" stopColor="#6366F1" />
      </linearGradient>
    </defs>
    <rect x="5" y="7" width="14" height="13.5" rx="4" fill="url(#lt-bag)" />
    <path d="M9 7V5.5a3 3 0 016 0V7" stroke="#BAE6FD" strokeWidth="2" strokeLinecap="round" />
    <rect x="8.5" y="12.5" width="7" height="4" rx="1.5" fill="#E0F2FE" opacity="0.85" />
  </svg>
);

const GalleryGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="lt-gallery" x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
        <stop stopColor="#22D3EE" />
        <stop offset="1" stopColor="#0EA5E9" />
      </linearGradient>
    </defs>
    <path d="M3.5 8.5L5.5 4h13l2 4.5H3.5z" fill="#67E8F9" />
    <path d="M5 9.5h14v10a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 015 19.5v-10z" fill="url(#lt-gallery)" />
    <rect x="9.5" y="13.5" width="5" height="7.5" rx="1" fill="#E0F2FE" />
  </svg>
);

interface ToolButtonProps {
  id: string;
  label: string;
  icon: React.ReactNode;
  badge?: string;
  badgeColor?: string;
  active?: boolean;
  onClick: () => void;
}

const ToolButton: React.FC<ToolButtonProps> = ({
  label,
  icon,
  badge,
  badgeColor,
  active,
  onClick,
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-1.5 active:scale-95 transition-all text-center select-none w-full min-w-0 group"
    >
      <div
        className={`relative w-12 h-12 rounded-2xl flex items-center justify-center transition-all backdrop-blur-md ${
          active === false
            ? 'bg-red-500/10 border border-red-500/35 text-red-400 shadow-[0_0_12px_rgba(244,63,94,0.12)]'
            : active === true
            ? 'bg-emerald-500/10 border border-emerald-500/40 text-emerald-400 shadow-[0_0_14px_rgba(16,185,129,0.18)]'
            : 'bg-white/[0.07] group-hover:bg-white/[0.12] border border-white/10 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
        }`}
      >
        {icon}
        {badge && (
          <span
            className={`absolute -top-1.5 -right-1.5 px-1.5 py-0.5 rounded-full text-[9px] leading-none font-bold text-white whitespace-nowrap shadow-sm border border-white/15 ${
              badgeColor || 'bg-pink-500'
            }`}
          >
            {badge}
          </span>
        )}
      </div>
      <span className="text-[11px] text-white/90 font-medium leading-tight text-center line-clamp-2 break-words w-full px-0.5">
        {label}
      </span>
    </button>
  );
};

export const LiveToolsSheet: React.FC<LiveToolsSheetProps> = ({
  isOpen,
  onClose,
  isHost,
  videoEnabled = true,
  cameraOn = true,
  micOn = true,
  isSpeaker = false,
  micRequestPending = false,
  mirrorOn = false,
  noiseReductionOn = true,
  cameraFitMode = 'cover',
  onToggleCameraFit,
  speakers = [],
  pendingMicRequester = null,
  onAcceptMicRequest,
  onDeclineMicRequest,
  cameraApproved = false,
  cameraRequestPending = false,
  onRequestCamera,
  pendingCameraRequester = null,
  onAcceptCameraRequest,
  onDeclineCameraRequest,
  onToggleSpeakerCamera,
  onMuteSpeaker,
  onKickSpeaker,
  onOpenInviteCall,
  onToggleCamera,
  onToggleMic,
  onRequestMic,
  onSwitchCamera,
  onOpenLiveData,
  onOpenMessenger,
  onOpenBeauty,
  onToggleMirror,
  onToggleNoiseReduction,
  onShare,
  onInvite,
  onOpenPK,
  onOpenPKRank,
  onOpenRewards,
  onOpenBag,
  onOpenStore,
  onOpenGiftGallery,
  onOpenGames,
  onOpenMakeAWish,
}) => {
  const showToast = useUIStore((s) => s.showToast);
  const navigate = useNavigate();

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center pointer-events-auto">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/65 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
      />

      {/* Sheet Content */}
      <div className="relative w-full max-w-lg bg-[#121220]/20 backdrop-blur-xl border-t border-white/15 rounded-none flex flex-col max-h-[68vh] shadow-2xl animate-slide-up text-white overflow-hidden">
        {/* Drag Handle */}
        <div className="w-full flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 pb-3 pt-1 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-pink-500 animate-pulse shadow-[0_0_8px_rgba(236,72,153,0.85)]" />
            <h3 className="text-[15px] font-bold text-white tracking-wide">
              {isHost ? 'Live Tools & Controls' : 'Basic Tools'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 transition-colors flex items-center justify-center text-white/75 hover:text-white active:scale-95"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!isHost ? (
          /* Audience View: Basic Tools + Camera when seated on mic */
          <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 pt-5 pb-6 pb-safe">
            <span className="text-[11px] font-bold text-white/50 uppercase tracking-wider block mb-4">
              Basic Tools
            </span>
            <div className={`grid ${isSpeaker && videoEnabled ? 'grid-cols-4' : 'grid-cols-3'} gap-x-2 gap-y-4 items-start`}>
              {/* 1. Mic: request mic or mute/unmute if co-speaker */}
              <ToolButton
                id="audience_mic"
                label={isSpeaker ? (micOn ? 'Mic ON' : 'Mic OFF') : (micRequestPending ? 'Requested' : 'Request Mic')}
                icon={isSpeaker ? <MicGradIcon on={micOn} /> : <MouthIcon className="w-6 h-6 text-pink-400" />}
                badge={isSpeaker ? (micOn ? 'ON' : 'OFF') : (micRequestPending ? 'WAIT' : 'MIC')}
                badgeColor={isSpeaker ? (micOn ? 'bg-emerald-500' : 'bg-rose-500') : (micRequestPending ? 'bg-amber-500' : 'bg-pink-500')}
                active={isSpeaker ? micOn : micRequestPending}
                onClick={() => {
                  if (isSpeaker) {
                    onToggleMic?.();
                  } else {
                    onClose();
                    onRequestMic?.();
                  }
                }}
              />

              {/* Optional Camera option only when seated co-speaker in a video live */}
              {isSpeaker && videoEnabled && (
                <ToolButton
                  id="audience_camera"
                  label={cameraApproved ? (cameraOn ? 'Cam ON' : 'Cam OFF') : (cameraRequestPending ? 'Requested' : 'Request Cam')}
                  icon={<VideoGradIcon on={cameraApproved ? cameraOn : true} />}
                  badge={cameraApproved ? (cameraOn ? 'ON' : 'OFF') : (cameraRequestPending ? 'WAIT' : 'CAM')}
                  badgeColor={cameraApproved ? (cameraOn ? 'bg-emerald-500' : 'bg-rose-500') : (cameraRequestPending ? 'bg-amber-500' : 'bg-cyan-500')}
                  active={cameraApproved ? cameraOn : cameraRequestPending}
                  onClick={() => {
                    if (cameraApproved) {
                      onToggleCamera?.();
                    } else {
                      onClose();
                      onRequestCamera?.();
                    }
                  }}
                />
              )}

              {/* 2. Message */}
              <ToolButton
                id="message"
                label="Message"
                icon={<MessageGradIcon />}
                badge="NEW"
                badgeColor="bg-rose-500"
                onClick={() => {
                  onClose();
                  onOpenMessenger?.();
                }}
              />

              {/* 3. Share */}
              <ToolButton
                id="share"
                label="Share"
                icon={<ShareGradIcon />}
                onClick={() => {
                  onClose();
                  onShare?.();
                }}
              />

              {/* 4. Invite */}
              <ToolButton
                id="invite"
                label="Invite"
                icon={<InviteGradIcon />}
                onClick={() => {
                  onClose();
                  onInvite?.();
                }}
              />
            </div>
          </div>
        ) : (
          /* Host View: complete host tools, basic tools, and features center */
          <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 pt-4 pb-6 pb-safe space-y-6">
            {/* Section 1: Host Tools (Only shown for Host) */}
            <div>
              <span className="text-[11px] font-bold text-white/50 uppercase tracking-wider block mb-3">
                Host Tools
              </span>
              <div className="grid grid-cols-4 gap-x-2 gap-y-4 items-start">
                <ToolButton
                  id="live_data"
                  label="Live Data"
                  icon={<LiveDataIcon />}
                  badge="HOT"
                  badgeColor="bg-amber-500"
                  onClick={() => {
                    onClose();
                    onOpenLiveData?.();
                  }}
                />
              </div>

              {/* Guest Mic Access & Active Co-Speakers Manager */}
              <div className="mt-4 bg-white/[0.04] border border-white/10 rounded-2xl p-3.5 space-y-2.5 shadow-inner">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-white/75 uppercase tracking-wider flex items-center gap-1.5 min-w-0">
                    <MouthIcon className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                    <span className="truncate">Mic Access & Co-Speakers ({speakers?.length || 0})</span>
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onOpenInviteCall && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenInviteCall();
                        }}
                        className="px-3 py-1 rounded-full bg-gradient-to-r from-fuchsia-500 to-purple-600 hover:from-fuchsia-400 hover:to-purple-500 text-white text-[11px] font-bold flex items-center gap-1 shadow-md shadow-purple-500/25 active:scale-95 transition-all"
                      >
                        <PhonePlus className="w-3 h-3" />
                        Invite
                      </button>
                    )}
                    {speakers && speakers.length > 0 && (
                      <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/25">
                        Live on Mic
                      </span>
                    )}
                  </div>
                </div>

                {/* Pending Mic Requester alert inside tools */}
                {pendingMicRequester && onAcceptMicRequest && onDeclineMicRequest && (
                  <div className="bg-gradient-to-r from-pink-950/60 to-purple-950/60 border border-pink-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2 shadow-lg">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-full overflow-hidden bg-black/40 border border-pink-400 shrink-0">
                        {pendingMicRequester.avatar ? (
                          <img src={pendingMicRequester.avatar} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center font-bold text-xs text-white">
                            {pendingMicRequester.nickname?.charAt(0)}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{pendingMicRequester.nickname}</p>
                        <p className="text-[10px] text-pink-300">Requested to speak on mic</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onAcceptMicRequest(pendingMicRequester)}
                        className="px-2.5 py-1 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-[11px] font-bold shadow-md shadow-pink-600/30"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeclineMicRequest(pendingMicRequester)}
                        className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white/70 text-[11px] font-bold"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                )}

                {/* Pending Camera Requester alert inside tools */}
                {pendingCameraRequester && onAcceptCameraRequest && onDeclineCameraRequest && (
                  <div className="bg-gradient-to-r from-cyan-950/60 to-purple-950/60 border border-cyan-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2 shadow-lg">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-full overflow-hidden bg-black/40 border border-cyan-400 shrink-0">
                        {pendingCameraRequester.avatar ? (
                          <img src={pendingCameraRequester.avatar} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center font-bold text-xs text-white">
                            {pendingCameraRequester.nickname?.charAt(0)}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{pendingCameraRequester.nickname}</p>
                        <p className="text-[10px] text-cyan-300">Requested to turn on camera</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onAcceptCameraRequest(pendingCameraRequester)}
                        className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-bold shadow-md shadow-cyan-600/30"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeclineCameraRequest(pendingCameraRequester)}
                        className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white/70 text-[11px] font-bold"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                )}

                {/* Active Speakers on Mic */}
                {speakers && speakers.length > 0 ? (
                  <div className="space-y-1.5">
                    {speakers.map((sp) => (
                      <div
                        key={sp.userId}
                        className="flex items-center justify-between p-2 rounded-xl bg-black/40 border border-white/5"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7 h-7 rounded-full overflow-hidden bg-black/50 border border-purple-400 shrink-0">
                            {sp.avatar ? (
                              <img src={sp.avatar} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-xs font-bold text-purple-200">
                                {sp.nickname?.charAt(0)}
                              </div>
                            )}
                          </div>
                          <span className="text-xs font-bold text-white truncate">{sp.nickname}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {sp.cameraOn && onToggleSpeakerCamera && (
                            <button
                              type="button"
                              onClick={() => onToggleSpeakerCamera(sp.userId, false)}
                              className="p-1.5 rounded-lg border text-xs font-bold transition-all bg-cyan-500/20 text-cyan-300 border-cyan-500/40"
                              title="Turn Off Camera"
                            >
                              <VideoSmall className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onMuteSpeaker && (
                            <button
                              type="button"
                              onClick={() => onMuteSpeaker(sp.userId, !sp.isMuted)}
                              className={`p-1.5 rounded-lg border text-xs font-bold transition-all ${
                                sp.isMuted
                                  ? 'bg-red-500/20 text-red-300 border-red-500/40'
                                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              }`}
                              title={sp.isMuted ? 'Unmute Speaker' : 'Mute Speaker'}
                            >
                              {sp.isMuted ? <MouthOffIcon className="w-3.5 h-3.5" /> : <MouthIcon className="w-3.5 h-3.5" />}
                            </button>
                          )}
                          {onKickSpeaker && (
                            <button
                              type="button"
                              onClick={() => onKickSpeaker(sp.userId)}
                              className="p-1.5 rounded-lg bg-white/10 hover:bg-red-600/30 text-white/70 hover:text-red-200 border border-white/10 text-xs font-bold transition-all"
                              title="Remove from Mic"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  !pendingMicRequester && !pendingCameraRequester && (
                    <p className="text-[11px] text-white/45 italic leading-relaxed py-0.5">
                      No guest audience on mic currently. Audience can request mic during live.
                    </p>
                  )
                )}
              </div>
            </div>

            {/* Section 2: Basic Tools (Host view) */}
            <div>
              <span className="text-[11px] font-bold text-white/50 uppercase tracking-wider block mb-3">
                Basic Tools
              </span>
              <div className="grid grid-cols-4 gap-x-2 gap-y-4 items-start">
                <ToolButton
                  id="message"
                  label="Message"
                  icon={<MessageGradIcon />}
                  badge="NEW"
                  badgeColor="bg-rose-500"
                  onClick={() => {
                    onClose();
                    onOpenMessenger?.();
                  }}
                />

                {videoEnabled && onToggleCamera && (
                  <ToolButton
                    id="video"
                    label="Video"
                    icon={<VideoGradIcon on={cameraOn} />}
                    badge={cameraOn ? 'On' : 'Off'}
                    badgeColor={cameraOn ? 'bg-emerald-500' : 'bg-rose-500'}
                    active={cameraOn}
                    onClick={() => onToggleCamera()}
                  />
                )}

                {onToggleMic && (
                  <ToolButton
                    id="host_mic"
                    label={micOn ? 'Mic ON' : 'Mic OFF'}
                    icon={<MicGradIcon on={micOn} />}
                    badge={micOn ? 'ON' : 'OFF'}
                    badgeColor={micOn ? 'bg-emerald-500' : 'bg-rose-500'}
                    active={micOn}
                    onClick={() => onToggleMic()}
                  />
                )}

                {onOpenMakeAWish && (
                  <ToolButton
                    id="make_a_wish"
                    label="Make A Wish"
                    icon={<WishStarIcon />}
                    onClick={() => {
                      onClose();
                      onOpenMakeAWish();
                    }}
                  />
                )}

                {videoEnabled && onSwitchCamera && (
                  <ToolButton
                    id="switch_camera"
                    label="Switch Camera"
                    icon={<SwitchCamGradIcon />}
                    onClick={() => {
                      onSwitchCamera();
                      showToast('Camera switched', 'info');
                    }}
                  />
                )}

                <ToolButton
                  id="beauty"
                  label="Beauty"
                  icon={<BeautyGradIcon />}
                  badge="PRO"
                  badgeColor="bg-gradient-to-r from-purple-500 to-pink-500"
                  onClick={() => {
                    onClose();
                    onOpenBeauty?.();
                  }}
                />

                <ToolButton
                  id="mirror"
                  label="Mirror"
                  icon={<MirrorGradIcon />}
                  badge={mirrorOn ? 'On' : 'Off'}
                  badgeColor={mirrorOn ? 'bg-emerald-500' : 'bg-slate-600'}
                  active={mirrorOn}
                  onClick={() => {
                    onToggleMirror?.();
                  }}
                />

                <ToolButton
                  id="camera_fit"
                  label="Camera Size"
                  icon={<CameraSizeGradIcon />}
                  badge={cameraFitMode === 'cover' ? 'Full Screen' : 'Letterbox'}
                  badgeColor={cameraFitMode === 'cover' ? 'bg-emerald-500' : 'bg-purple-500'}
                  active={cameraFitMode === 'cover'}
                  onClick={() => {
                    onToggleCameraFit?.();
                  }}
                />

                <ToolButton
                  id="share"
                  label="Share"
                  icon={<ShareGradIcon />}
                  onClick={() => {
                    onClose();
                    onShare?.();
                  }}
                />

                <ToolButton
                  id="invite"
                  label="Invite"
                  icon={<InviteGradIcon />}
                  onClick={() => {
                    onClose();
                    onInvite?.();
                  }}
                />

                <ToolButton
                  id="noise_reduction"
                  label="Noise Reduction"
                  icon={<NoiseGradIcon on={noiseReductionOn} />}
                  badge={noiseReductionOn ? 'On' : 'Off'}
                  badgeColor={noiseReductionOn ? 'bg-emerald-500' : 'bg-slate-600'}
                  active={noiseReductionOn}
                  onClick={() => {
                    onToggleNoiseReduction?.();
                  }}
                />
              </div>
            </div>

            {/* Section 3: Features Center */}
            <div>
              <span className="text-[11px] font-bold text-white/50 uppercase tracking-wider block mb-3">
                Features Center
              </span>
              <div className="grid grid-cols-4 gap-x-2 gap-y-4 items-start">
                <ToolButton
                  id="pk"
                  label="PK Battle"
                  icon={<PKGradIcon />}
                  badge="VS"
                  badgeColor="bg-gradient-to-r from-purple-600 to-pink-600"
                  onClick={() => {
                    onClose();
                    onOpenPK?.();
                  }}
                />

                <ToolButton
                  id="games"
                  label="Games"
                  icon={<GamesGradIcon />}
                  badge="HOT"
                  badgeColor="bg-gradient-to-r from-violet-600 to-fuchsia-600"
                  onClick={() => {
                    onClose();
                    if (onOpenGames) {
                      onOpenGames();
                    } else {
                      useLivePlayerStore.getState().setMinimized(true);
                      navigate('/games');
                    }
                  }}
                />

                <ToolButton
                  id="rank"
                  label="Rank"
                  icon={<RankGradIcon />}
                  onClick={() => {
                    onClose();
                    onOpenPKRank?.();
                  }}
                />

                <ToolButton
                  id="rewards"
                  label="Rewards"
                  icon={<CoinsGradIcon />}
                  badge="GIVE"
                  badgeColor="bg-amber-500"
                  onClick={() => {
                    onClose();
                    onOpenRewards?.();
                  }}
                />

                <ToolButton
                  id="store"
                  label="Store"
                  icon={<StoreGradIcon />}
                  onClick={() => {
                    onClose();
                    if (onOpenStore) onOpenStore();
                    else navigate('/diamonds');
                  }}
                />

                <ToolButton
                  id="bag"
                  label="Bag"
                  icon={<BagGradIcon />}
                  onClick={() => {
                    onClose();
                    if (onOpenBag) onOpenBag();
                    else navigate('/backpack');
                  }}
                />

                <ToolButton
                  id="gift_gallery"
                  label="Gift Gallery"
                  icon={<GalleryGradIcon />}
                  badge="TOP 3"
                  badgeColor="bg-cyan-500"
                  onClick={() => {
                    onClose();
                    onOpenGiftGallery?.();
                  }}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
