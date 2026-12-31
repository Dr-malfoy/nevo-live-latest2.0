import React from 'react';
import {
  PiXBold as X,
  PiPhonePlusFill as PhonePlus,
  PiVideoCameraFill as VideoSmall,
  PiPhoneDisconnectFill as PhoneHangup,
} from 'react-icons/pi';
import { MouthIcon, MouthOffIcon } from '../MouthIcons';
import { useUIStore, useLivePlayerStore } from '../../../stores';
import { usePkCallStore } from '../../../stores/pkCallStore';
import { useNavigate } from 'react-router-dom';
import type { LiveToolsSheetProps } from '../LiveToolsSheet';

export interface PKToolsSheetProps extends LiveToolsSheetProps {
  onEndPK?: () => void;
  pkCallStatus?: 'idle' | 'pending' | 'active';
  pkCallMicMuted?: boolean;
  onLeavePkCall?: () => void;
  onTogglePkCallMic?: () => void;
  activePkGuest?: { userId: string; userName: string; userAvatar: string; isMuted: boolean } | null;
  onKickPkGuest?: () => void;
  pendingPkCallRequests?: Array<{
    battleId: string;
    roomId: string;
    hostId: string;
    userId: string;
    userName: string;
    userAvatar: string;
  }>;
  onApprovePkCall?: (req: any) => void;
  onRejectPkCall?: (req: any) => void;
}

/* ── Sleek Multi-Tone Custom Gradient SVG Icons for PK Tools ── */

const PKMatchGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-vs" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
        <stop stopColor="#F472B6" />
        <stop offset="0.5" stopColor="#A855F7" />
        <stop offset="1" stopColor="#3B82F6" />
      </linearGradient>
    </defs>
    <rect x="2.5" y="4" width="19" height="16" rx="4" fill="url(#pk-vs)" />
    <path d="M12 4v16" stroke="#FDF4FF" strokeWidth="1.5" strokeDasharray="2 2" />
    <path d="M6.5 9.5l2 5 2-5M14.5 14.5c1 .4 2.3.1 2.5-.8.2-.9-.8-1.2-1.7-1.5-.8-.3-1.4-.6-1.2-1.4.2-.8 1.3-1.1 2.4-.7" stroke="#FFFFFF" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const EndPKGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-end" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FB7185" />
        <stop offset="1" stopColor="#E11D48" />
      </linearGradient>
    </defs>
    <circle cx="12" cy="12" r="9.5" fill="url(#pk-end)" />
    <path d="M9 9l6 6M15 9l-6 6" stroke="#FFF1F2" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

const LiveDataGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-data" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FDE047" />
        <stop offset="0.55" stopColor="#F59E0B" />
        <stop offset="1" stopColor="#EA580C" />
      </linearGradient>
    </defs>
    <path d="M12 2.5l2.85 5.77 6.37.93-4.61 4.49 1.09 6.35L12 17.04l-5.7 3 1.09-6.35L2.78 9.2l6.37-.93L12 2.5z" fill="url(#pk-data)" />
    <path d="M8.5 14.5v-2m3.5 2V10m3.5 4.5v-3.2" stroke="#1E1B2E" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

const VideoGradIcon = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-vid-on" x1="2" y1="5" x2="22" y2="19" gradientUnits="userSpaceOnUse">
        <stop stopColor="#34D399" />
        <stop offset="1" stopColor="#059669" />
      </linearGradient>
      <linearGradient id="pk-vid-off" x1="2" y1="5" x2="22" y2="19" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FB7185" />
        <stop offset="1" stopColor="#E11D48" />
      </linearGradient>
    </defs>
    <rect x="2.5" y="6" width="14" height="12" rx="3" fill={on ? 'url(#pk-vid-on)' : 'url(#pk-vid-off)'} />
    <path d="M17.5 9.5l4-2.2v9.4l-4-2.2V9.5z" fill={on ? '#6EE7B7' : '#FDA4AF'} />
    {!on && <path d="M4 4l16 16" stroke="#FFF1F2" strokeWidth="2.1" strokeLinecap="round" />}
  </svg>
);

const MicGradIcon = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-mic-on" x1="8" y1="2" x2="16" y2="18" gradientUnits="userSpaceOnUse">
        <stop stopColor="#34D399" />
        <stop offset="1" stopColor="#0D9488" />
      </linearGradient>
      <linearGradient id="pk-mic-off" x1="8" y1="2" x2="16" y2="18" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FB7185" />
        <stop offset="1" stopColor="#BE123C" />
      </linearGradient>
    </defs>
    <rect x="8.5" y="2.5" width="7" height="11.5" rx="3.5" fill={on ? 'url(#pk-mic-on)' : 'url(#pk-mic-off)'} />
    <path d="M5.5 11.2a6.5 6.5 0 0013 0M12 17.7V21m-3 0h6" stroke={on ? '#6EE7B7' : '#FDA4AF'} strokeWidth="2" strokeLinecap="round" />
    {!on && <path d="M4.5 4.5l15 15" stroke="#FFF1F2" strokeWidth="2.1" strokeLinecap="round" />}
  </svg>
);

const SwitchCamGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-swcam" x1="2" y1="4" x2="22" y2="20" gradientUnits="userSpaceOnUse">
        <stop stopColor="#67E8F9" />
        <stop offset="1" stopColor="#0891B2" />
      </linearGradient>
    </defs>
    <path d="M8.5 5l1.2-1.8A1.5 1.5 0 0110.95 2.5h2.1a1.5 1.5 0 011.25.7L15.5 5H19a2.5 2.5 0 012.5 2.5v10A2.5 2.5 0 0119 20H5a2.5 2.5 0 01-2.5-2.5v-10A2.5 2.5 0 015 5h3.5z" fill="url(#pk-swcam)" />
    <path d="M9 11.5a3.2 3.2 0 015.4-1.8m.6 2.8a3.2 3.2 0 01-5.4 1.8" stroke="#083344" strokeWidth="1.9" strokeLinecap="round" />
    <path d="M14.8 8.2v2.1h-2.1M9.2 15.8v-2.1h2.1" stroke="#083344" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const BeautyGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-beauty" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#E879F9" />
        <stop offset="1" stopColor="#9333EA" />
      </linearGradient>
    </defs>
    <path d="M15.8 3.6l4.6 4.6a1.4 1.4 0 010 2L9.2 21.4a1.4 1.4 0 01-2 0l-4.6-4.6a1.4 1.4 0 010-2L13.8 3.6a1.4 1.4 0 012 0z" fill="url(#pk-beauty)" />
    <path d="M12.5 6.9l4.6 4.6" stroke="#FAE8FF" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M6.5 3.5v3M5 5h3M19 15.5v3M17.5 17h3" stroke="#F0ABFC" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

const MirrorGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-mirror" x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
        <stop stopColor="#818CF8" />
        <stop offset="1" stopColor="#4F46E5" />
      </linearGradient>
    </defs>
    <path d="M12 3v18" stroke="#C7D2FE" strokeWidth="2" strokeLinecap="round" strokeDasharray="2.5 2.5" />
    <path d="M9.5 6.5L4 12l5.5 5.5V6.5z" fill="url(#pk-mirror)" />
    <path d="M14.5 6.5L20 12l-5.5 5.5V6.5z" fill="#A5B4FC" fillOpacity="0.65" stroke="#818CF8" strokeWidth="1.4" />
  </svg>
);

const NoiseGradIcon = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-noise" x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
        <stop stopColor="#2DD4BF" />
        <stop offset="1" stopColor="#0284C7" />
      </linearGradient>
    </defs>
    <path d="M4 13v-2m4 4V9m4 8V7m4 7v-4m4 3v-2" stroke={on ? 'url(#pk-noise)' : '#94A3B8'} strokeWidth="2.4" strokeLinecap="round" />
    {!on && <path d="M4 4l16 16" stroke="#FB7185" strokeWidth="2" strokeLinecap="round" />}
  </svg>
);

const CameraSizeGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-camsize" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#38BDF8" />
        <stop offset="1" stopColor="#6366F1" />
      </linearGradient>
    </defs>
    <rect x="3" y="4.5" width="18" height="15" rx="3" stroke="url(#pk-camsize)" strokeWidth="2" />
    <path d="M7.5 10V7.5H10M16.5 10V7.5H14M7.5 14v2.5H10M16.5 14v2.5H14" stroke="#E0E7FF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const MessageGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-msg" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#60A5FA" />
        <stop offset="1" stopColor="#2563EB" />
      </linearGradient>
    </defs>
    <path d="M12 3C6.75 3 2.5 6.72 2.5 11.3c0 2.48 1.24 4.71 3.22 6.23-.24 1.38-.92 2.66-1.92 3.47 1.75-.08 3.45-.68 4.74-1.64 1.08.3 2.24.46 3.46.46 5.25 0 9.5-3.72 9.5-8.52C21.5 6.72 17.25 3 12 3z" fill="url(#pk-msg)" />
    <circle cx="8.5" cy="11.2" r="1.15" fill="#EFF6FF" />
    <circle cx="12" cy="11.2" r="1.15" fill="#EFF6FF" />
    <circle cx="15.5" cy="11.2" r="1.15" fill="#EFF6FF" />
  </svg>
);

const ShareGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-share" x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#38BDF8" />
        <stop offset="1" stopColor="#0EA5E9" />
      </linearGradient>
    </defs>
    <circle cx="17.5" cy="5.5" r="2.8" fill="url(#pk-share)" />
    <circle cx="6.5" cy="12" r="2.8" fill="url(#pk-share)" />
    <circle cx="17.5" cy="18.5" r="2.8" fill="url(#pk-share)" />
    <path d="M9 10.6l6-3.6M9 13.4l6 3.6" stroke="#BAE6FD" strokeWidth="1.9" strokeLinecap="round" />
  </svg>
);

const InviteGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-invite" x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
        <stop stopColor="#F472B6" />
        <stop offset="1" stopColor="#DB2777" />
      </linearGradient>
    </defs>
    <circle cx="9.5" cy="8" r="3.5" fill="url(#pk-invite)" />
    <path d="M3.5 19c0-3.1 2.7-5 6-5s6 1.9 6 5" fill="url(#pk-invite)" />
    <path d="M18.5 8.5v5M16 11h5" stroke="#FBCFE8" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

const WishStarGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-wish" x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FEF08A" />
        <stop offset="0.5" stopColor="#FBBF24" />
        <stop offset="1" stopColor="#F59E0B" />
      </linearGradient>
    </defs>
    <path d="M12 2.5l2.7 5.5 6.05.88-4.38 4.27 1.03 6.03L12 16.33l-5.4 2.85 1.03-6.03L3.25 8.88l6.05-.88L12 2.5z" fill="url(#pk-wish)" />
  </svg>
);

const GamesGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-games" x1="2" y1="5" x2="22" y2="19" gradientUnits="userSpaceOnUse">
        <stop stopColor="#A78BFA" />
        <stop offset="1" stopColor="#7C3AED" />
      </linearGradient>
    </defs>
    <rect x="2.5" y="6.5" width="19" height="11" rx="5.5" fill="url(#pk-games)" />
    <path d="M7.5 10v4M5.5 12h4" stroke="#EDE9FE" strokeWidth="1.9" strokeLinecap="round" />
    <circle cx="15.5" cy="10.8" r="1.1" fill="#FDE047" />
    <circle cx="17.8" cy="13.2" r="1.1" fill="#34D399" />
  </svg>
);

const RankGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-rank" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FBBF24" />
        <stop offset="1" stopColor="#D97706" />
      </linearGradient>
    </defs>
    <path d="M7 4h10v5a5 5 0 01-10 0V4z" fill="url(#pk-rank)" />
    <path d="M7 6H4.5a1.5 1.5 0 00-1.5 1.5v1A2.5 2.5 0 005.5 11H7M17 6h2.5A1.5 1.5 0 0121 7.5v1a2.5 2.5 0 01-2.5 2.5H17" stroke="#FDE68A" strokeWidth="1.6" />
    <path d="M12 14v4M8.5 20h7" stroke="#FCD34D" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

const RewardsGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-rew" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FDE047" />
        <stop offset="1" stopColor="#EA580C" />
      </linearGradient>
    </defs>
    <circle cx="12" cy="12" r="9" fill="url(#pk-rew)" />
    <path d="M12 7v10M9.5 10c0-1.1 1.1-1.8 2.5-1.8s2.5.7 2.5 1.8c0 1.2-1.2 1.6-2.5 1.9-1.3.3-2.5.7-2.5 1.9 0 1.1 1.1 1.9 2.5 1.9s2.5-.8 2.5-1.9" stroke="#431407" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

const StoreGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-store" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FB7185" />
        <stop offset="1" stopColor="#E11D48" />
      </linearGradient>
    </defs>
    <path d="M4 9.5l1.5-5h13l1.5 5H4z" fill="#FDA4AF" />
    <rect x="4" y="9.5" width="16" height="10" rx="2.5" fill="url(#pk-store)" />
    <path d="M9.5 19.5V14h5v5.5" fill="#FFF1F2" />
  </svg>
);

const BagGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-bag" x1="4" y1="4" x2="20" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#F59E0B" />
        <stop offset="1" stopColor="#B45309" />
      </linearGradient>
    </defs>
    <path d="M8.5 8V6.5a3.5 3.5 0 017 0V8" stroke="#FDE68A" strokeWidth="2" strokeLinecap="round" />
    <rect x="4.5" y="8" width="15" height="12" rx="3" fill="url(#pk-bag)" />
    <circle cx="12" cy="13.5" r="1.5" fill="#FEF3C7" />
  </svg>
);

const GalleryGradIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none">
    <defs>
      <linearGradient id="pk-gal" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#22D3EE" />
        <stop offset="1" stopColor="#2563EB" />
      </linearGradient>
    </defs>
    <rect x="3" y="8.5" width="18" height="11.5" rx="2.5" fill="url(#pk-gal)" />
    <path d="M3 8.5h18v3H3v-3z" fill="#67E8F9" />
    <path d="M12 4.5v15.5" stroke="#EFF6FF" strokeWidth="2" />
    <path d="M12 8.5C9.5 8.5 8 7 8 5.5S9.5 3.5 12 6c2.5-2.5 4-2 4-.5s-1.5 3-4 3z" fill="#A5F3FC" />
  </svg>
);

interface PKToolButtonProps {
  label: string;
  icon: React.ReactNode;
  badge?: string;
  badgeColor?: string;
  active?: boolean;
  onClick: () => void;
}

const PKToolButton: React.FC<PKToolButtonProps> = ({
  label,
  icon,
  badge,
  badgeColor,
  active,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex flex-col items-center gap-1 active:scale-95 transition-all text-center select-none w-full min-w-0 group"
  >
    <div
      className={`relative w-11 h-11 rounded-2xl flex items-center justify-center transition-all backdrop-blur-md ${
        active === false
          ? 'bg-red-500/15 border border-red-500/40 text-red-400 shadow-[0_0_12px_rgba(244,63,94,0.16)]'
          : active === true
          ? 'bg-emerald-500/10 border border-emerald-500/40 text-emerald-400 shadow-[0_0_14px_rgba(16,185,129,0.2)]'
          : 'bg-white/[0.08] group-hover:bg-white/[0.14] border border-white/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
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
    <span className="text-[11px] leading-tight font-medium text-center text-white/90 w-full px-0.5 break-words">
      {label}
    </span>
  </button>
);

export const PKToolsSheet: React.FC<PKToolsSheetProps> = ({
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
  onEndPK,
  pkCallStatus = 'idle',
  pkCallMicMuted = false,
  onLeavePkCall,
  onTogglePkCallMic,
  activePkGuest = null,
  onKickPkGuest,
  pendingPkCallRequests = [],
  onApprovePkCall,
  onRejectPkCall,
}) => {
  const showToast = useUIStore((s) => s.showToast);
  const navigate = useNavigate();
  const pkCallBridge = usePkCallStore();
  const effectivePkCallStatus = pkCallStatus !== 'idle' ? pkCallStatus : pkCallBridge.pkCallStatus;
  const effectivePkCallMicMuted = pkCallMicMuted || pkCallBridge.pkCallMicMuted;
  const effectiveOnLeavePkCall = onLeavePkCall || pkCallBridge.onLeavePkCall;
  const effectiveOnTogglePkCallMic = onTogglePkCallMic || pkCallBridge.onTogglePkCallMic;
  const effectiveActivePkGuest = activePkGuest || pkCallBridge.activePkGuest;
  const effectiveOnKickPkGuest = onKickPkGuest || pkCallBridge.onKickPkGuest;
  const effectivePendingPkCallRequests =
    pendingPkCallRequests.length > 0 ? pendingPkCallRequests : pkCallBridge.pendingPkCallRequests;
  const effectiveOnApprovePkCall = onApprovePkCall || pkCallBridge.onApprovePkCall;
  const effectiveOnRejectPkCall = onRejectPkCall || pkCallBridge.onRejectPkCall;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center pointer-events-auto">
      {/* Subtle Backdrop */}
      <div
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px] animate-fade-in"
        onClick={onClose}
      />

      {/* PK Tools Sheet Container: 50% Transparent, Zero Border Radius, Reduced Height (max-h-[58vh]) */}
      <div className="relative w-full max-w-lg bg-[#0f0a1a]/50 backdrop-blur-md border-t border-white/15 rounded-none flex flex-col max-h-[58vh] shadow-2xl animate-slide-up text-white overflow-hidden">
        {/* Compact Drag Indicator */}
        <div className="w-full flex justify-center pt-1.5 pb-0.5 shrink-0">
          <div className="w-9 h-1 rounded-full bg-white/25" />
        </div>

        {/* Compact Header */}
        <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-fuchsia-400 animate-pulse shadow-[0_0_8px_rgba(232,121,249,0.9)]" />
            <h3 className="text-[14px] font-bold text-white tracking-wide">
              {isHost ? 'PK Tools & Controls' : 'PK Basic Tools'}
            </h3>
            <span className="px-1.5 py-0.5 rounded-full bg-gradient-to-r from-fuchsia-500/30 to-indigo-500/30 border border-fuchsia-400/30 text-[9px] font-extrabold tracking-wider text-fuchsia-200 uppercase">
              LIVE PK
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 transition-colors flex items-center justify-center text-white/80 hover:text-white active:scale-95"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {!isHost ? (
          <div className="flex-1 overflow-y-auto overscroll-contain px-3.5 py-2.5 pb-5 pb-safe">
            {effectivePkCallStatus === 'active' && effectiveOnLeavePkCall && (
              <div className="mb-3 flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-950/40 p-2.5">
                <button
                  type="button"
                  onClick={() => {
                    effectiveOnLeavePkCall();
                    onClose();
                  }}
                  className="flex-1 flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-rose-600 to-red-600 py-2 px-3 text-xs font-bold text-white shadow-md active:scale-95 transition"
                >
                  <PhoneHangup className="w-4 h-4" />
                  Close Call
                </button>
                {effectiveOnTogglePkCallMic && (
                  <button
                    type="button"
                    onClick={effectiveOnTogglePkCallMic}
                    className={`px-3 py-2 rounded-lg border text-xs font-bold active:scale-95 transition ${
                      effectivePkCallMicMuted
                        ? 'bg-red-500/20 border-red-400/50 text-red-200'
                        : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    }`}
                  >
                    {effectivePkCallMicMuted ? 'Mic Off' : 'Mic On'}
                  </button>
                )}
              </div>
            )}
            <div className="grid grid-cols-4 gap-x-2 gap-y-2.5 items-start">
              {(onToggleMic || onRequestMic) && (
                <PKToolButton
                  label={isSpeaker ? (micOn ? 'Mic On' : 'Mic Off') : micRequestPending ? 'Requested' : 'Join Mic'}
                  icon={<MicGradIcon on={isSpeaker ? micOn : true} />}
                  badge={isSpeaker ? (micOn ? 'ON' : 'OFF') : micRequestPending ? 'WAIT' : undefined}
                  badgeColor={isSpeaker ? (micOn ? 'bg-emerald-500' : 'bg-rose-500') : 'bg-amber-500'}
                  active={isSpeaker ? micOn : micRequestPending ? true : undefined}
                  onClick={() => {
                    if (isSpeaker && onToggleMic) onToggleMic();
                    else if (onRequestMic) {
                      onClose();
                      onRequestMic();
                    }
                  }}
                />
              )}

              {isSpeaker && (onToggleCamera || onRequestCamera) && (
                <PKToolButton
                  label={cameraApproved ? (cameraOn ? 'Cam On' : 'Cam Off') : cameraRequestPending ? 'Cam Wait' : 'Join Cam'}
                  icon={<VideoGradIcon on={cameraApproved ? cameraOn : true} />}
                  badge={cameraApproved ? (cameraOn ? 'ON' : 'OFF') : cameraRequestPending ? 'WAIT' : 'CAM'}
                  badgeColor={cameraApproved ? (cameraOn ? 'bg-emerald-500' : 'bg-rose-500') : cameraRequestPending ? 'bg-amber-500' : 'bg-cyan-500'}
                  active={cameraApproved ? cameraOn : cameraRequestPending ? true : undefined}
                  onClick={() => {
                    if (cameraApproved) onToggleCamera?.();
                    else {
                      onClose();
                      onRequestCamera?.();
                    }
                  }}
                />
              )}

              <PKToolButton
                label="Message"
                icon={<MessageGradIcon />}
                badge="NEW"
                badgeColor="bg-rose-500"
                onClick={() => {
                  onClose();
                  onOpenMessenger?.();
                }}
              />

              <PKToolButton
                label="Share"
                icon={<ShareGradIcon />}
                onClick={() => {
                  onClose();
                  onShare?.();
                }}
              />

              <PKToolButton
                label="Invite"
                icon={<InviteGradIcon />}
                onClick={() => {
                  onClose();
                  onInvite?.();
                }}
              />

              <PKToolButton
                label="Games"
                icon={<GamesGradIcon />}
                badge="HOT"
                badgeColor="bg-gradient-to-r from-violet-600 to-fuchsia-600"
                onClick={() => {
                  onClose();
                  if (onOpenGames) onOpenGames();
                  else {
                    useLivePlayerStore.getState().setMinimized(true);
                    navigate('/games');
                  }
                }}
              />

              <PKToolButton
                label="PK Rank"
                icon={<RankGradIcon />}
                onClick={() => {
                  onClose();
                  onOpenPKRank?.();
                }}
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto overscroll-contain px-3.5 py-2.5 pb-5 pb-safe space-y-3.5">
            {/* Section 1: PK & Camera Controls */}
            <div>
              <span className="text-[10px] font-bold text-white/55 uppercase tracking-wider block mb-2">
                PK & Media Controls
              </span>
              <div className="grid grid-cols-4 gap-x-2 gap-y-2.5 items-start">
                {videoEnabled && onToggleCamera && (
                  <PKToolButton
                    label="Video"
                    icon={<VideoGradIcon on={cameraOn} />}
                    badge={cameraOn ? 'On' : 'Off'}
                    badgeColor={cameraOn ? 'bg-emerald-500' : 'bg-rose-500'}
                    active={cameraOn}
                    onClick={() => onToggleCamera()}
                  />
                )}

                {onToggleMic && (
                  <PKToolButton
                    label={micOn ? 'Mic ON' : 'Mic OFF'}
                    icon={<MicGradIcon on={micOn} />}
                    badge={micOn ? 'ON' : 'OFF'}
                    badgeColor={micOn ? 'bg-emerald-500' : 'bg-rose-500'}
                    active={micOn}
                    onClick={() => onToggleMic()}
                  />
                )}

                {videoEnabled && onSwitchCamera && (
                  <PKToolButton
                    label="Switch Cam"
                    icon={<SwitchCamGradIcon />}
                    onClick={() => {
                      onSwitchCamera();
                      showToast('Camera switched', 'info');
                    }}
                  />
                )}

                <PKToolButton
                  label="Beauty"
                  icon={<BeautyGradIcon />}
                  badge="PRO"
                  badgeColor="bg-gradient-to-r from-purple-500 to-pink-500"
                  onClick={() => {
                    onClose();
                    onOpenBeauty?.();
                  }}
                />

                <PKToolButton
                  label="Mirror"
                  icon={<MirrorGradIcon />}
                  badge={mirrorOn ? 'On' : 'Off'}
                  badgeColor={mirrorOn ? 'bg-emerald-500' : 'bg-slate-600'}
                  active={mirrorOn}
                  onClick={() => onToggleMirror?.()}
                />

                <PKToolButton
                  label="Noise Cut"
                  icon={<NoiseGradIcon on={noiseReductionOn} />}
                  badge={noiseReductionOn ? 'On' : 'Off'}
                  badgeColor={noiseReductionOn ? 'bg-emerald-500' : 'bg-slate-600'}
                  active={noiseReductionOn}
                  onClick={() => onToggleNoiseReduction?.()}
                />

                <PKToolButton
                  label="Cam Size"
                  icon={<CameraSizeGradIcon />}
                  badge={cameraFitMode === 'cover' ? 'Full' : 'Fit'}
                  badgeColor={cameraFitMode === 'cover' ? 'bg-emerald-500' : 'bg-purple-500'}
                  active={cameraFitMode === 'cover'}
                  onClick={() => onToggleCameraFit?.()}
                />

                <PKToolButton
                  label="Live Data"
                  icon={<LiveDataGradIcon />}
                  badge="HOT"
                  badgeColor="bg-amber-500"
                  onClick={() => {
                    onClose();
                    onOpenLiveData?.();
                  }}
                />
              </div>
            </div>

            {/* Compact Co-Speakers & Mic Requests Manager */}
            <div className="bg-white/[0.06] border border-white/15 rounded-xl p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold text-white/80 uppercase tracking-wider flex items-center gap-1.5 min-w-0">
                  <MouthIcon className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                  <span className="truncate">Co-Speakers ({speakers?.length || 0})</span>
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onOpenInviteCall && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenInviteCall();
                      }}
                      className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-fuchsia-500 to-purple-600 text-white text-[10px] font-bold flex items-center gap-1 shadow-sm active:scale-95 transition-all"
                    >
                      <PhonePlus className="w-3 h-3" />
                      Invite
                    </button>
                  )}
                  {speakers && speakers.length > 0 && (
                    <span className="text-[9px] text-emerald-300 font-bold bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-500/30">
                      Live
                    </span>
                  )}
                </div>
              </div>

              {effectivePendingPkCallRequests.length > 0 && effectiveOnApprovePkCall && effectiveOnRejectPkCall && (
                <div className="space-y-1.5">
                  {effectivePendingPkCallRequests.map((req) => (
                    <div
                      key={req.userId}
                      className="bg-emerald-950/60 border border-emerald-500/40 rounded-lg p-2 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-full overflow-hidden bg-black/40 border border-emerald-400 shrink-0">
                          {req.userAvatar ? (
                            <img src={req.userAvatar} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center font-bold text-xs text-white">
                              {req.userName?.charAt(0)}
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{req.userName}</p>
                          <p className="text-[10px] text-emerald-300">Requested PK voice call</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => effectiveOnApprovePkCall(req)}
                          className="px-2 py-1 rounded-md bg-emerald-600 text-white text-[10px] font-bold"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => effectiveOnRejectPkCall(req)}
                          className="px-2 py-1 rounded-md bg-white/10 text-white/75 text-[10px] font-bold"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {effectiveActivePkGuest && (
                <div className="flex items-center justify-between p-1.5 rounded-lg bg-emerald-950/40 border border-emerald-400/35">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-6 h-6 rounded-full overflow-hidden bg-black/50 border border-emerald-400 shrink-0">
                      {effectiveActivePkGuest.userAvatar ? (
                        <img src={effectiveActivePkGuest.userAvatar} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[10px] font-bold text-emerald-200">
                          {effectiveActivePkGuest.userName?.charAt(0)}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] font-bold text-white truncate block">{effectiveActivePkGuest.userName}</span>
                      <span className="text-[9px] text-emerald-300">PK Call Guest</span>
                    </div>
                  </div>
                  {effectiveOnKickPkGuest && (
                    <button
                      type="button"
                      onClick={() => {
                        effectiveOnKickPkGuest();
                        onClose();
                      }}
                      className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold shrink-0"
                    >
                      Kick from Call
                    </button>
                  )}
                </div>
              )}

              {pendingMicRequester && onAcceptMicRequest && onDeclineMicRequest && (
                <div className="bg-pink-950/60 border border-pink-500/40 rounded-lg p-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-full overflow-hidden bg-black/40 border border-pink-400 shrink-0">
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
                      <p className="text-[10px] text-pink-300">Requested mic</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onAcceptMicRequest(pendingMicRequester)}
                      className="px-2 py-1 rounded-md bg-pink-600 text-white text-[10px] font-bold"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeclineMicRequest(pendingMicRequester)}
                      className="px-2 py-1 rounded-md bg-white/10 text-white/75 text-[10px] font-bold"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              )}

              {pendingCameraRequester && onAcceptCameraRequest && onDeclineCameraRequest && (
                <div className="bg-cyan-950/60 border border-cyan-500/40 rounded-lg p-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-full overflow-hidden bg-black/40 border border-cyan-400 shrink-0">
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
                      <p className="text-[10px] text-cyan-300">Requested camera</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onAcceptCameraRequest(pendingCameraRequester)}
                      className="px-2 py-1 rounded-md bg-cyan-600 text-white text-[10px] font-bold"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeclineCameraRequest(pendingCameraRequester)}
                      className="px-2 py-1 rounded-md bg-white/10 text-white/75 text-[10px] font-bold"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              )}

              {speakers && speakers.length > 0 ? (
                <div className="space-y-1">
                  {speakers.map((sp) => (
                    <div
                      key={sp.userId}
                      className="flex items-center justify-between p-1.5 rounded-lg bg-black/35 border border-white/10"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-6 h-6 rounded-full overflow-hidden bg-black/50 border border-purple-400 shrink-0">
                          {sp.avatar ? (
                            <img src={sp.avatar} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[10px] font-bold text-purple-200">
                              {sp.nickname?.charAt(0)}
                            </div>
                          )}
                        </div>
                        <span className="text-[11px] font-bold text-white truncate">{sp.nickname}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {sp.cameraOn && onToggleSpeakerCamera && (
                          <button
                            type="button"
                            onClick={() => onToggleSpeakerCamera(sp.userId, false)}
                            className="p-1 rounded-md border bg-cyan-500/20 text-cyan-300 border-cyan-500/40"
                            title="Turn Off Camera"
                          >
                            <VideoSmall className="w-3 h-3" />
                          </button>
                        )}
                        {onMuteSpeaker && (
                          <button
                            type="button"
                            onClick={() => onMuteSpeaker(sp.userId, !sp.isMuted)}
                            className={`p-1 rounded-md border ${
                              sp.isMuted
                                ? 'bg-red-500/20 text-red-300 border-red-500/40'
                                : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            }`}
                            title={sp.isMuted ? 'Unmute Speaker' : 'Mute Speaker'}
                          >
                            {sp.isMuted ? <MouthOffIcon className="w-3 h-3" /> : <MouthIcon className="w-3 h-3" />}
                          </button>
                        )}
                        {onKickSpeaker && (
                          <button
                            type="button"
                            onClick={() => onKickSpeaker(sp.userId)}
                            className="p-1 rounded-md bg-white/10 hover:bg-red-600/30 text-white/70 hover:text-red-200 border border-white/10"
                            title="Remove from Mic"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                !pendingMicRequester && !pendingCameraRequester && (
                  <p className="text-[10px] text-white/50 italic">
                    No active co-speakers. Tap Invite to add guests.
                  </p>
                )
              )}
            </div>

            {/* Section 2: PK Actions & Features */}
            <div>
              <span className="text-[10px] font-bold text-white/55 uppercase tracking-wider block mb-2">
                PK Actions & Features
              </span>
              <div className="grid grid-cols-4 gap-x-2 gap-y-2.5 items-start">
                <PKToolButton
                  label="PK Match"
                  icon={<PKMatchGradIcon />}
                  badge="VS"
                  badgeColor="bg-gradient-to-r from-purple-600 to-pink-600"
                  onClick={() => {
                    onClose();
                    onOpenPK?.();
                  }}
                />

                {onEndPK && (
                  <PKToolButton
                    label="End PK"
                    icon={<EndPKGradIcon />}
                    active={false}
                    onClick={() => {
                      onClose();
                      onEndPK();
                    }}
                  />
                )}

                <PKToolButton
                  label="PK Rank"
                  icon={<RankGradIcon />}
                  onClick={() => {
                    onClose();
                    onOpenPKRank?.();
                  }}
                />

                <PKToolButton
                  label="Message"
                  icon={<MessageGradIcon />}
                  badge="NEW"
                  badgeColor="bg-rose-500"
                  onClick={() => {
                    onClose();
                    onOpenMessenger?.();
                  }}
                />

                <PKToolButton
                  label="Share"
                  icon={<ShareGradIcon />}
                  onClick={() => {
                    onClose();
                    onShare?.();
                  }}
                />

                <PKToolButton
                  label="Invite"
                  icon={<InviteGradIcon />}
                  onClick={() => {
                    onClose();
                    onInvite?.();
                  }}
                />

                {onOpenMakeAWish && (
                  <PKToolButton
                    label="Wish"
                    icon={<WishStarGradIcon />}
                    onClick={() => {
                      onClose();
                      onOpenMakeAWish();
                    }}
                  />
                )}

                <PKToolButton
                  label="Games"
                  icon={<GamesGradIcon />}
                  badge="HOT"
                  badgeColor="bg-gradient-to-r from-violet-600 to-fuchsia-600"
                  onClick={() => {
                    onClose();
                    if (onOpenGames) onOpenGames();
                    else {
                      useLivePlayerStore.getState().setMinimized(true);
                      navigate('/games');
                    }
                  }}
                />

                <PKToolButton
                  label="Rewards"
                  icon={<RewardsGradIcon />}
                  badge="GIVE"
                  badgeColor="bg-amber-500"
                  onClick={() => {
                    onClose();
                    onOpenRewards?.();
                  }}
                />

                <PKToolButton
                  label="Store"
                  icon={<StoreGradIcon />}
                  onClick={() => {
                    onClose();
                    if (onOpenStore) onOpenStore();
                    else navigate('/diamonds');
                  }}
                />

                <PKToolButton
                  label="Bag"
                  icon={<BagGradIcon />}
                  onClick={() => {
                    onClose();
                    if (onOpenBag) onOpenBag();
                    else navigate('/backpack');
                  }}
                />

                <PKToolButton
                  label="Gallery"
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
