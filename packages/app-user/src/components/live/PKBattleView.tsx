import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PiFlameFill as Flame,
  PiXBold as X,
  PiGearSixFill as SettingsIcon,
  PiCaretLeftBold as CaretLeft,
  PiGiftFill as GiftIcon,
  PiHeartFill as Heart,
  PiPaperPlaneRightFill as SendIcon,
  PiShareNetworkFill as ShareIcon,
  PiTrophyFill as Trophy,
  PiCrownFill as Crown,
  PiCheckBold as Check,
  PiLightningFill as Lightning,
  PiUsersFill as UsersIcon,
  PiTimerFill as TimerIcon,
  PiMicrophoneFill as Mic,
  PiMicrophoneSlashFill as MicOff,
  PiVideoCameraFill as Video,
  PiVideoCameraSlashFill as VideoOff,
  PiArrowsClockwiseBold as SwitchCameraIcon,
  PiSlidersBold as Sliders,
  PiMagicWandFill as Wand2,
  PiSpeakerHighFill as SpeakerOn,
  PiSpeakerSlashFill as SpeakerOff,
  PiSwordBold as Swords,
  PiSparkleFill as Sparkle,
  PiTrendUpBold as TrendUp,
  PiArrowsOutBold as MaximizeIcon,
  PiPhonePlusFill as PhonePlus,
  PiPlusBold as PlusIcon,
} from 'react-icons/pi';
import AgoraRTC from 'agora-rtc-sdk-ng';
import { getMediaUrl } from '../../lib/media';
import { MicRequestBanner } from './MicRequestBanner';
import { GiftPopupStack } from '../room-overlay/GiftPopupStack';
import { RoomChatPanel, type GlobalFeedMessage, type RoomSystemMessage } from '../room-overlay/RoomChatPanel';
import { WomenHostMissionWidget } from '../room-overlay/WomenHostMissionWidget';
import { MakeAWishModal } from '../room-overlay/MakeAWishModal';
import { roomOverlayApi, type RoomWishState } from '../../api/roomOverlay.api';
import { useNavigate } from 'react-router-dom';
import { useUIStore, useBeautyStore, useLivePlayerStore, useAuthStore } from '../../stores';
import { usePkCallStore } from '../../stores/pkCallStore';
import type { LiveHost, RoomMessage } from './types';
import { selectPkPerspective, type PkPerspective } from './pk/perspective';
import { PKDebugOverlay, type PkDebugCollector } from './pk/PKDebugOverlay';
import { PKTopBar } from './pk/PKTopBar';
import { PKScoreBar } from './pk/PKScoreBar';
import { PKSupporters } from './pk/PKSupporters';
import { PKEventCard } from './pk/PKEventCard';
import { PKBottomBar } from './pk/PKBottomBar';
import { PKCoGuestPanel } from './pk/PKCoGuestPanel';
import { pkApi } from '../../api/pk.api';

const AGORA_APP_ID = import.meta.env.VITE_AGORA_APP_ID || '920b9d6ba006455f84f6a7106ea67a98';
// 1x1 transparent GIF prevents Android WebView from ever showing its default grey "video pause" / play placeholder icon
const TRANSPARENT_VIDEO_POSTER = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** Creates an animated 30fps canvas stream as fallback when camera hardware is absent or occupied */
function createLiveCanvasStream(title: string): MediaStream {
  if (typeof document === 'undefined') return new MediaStream();
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 1280;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new MediaStream();

  let hue = 260;
  let angle = 0;
  let animId: number;

  const draw = () => {
    angle += 0.05;
    hue = (hue + 0.4) % 360;

    // Vibrant Live Gradient
    const grad = ctx.createLinearGradient(0, 0, 720, 1280);
    grad.addColorStop(0, `hsl(${hue}, 80%, 14%)`);
    grad.addColorStop(0.5, '#0b0616');
    grad.addColorStop(1, `hsl(${(hue + 60) % 360}, 80%, 10%)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 720, 1280);

    // Glowing pulsing outer ring
    const pulse = 135 + Math.sin(angle) * 18;
    ctx.beginPath();
    ctx.arc(360, 480, pulse, 0, Math.PI * 2);
    ctx.fillStyle = `hsla(${hue}, 85%, 60%, 0.22)`;
    ctx.fill();

    // Center circular avatar container
    ctx.beginPath();
    ctx.arc(360, 480, 105, 0, Math.PI * 2);
    ctx.fillStyle = `hsl(${hue}, 70%, 40%)`;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    // Host initial monogram
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 85px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((title || 'Host').charAt(0).toUpperCase(), 360, 480);

    // Equalizer voice bars
    const barCount = 7;
    const barWidth = 14;
    const gap = 10;
    const startX = 360 - ((barCount * (barWidth + gap)) / 2);
    for (let i = 0; i < barCount; i++) {
      const h = 25 + Math.abs(Math.sin(angle * 2.2 + i * 0.8)) * 55;
      const x = startX + i * (barWidth + gap);
      const y = 650 - h / 2;
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      if ((ctx as any).roundRect) {
        (ctx as any).roundRect(x, y, barWidth, h, 6);
      } else {
        ctx.rect(x, y, barWidth, h);
      }
      ctx.fill();
    }

    // Host Name
    ctx.font = 'bold 38px sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(title || 'Host', 360, 750);

    // Live Status
    ctx.font = 'bold 22px sans-serif';
    ctx.fillStyle = '#f43f5e';
    ctx.fillText('ÃƒÂ°Ã…Â¸Ã¢â‚¬ÂÃ‚Â´ LIVE IN BATTLE', 360, 800);

    animId = requestAnimationFrame(draw);
  };

  animId = requestAnimationFrame(draw);
  const stream: MediaStream = (canvas as any).captureStream
    ? (canvas as any).captureStream(30)
    : (canvas as any).mozCaptureStream(30);

  (stream as any)._stopCanvas = () => cancelAnimationFrame(animId);
  return stream;
}

/** Renders gift icon as image when URL/path is provided, or as emoji/icon */
function renderGiftIcon(iconStr?: string) {
  if (!iconStr) return <span className="text-sm shrink-0">ÃƒÂ°Ã…Â¸Ã…Â½Ã‚Â</span>;
  const isImage =
    iconStr.startsWith('http://') ||
    iconStr.startsWith('https://') ||
    iconStr.startsWith('/') ||
    iconStr.startsWith('data:') ||
    iconStr.includes('/') ||
    iconStr.includes('\\') ||
    /\.(png|jpe?g|webp|gif|svg|avif)/i.test(iconStr);

  if (isImage) {
    return (
      <img
        src={getMediaUrl(iconStr)}
        alt="Gift"
        className="w-5 h-5 object-contain shrink-0 rounded"
        onError={(e) => {
          const parent = e.currentTarget.parentElement;
          if (parent) {
            e.currentTarget.style.display = 'none';
            const fallback = document.createElement('span');
            fallback.className = 'text-sm shrink-0';
            fallback.textContent = 'ÃƒÂ°Ã…Â¸Ã…Â½Ã‚Â';
            parent.appendChild(fallback);
          }
        }}
      />
    );
  }
  return <span className="text-sm shrink-0">{iconStr}</span>;
}

/** Stable memoized mount container so score/timer/viewer updates never remount or re-reconcile video DOM nodes */
const PKVideoMount = React.memo(({ id }: { id: string }) => (
  <div
    id={id}
    style={{ transform: 'translateZ(0)', backfaceVisibility: 'hidden' }}
    className="absolute inset-0 w-full h-full overflow-hidden [&_video]:!w-full [&_video]:!h-full [&_video]:!object-cover [&_video]:!block [&_video]:!opacity-100 [&_video]:pointer-events-none [&_.agora_video_player]:!w-full [&_.agora_video_player]:!h-full [&_.agora_video_player]:!block [&_.agora_video_player]:!bg-transparent [&_[id^='agora-video-player-']]:!bg-transparent [&_div]:!w-full [&_div]:!h-full z-[1]"
  />
));

/** Module-level async mutex so consecutive PK/Live sessions never overlap join() with previous leave() */
let pkRtcMutexChain: Promise<void> = Promise.resolve();
function serializePkRtcOp<T>(fn: () => Promise<T>): Promise<T> {
  const next = pkRtcMutexChain.then(fn, fn);
  pkRtcMutexChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

/** Wait until a PK video slot container is mounted in DOM with non-zero dimensions (Capacitor/WebView safe) */
async function waitForMountedNonZeroContainer(
  containerId: string,
  isAborted: () => boolean,
  maxWaitMs = 1500
): Promise<HTMLElement | null> {
  const start = Date.now();
  while (!isAborted()) {
    const el = document.getElementById(containerId);
    if (el && el.isConnected && el.offsetWidth > 0 && el.offsetHeight > 0) {
      return el;
    }
    if (Date.now() - start >= maxWaitMs) {
      return el;
    }
    await new Promise((r) => setTimeout(r, 60));
  }
  return null;
}

/** Ensure Agora-injected <video> has real painted frames (videoWidth > 0) before hiding avatar fallback */
function waitForLiveVideoFrame(
  container: HTMLElement,
  onLive: () => void,
  isAborted: () => boolean
) {
  let done = false;
  let attempts = 0;
  let pollId: any = null;

  const configureAndCheck = (): boolean => {
    if (isAborted() || done || !container.isConnected) return true;
    const videos = container.querySelectorAll('video');
    let hasLiveFrame = false;
    videos.forEach((v) => {
      v.muted = true;
      v.defaultMuted = true;
      v.playsInline = true;
      v.controls = false;
      v.disablePictureInPicture = true;
      (v as any).disableRemotePlayback = true;
      v.setAttribute('playsinline', 'true');
      v.setAttribute('webkit-playsinline', 'true');
      v.setAttribute('autoplay', 'true');
      v.style.width = '100%';
      v.style.height = '100%';
      v.style.objectFit = 'cover';
      v.style.display = 'block';
      v.style.opacity = '1';
      v.style.pointerEvents = 'none';
      if (v.paused) {
        v.play().catch(() => {});
      }
      if (v.videoWidth > 0 && v.videoHeight > 0 && v.readyState >= 2 && !v.paused) {
        hasLiveFrame = true;
      }
    });
    if (hasLiveFrame) {
      done = true;
      if (pollId) clearInterval(pollId);
      onLive();
      return true;
    }
    return false;
  };

  if (configureAndCheck()) return;

  const onEvent = () => { configureAndCheck(); };
  container.querySelectorAll('video').forEach((v) => {
    v.addEventListener('loadeddata', onEvent, { once: true });
    v.addEventListener('playing', onEvent, { once: true });
    v.addEventListener('canplay', onEvent, { once: true });
    v.addEventListener('resize', onEvent, { once: true });
  });

  pollId = setInterval(() => {
    attempts += 1;
    if (configureAndCheck() || attempts >= 30 || isAborted()) {
      clearInterval(pollId);
    }
  }, 200);
}

export interface PKHostData {
  userId: string;
  streamId?: string;
  nickname: string;
  avatar?: string;
  level?: number;
  score: number;
  viewerCount?: number;
  winStreak?: number;
}

export interface PKRecentGift {
  id?: string;
  _id?: string;
  icon?: string;
  giftIcon?: string;
  name?: string;
  giftName?: string;
  points?: number;
  amount?: number;
  senderName?: string;
  senderAvatar?: string;
  hostSide?: 'left' | 'right' | 'A' | 'B';
  targetSide?: 'left' | 'right' | 'A' | 'B';
  count?: number;
}

export interface PKBattleViewProps {
  battleId: string;
  streamIdA?: string;
  streamIdB?: string;
  currentStreamId?: string;
  socket?: any;
  localMediaStream?: MediaStream | null;
  initialDurationSeconds?: number;
  isUnlimitedTime?: boolean;
  endsAt?: string | Date | null;
  isBattleFinished?: boolean;
  leftHost: PKHostData;
  rightHost: PKHostData;
  isHost: boolean;
  currentUserId?: string;
  messages: RoomMessage[];
  onSendMessage: (msg: string, mentions?: string[]) => void;
  onSendGift: (targetHostId: string, hostSide: 'left' | 'right') => void;
  onEndPK?: () => void;
  onQuitPK?: () => void;
  onMinimize?: () => void;
  onMaximize?: () => void;
  onCloseMini?: () => void;
  onLeaveStream?: () => void;
  isMinimized?: boolean;
  isInPip?: boolean;
  isAudioOnlyHidden?: boolean;
  onLike?: () => void;
  likeCount?: number;
  recentGifts?: PKRecentGift[];
  // Host tools & media controls
  cameraOn?: boolean;
  micOn?: boolean;
  videoEnabled?: boolean;
  onToggleCamera?: () => void;
  onToggleMic?: () => void;
  onSwitchCamera?: () => void;
  speakers?: import('./TopGifterSeats').LiveSpeakerItem[];
  isSpeaker?: boolean;
  micRequestPending?: boolean;
  onRequestMic?: () => void;
  onMuteSpeaker?: (userId: string, isMuted: boolean) => void;
  onKickSpeaker?: (userId: string) => void;
  pendingMicRequester?: import('./MicRequestBanner').MicRequester | null;
  onAcceptMicRequest?: (requester: import('./MicRequestBanner').MicRequester) => void;
  onDeclineMicRequest?: (requester: import('./MicRequestBanner').MicRequester) => void;
  onOpenTools?: () => void;
  onOpenBeauty?: () => void;
  onOpenFilters?: () => void;
  onOpenLiveData?: () => void;
  onOpenMessenger?: () => void;
  onOpenPKRank?: () => void;
  onOpenGift?: () => void;
  onShare?: () => void;
  onOpenInviteCall?: () => void;
  onOpenInvite?: () => void;
  onOpenGames?: () => void;
  isMirrored?: boolean;
  agoraChannelA?: string;
  agoraTokenA?: string;
  agoraChannelB?: string;
  agoraTokenB?: string;
  pkBattle?: any;
  wish?: { name?: string; targetCount?: number; receivedCount?: number; icon?: string } | null;
  topGifters?: Array<{ userId: string; nickname: string; avatar?: string; amount?: number }>;
  coGuests?: Array<{ userId: string; nickname: string; avatar?: string; muted?: boolean }>;
  customRightOverlay?: React.ReactNode;
  viewers?: Array<{ userId: string; nickname: string; avatar?: string }>;
  onUserClick?: (user: { _id: string; nickname: string; avatar?: string }) => void;
  onOpenViewers?: () => void;
  roomUid?: string | number;

}

export const PKBattleView: React.FC<PKBattleViewProps> = ({
  battleId,
  streamIdA,
  streamIdB,
  currentStreamId,
  socket,
  localMediaStream,
  initialDurationSeconds = 180,
  isUnlimitedTime,
  endsAt,
  isBattleFinished = false,
  leftHost,
  rightHost,
  isHost,
  isMirrored = false,
  agoraChannelA,
  agoraTokenA,
  agoraChannelB,
  agoraTokenB,
  pkBattle,
  currentUserId,
  messages = [],
  onSendMessage,
  onSendGift,
  onEndPK,
  onQuitPK,
  onMinimize,
  onMaximize,
  onCloseMini,
  onLeaveStream,
  isMinimized = false,
  isInPip = false,
  isAudioOnlyHidden = false,
  onLike,
  likeCount = 0,
  recentGifts = [],
  cameraOn = true,
  micOn = true,
  videoEnabled = true,
  onToggleCamera,
  onToggleMic,
  onSwitchCamera,
  speakers = [],
  isSpeaker = false,
  micRequestPending = false,
  onRequestMic,
  onMuteSpeaker,
  onKickSpeaker,
  pendingMicRequester = null,
  onAcceptMicRequest,
  onDeclineMicRequest,
  onOpenTools,
  onOpenBeauty,
  onOpenFilters,
  onOpenLiveData,
  onOpenMessenger,
  onOpenPKRank,
  onOpenGift,
  onShare,
  onOpenInviteCall,
  onOpenInvite,
  onOpenGames,
  wish: initialWish = null,
  topGifters: initialTopGifters = [],
  coGuests: initialCoGuests = [],
  customRightOverlay,
  viewers = [],
  onUserClick,
  onOpenViewers,
  roomUid,
}) => {
  const navigate = useNavigate();
  const [showPkDebug, setShowPkDebug] = useState(
    () => typeof window !== 'undefined' && window.localStorage?.getItem('pkdebug') === '1'
  );
  const pkDebugLongPressRef = useRef<any>(null);
  const pkDebugCollectorRef = useRef<PkDebugCollector>({
    buildHash: 'fix/pk-opponent-black-35dce1c',
    role: 'audience',
    clientType: 'none',
    client: null,
    channelJoined: '',
    uidUsed: '',
    tokenBuiltForUid: '',
    subscribeResults: {},
    frameGateWaitStart: {},
    publishCount: 0,
    unpublishCount: 0,
    closeCount: 0,
    stopCount: 0,
    localPublishedTracks: [],
    connChanges: [],
    events: [],
  });
  useEffect(() => {
    console.log('[PK-BUILD] PKBattleView loaded build=stable-rtc commit=ed73ccf');
  }, []);
  const authUser = useAuthStore((s) => s.user);
  const notifyPkCall = useCallback((type: 'success' | 'error' | 'info', msg: string) => {
    const ui = useUIStore.getState() as any;
    if (typeof ui.addToast === 'function') ui.addToast(type, msg);
    else if (typeof ui.showToast === 'function') ui.showToast(msg, type);
  }, []);

  // ── PK AUDIENCE CALL-IN (GUEST VOICE SEAT) ─────────────────────────
  const [pkCallStatus, setPkCallStatus] = useState<'idle' | 'pending' | 'active'>('idle');
  const [pkCallMicMuted, setPkCallMicMuted] = useState(false);
  const [pendingPkCallRequests, setPendingPkCallRequests] = useState<
    Array<{ battleId: string; roomId: string; hostId: string; userId: string; userName: string; userAvatar: string }>
  >([]);
  const [activePkGuest, setActivePkGuest] = useState<{
    battleId: string;
    userId: string;
    userName: string;
    userAvatar: string;
    isMuted: boolean;
    guestChannel: string;
    guestRtcUid: number;
    guestToken: string;
    guestSubToken: string;
  } | null>(null);
  const [showGuestActionPopover, setShowGuestActionPopover] = useState(false);
  const pkCallClientRef = useRef<any>(null);
  const pkCallLocalAudioRef = useRef<any>(null);

  const cleanupPkCallAudio = useCallback(async () => {
    try {
      if (pkCallLocalAudioRef.current) {
        try { pkCallLocalAudioRef.current.stop(); } catch {}
        try { pkCallLocalAudioRef.current.close(); } catch {}
        pkCallLocalAudioRef.current = null;
      }
      if (pkCallClientRef.current) {
        try { pkCallClientRef.current.removeAllListeners(); } catch {}
        try { await pkCallClientRef.current.leave(); } catch {}
        pkCallClientRef.current = null;
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!socket) return;
    const myId = String(currentUserId || authUser?._id || '');

    const onRequestReceived = (data: any) => {
      if (!data?.userId) return;
      // Only the specific target host whose room the audience joined should receive this
      if (data.hostId && myId && String(data.hostId) !== myId) return;
      setPendingPkCallRequests((prev) => {
        if (prev.some((r) => r.userId === String(data.userId))) return prev;
        return [...prev, {
          battleId: String(data.battleId || ''),
          roomId: String(data.roomId || ''),
          hostId: String(data.hostId || ''),
          userId: String(data.userId),
          userName: String(data.userName || 'Guest'),
          userAvatar: String(data.userAvatar || ''),
        }];
      });
    };

    const onRequestCancelled = (data: any) => {
      if (!data?.userId) return;
      setPendingPkCallRequests((prev) => prev.filter((r) => r.userId !== String(data.userId)));
    };

    const onApproved = (data: any) => {
      if (!data?.userId || !data?.guestChannel) return;
      setPendingPkCallRequests((prev) => prev.filter((r) => r.userId !== String(data.userId)));
      setActivePkGuest({
        battleId: String(data.battleId || ''),
        userId: String(data.userId),
        userName: String(data.userName || 'Guest'),
        userAvatar: String(data.userAvatar || ''),
        isMuted: Boolean(data.isMuted),
        guestChannel: String(data.guestChannel),
        guestRtcUid: Number(data.guestRtcUid || 100005),
        guestToken: String(data.guestToken || ''),
        guestSubToken: String(data.guestSubToken || ''),
      });
      if (myId && String(data.userId) === myId) {
        setPkCallStatus('active');
        setPkCallMicMuted(false);
        notifyPkCall('success', 'Host approved your call! Your mic is live.');
      }
    };

    const onRejected = (data: any) => {
      if (myId && String(data?.userId || '') === myId) {
        setPkCallStatus('idle');
        notifyPkCall('info', 'Host declined your call request.');
      }
    };

    const onEnded = (data: any) => {
      setActivePkGuest(null);
      setShowGuestActionPopover(false);
      setPkCallMicMuted(false);
      if (!data?.userId || (myId && String(data.userId) === myId)) {
        setPkCallStatus('idle');
        if (data?.kickedByHost && myId && String(data?.userId || '') === myId) {
          notifyPkCall('info', 'You were removed from the call by the host');
        }
      }
      void cleanupPkCallAudio();
    };

    const onMicToggle = (data: any) => {
      if (!data?.userId) return;
      setActivePkGuest((prev) =>
        prev && prev.userId === String(data.userId) ? { ...prev, isMuted: Boolean(data.isMuted) } : prev
      );
    };

    socket.on('pk:call-request-received', onRequestReceived);
    socket.on('pk:call-cancelled', onRequestCancelled);
    socket.on('pk:call-approved', onApproved);
    socket.on('pk:call-rejected', onRejected);
    socket.on('pk:call-ended', onEnded);
    socket.on('pk:call-mic-toggle', onMicToggle);

    return () => {
      socket.off('pk:call-request-received', onRequestReceived);
      socket.off('pk:call-cancelled', onRequestCancelled);
      socket.off('pk:call-approved', onApproved);
      socket.off('pk:call-rejected', onRejected);
      socket.off('pk:call-ended', onEnded);
      socket.off('pk:call-mic-toggle', onMicToggle);
    };
  }, [socket, currentUserId, authUser?._id, notifyPkCall, cleanupPkCallAudio]);

  // Two-way Agora voice audio for PK Guest Call-In
  useEffect(() => {
    if (!activePkGuest?.guestChannel) {
      void cleanupPkCallAudio();
      return;
    }
    const appId = import.meta.env.VITE_AGORA_APP_ID;
    if (!appId) return;

    const myId = String(currentUserId || authUser?._id || '');
    const isGuestMe = Boolean(myId && activePkGuest.userId === myId);
    let cancelled = false;

    (async () => {
      try {
        await cleanupPkCallAudio();
        if (cancelled) return;

        const client = AgoraRTC.createClient({ mode: 'live', codec: 'vp8' });
        pkCallClientRef.current = client;

        client.on('user-published', async (user: any, mediaType: any) => {
          if (mediaType !== 'audio') return;
          try {
            await client.subscribe(user, 'audio');
            // Never play guest's own audio back locally (zero echo)
            if (!isGuestMe && user.audioTrack) {
              user.audioTrack.play();
            }
          } catch {}
        });

        await client.setClientRole(isGuestMe ? 'host' : 'audience');
        const uid = isGuestMe ? activePkGuest.guestRtcUid : 0;
        const token = isGuestMe ? activePkGuest.guestToken : activePkGuest.guestSubToken;
        await client.join(appId, activePkGuest.guestChannel, token || null, uid);
        if (cancelled) {
          await cleanupPkCallAudio();
          return;
        }

        if (isGuestMe) {
          try {
            const audioTrack = await AgoraRTC.createMicrophoneAudioTrack();
            if (cancelled) {
              audioTrack.stop();
              audioTrack.close();
              return;
            }
            pkCallLocalAudioRef.current = audioTrack;
            await client.publish([audioTrack]);
          } catch (micErr: any) {
            notifyPkCall('error', 'Microphone permission denied or unavailable.');
            setPkCallStatus('idle');
            const battleId = String(pkBattle?._id || (pkBattle as any)?.battleId || '');
            if (socket && battleId) {
              socket.emit('pk:call-end', { battleId, userId: myId });
            }
          }
        } else {
          // Catch-up subscribe for any already-published audio tracks
          for (const remoteUser of client.remoteUsers) {
            if (remoteUser.hasAudio) {
              try {
                await client.subscribe(remoteUser, 'audio');
                remoteUser.audioTrack?.play();
              } catch {}
            }
          }
        }
      } catch {}
    })();

    return () => {
      cancelled = true;
      void cleanupPkCallAudio();
    };
  }, [activePkGuest?.guestChannel, activePkGuest?.userId, currentUserId, authUser?._id, cleanupPkCallAudio, notifyPkCall, socket, pkBattle?._id]);

  const handleJoinPkCall = useCallback(() => {
    const battleId = String(pkBattle?._id || (pkBattle as any)?.battleId || '');
    const myId = String(currentUserId || authUser?._id || '');
    const matchedParticipant = (pkBattle?.participants || []).find(
      (p: any) => currentStreamId && (String(p?.streamId) === String(currentStreamId) || String(p?.roomId) === String(currentStreamId))
    );
    const targetHostId = String(
      matchedParticipant?.userId ||
        (currentStreamId && pkBattle?.streamIdB && String(currentStreamId) === String(pkBattle.streamIdB)
          ? pkBattle?.hostB?.userId
          : pkBattle?.hostA?.userId) ||
        pkBattle?.hostA?.userId ||
        ''
    );
    if (!socket || !battleId || !myId || !targetHostId) return;
    setPkCallStatus('pending');
    socket.emit('pk:call-request', {
      battleId,
      roomId: currentStreamId || streamIdA || '',
      hostId: targetHostId,
      userId: myId,
      userName: authUser?.nickname || (authUser as any)?.username || 'Guest',
      userAvatar: authUser?.avatar || '',
    });
    notifyPkCall('info', 'Request Sent...');
  }, [socket, pkBattle, currentUserId, authUser, currentStreamId, streamIdA, notifyPkCall]);

  const handleCancelPkCall = useCallback(() => {
    const battleId = String(pkBattle?._id || (pkBattle as any)?.battleId || '');
    const myId = String(currentUserId || authUser?._id || '');
    const matchedParticipant = (pkBattle?.participants || []).find(
      (p: any) => currentStreamId && (String(p?.streamId) === String(currentStreamId) || String(p?.roomId) === String(currentStreamId))
    );
    const targetHostId = String(
      matchedParticipant?.userId ||
        (currentStreamId && pkBattle?.streamIdB && String(currentStreamId) === String(pkBattle.streamIdB)
          ? pkBattle?.hostB?.userId
          : pkBattle?.hostA?.userId) ||
        pkBattle?.hostA?.userId ||
        ''
    );
    setPkCallStatus('idle');
    if (socket && battleId && myId) {
      socket.emit('pk:call-cancel', { battleId, roomId: currentStreamId || streamIdA || '', hostId: targetHostId, userId: myId });
    }
    notifyPkCall('info', 'Call request cancelled.');
  }, [socket, pkBattle, currentUserId, authUser?._id, currentStreamId, streamIdA, notifyPkCall]);

  const handleLeavePkCall = useCallback(() => {
    const battleId = String(pkBattle?._id || (pkBattle as any)?.battleId || '');
    const myId = String(currentUserId || authUser?._id || '');
    setPkCallStatus('idle');
    setActivePkGuest(null);
    setShowGuestActionPopover(false);
    void cleanupPkCallAudio();
    if (socket && battleId) {
      socket.emit('pk:call-end', { battleId, userId: myId });
    }
  }, [socket, pkBattle, currentUserId, authUser?._id, cleanupPkCallAudio]);

  const handleTogglePkCallMic = useCallback(async () => {
    const nextMuted = !pkCallMicMuted;
    setPkCallMicMuted(nextMuted);
    try {
      if (pkCallLocalAudioRef.current) {
        await pkCallLocalAudioRef.current.setMuted(nextMuted);
      }
    } catch {}
    const battleId = String(pkBattle?._id || (pkBattle as any)?.battleId || '');
    const myId = String(currentUserId || authUser?._id || '');
    if (socket && battleId && myId) {
      socket.emit('pk:call-mic-toggle', { battleId, userId: myId, isMuted: nextMuted });
    }
  }, [pkCallMicMuted, socket, pkBattle, currentUserId, authUser?._id]);

  const handleApprovePkCall = useCallback(
    (req: { battleId: string; roomId: string; hostId: string; userId: string; userName: string; userAvatar: string }) => {
      if (!socket) return;
      socket.emit('pk:call-approve', req);
      setPendingPkCallRequests((prev) => prev.filter((r) => r.userId !== req.userId));
    },
    [socket]
  );

  const handleRejectPkCall = useCallback(
    (req: { battleId: string; roomId: string; userId: string }) => {
      if (!socket) return;
      socket.emit('pk:call-reject', req);
      setPendingPkCallRequests((prev) => prev.filter((r) => r.userId !== req.userId));
    },
    [socket]
  );

  const handleRemovePkGuest = useCallback(() => {
    if (!socket || !activePkGuest) return;
    socket.emit('pk:call-end', {
      battleId: activePkGuest.battleId || String(pkBattle?._id || (pkBattle as any)?.battleId || ''),
      userId: activePkGuest.userId,
      kickedByHost: true,
    });
    setActivePkGuest(null);
    setShowGuestActionPopover(false);
    void cleanupPkCallAudio();
  }, [socket, activePkGuest, pkBattle, cleanupPkCallAudio]);

  // Sync PK Call-In state & handlers to usePkCallStore for PKToolsSheet
  useEffect(() => {
    usePkCallStore.getState().setPkCallBridge({
      pkCallStatus,
      pkCallMicMuted,
      activePkGuest,
      pendingPkCallRequests,
      onLeavePkCall: handleLeavePkCall,
      onTogglePkCallMic: handleTogglePkCallMic,
      onKickPkGuest: handleRemovePkGuest,
      onApprovePkCall: handleApprovePkCall,
      onRejectPkCall: handleRejectPkCall,
    });
  }, [
    pkCallStatus,
    pkCallMicMuted,
    activePkGuest,
    pendingPkCallRequests,
    handleLeavePkCall,
    handleTogglePkCallMic,
    handleRemovePkGuest,
    handleApprovePkCall,
    handleRejectPkCall,
  ]);

  useEffect(() => {
    return () => {
      usePkCallStore.getState().resetPkCallBridge();
    };
  }, []);
  const [snapshotUnlimited, setSnapshotUnlimited] = useState(false);
  const unlimitedTimeMode = Boolean(
    isUnlimitedTime ||
      pkBattle?.isUnlimitedTime ||
      snapshotUnlimited
  );
  // Resilient target end time calculated from endsAt timestamp or initial duration
  const targetEndTimeRef = useRef<number>(
    endsAt ? new Date(endsAt).getTime() : Date.now() + (initialDurationSeconds || 180) * 1000
  );
  const startTimeRef = useRef<number>(
    pkBattle?.startedAt ? new Date(pkBattle.startedAt).getTime() : Date.now()
  );

  const [timeLeft, setTimeLeft] = useState<number>(() => {
    if (unlimitedTimeMode) return 0;
    return Math.max(0, Math.ceil((targetEndTimeRef.current - Date.now()) / 1000));
  });
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(() => {
    return Math.max(0, Math.floor((Date.now() - startTimeRef.current) / 1000));
  });
  const [isFinished, setIsFinished] = useState(Boolean(isBattleFinished));
  const [autoCloseCountdown, setAutoCloseCountdown] = useState<number | null>(null);

  const [showChatInput, setShowChatInput] = useState(false);
  const [liveWish, setLiveWish] = useState(initialWish);
  const [liveTopGifters, setLiveTopGifters] = useState(initialTopGifters);
  const [liveCoGuests, setLiveCoGuests] = useState(initialCoGuests);
  const [rewardClaimed, setRewardClaimed] = useState(false);
  const claimReward = async () => {
    try {
      await pkApi.claimReward(battleId);
      setRewardClaimed(true);
    } catch (error) {
      showToast((error as any)?.response?.data?.message || 'Reward is unavailable', 'error');
    }
  };
  const [rewardSeconds, setRewardSeconds] = useState(Number((pkBattle as any)?.rewardEndsAt ? Math.max(0, (new Date((pkBattle as any).rewardEndsAt).getTime() - Date.now()) / 1000) : 600));
  const processedEventIdsRef = useRef<Set<string>>(new Set());
  const acceptPkEvent = (data: any) => {
    const eventId = data?.eventId || data?.id;
    if (!eventId) return true;
    if (processedEventIdsRef.current.has(String(eventId))) return false;
    processedEventIdsRef.current.add(String(eventId));
    if (processedEventIdsRef.current.size > 200) {
      const first = processedEventIdsRef.current.values().next().value;
      if (first) processedEventIdsRef.current.delete(first);
    }
    return true;
  };
  useEffect(() => {
    if (!socket) return;
    const onWish = (data: any) => {
      if (data?.battleId && data.battleId !== battleId) return;
      setLiveWish(data?.wish ?? null);
    };
    const onSeats = (data: any) => {
      if (data?.battleId && data.battleId !== battleId) return;
      if (Array.isArray(data?.topGifters)) setLiveTopGifters(data.topGifters);
      if (Array.isArray(data?.coGuests)) setLiveCoGuests(data.coGuests);
    };
    const onGuest = (data: any) => {
      if (data?.battleId && data.battleId !== battleId) return;
      if (Array.isArray(data?.coGuests)) setLiveCoGuests(data.coGuests);
    };
    const onReward = (data: any) => {
      if (data?.battleId && data.battleId !== battleId) return;
      if (data?.claimedBy && currentUserId && String(data.claimedBy) === String(currentUserId)) setRewardClaimed(true);
    };
    socket.on('pk:wish:update', onWish);
    socket.on('pk:seat:update', onSeats);
    socket.on('pk:guest:update', onGuest);
    socket.on('pk:reward:claimed', onReward);
    return () => {
      socket.off('pk:wish:update', onWish);
      socket.off('pk:seat:update', onSeats);
      socket.off('pk:guest:update', onGuest);
      socket.off('pk:reward:claimed', onReward);
    };
  }, [socket, battleId, currentUserId]);

  useEffect(() => {
    if (rewardSeconds <= 0) return;
    const timer = setInterval(() => setRewardSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [rewardSeconds]);
  const hasActiveBeauty = useBeautyStore(
    (s) => s.smoothness > 0.001 || s.whitening > 0.001 || s.activeSticker !== 'none'
  );

  // Determine Host IDs and active sides safely with String conversion for ObjectIds
  const hostAId = leftHost.userId ? String(leftHost.userId) : (leftHost as any)._id ? String((leftHost as any)._id) : '';
  const hostBId = rightHost.userId ? String(rightHost.userId) : (rightHost as any)._id ? String((rightHost as any)._id) : '';
  const currentUidStr = currentUserId ? String(currentUserId) : '';
  const currentStreamIdStr = currentStreamId ? String(currentStreamId) : '';
  const streamIdAStr = streamIdA ? String(streamIdA) : '';
  const streamIdBStr = streamIdB ? String(streamIdB) : '';

  const isCurrentHostA = Boolean(currentUidStr && hostAId && currentUidStr === hostAId);
  const isCurrentHostB = Boolean(currentUidStr && hostBId && currentUidStr === hostBId);
  const isCurrentHost = isHost || isCurrentHostA || isCurrentHostB;

  // Which side is this client's primary stream?
  // Left = Host A, Right = Host B
  const isSideA = isCurrentHostA
    ? true
    : isCurrentHostB
    ? false
    : currentStreamIdStr && streamIdAStr
    ? currentStreamIdStr === streamIdAStr
    : true;
  const perspective: PkPerspective = isSideA ? 'host1' : 'host2';
  const perspectiveView = useMemo(
    () => selectPkPerspective({ host1: leftHost, host2: rightHost, perspective }),
    [leftHost, rightHost, perspective]
  );
  const mySide = perspectiveView.ownSide;
  const opponentSide = perspectiveView.opponentSide;
  const opponentStreamId = isSideA ? streamIdBStr : streamIdAStr;
  const opponentHostId = isSideA ? hostBId : hostAId;

  // Direct video mirroring for host's local side on Android WebView
  useEffect(() => {
    const shouldMirrorLeft = isMirrored && isHost && isSideA;
    const shouldMirrorRight = isMirrored && isHost && !isSideA;

    const apply = () => {
      const leftEl = document.getElementById('pk-video-left');
      if (leftEl) {
        leftEl.querySelectorAll('video').forEach((el: any) => {
          const val = shouldMirrorLeft ? 'scaleX(-1)' : 'none';
          if (el.style.transform !== val) {
            el.style.setProperty('transform', val, 'important');
            el.style.setProperty('-webkit-transform', val, 'important');
          }
        });
      }
      const rightEl = document.getElementById('pk-video-right');
      if (rightEl) {
        rightEl.querySelectorAll('video').forEach((el: any) => {
          const val = shouldMirrorRight ? 'scaleX(-1)' : 'none';
          if (el.style.transform !== val) {
            el.style.setProperty('transform', val, 'important');
            el.style.setProperty('-webkit-transform', val, 'important');
          }
        });
      }
    };

    apply();
    const t1 = setTimeout(apply, 150);
    const t2 = setTimeout(apply, 350);
    const t3 = setTimeout(apply, 700);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [isMirrored, isHost, isSideA]);

  // Stable refs for WebRTC to prevent connection tearing down on state re-renders
  const isCurrentHostRef = useRef(isCurrentHost);
  isCurrentHostRef.current = isCurrentHost;

  const isSideARef = useRef(isSideA);
  isSideARef.current = isSideA;

  const mySideRef = useRef(mySide);
  mySideRef.current = mySide;

  const opponentSideRef = useRef(opponentSide);
  opponentSideRef.current = opponentSide;

  const opponentHostIdRef = useRef(opponentHostId);
  opponentHostIdRef.current = opponentHostId;

  const currentStreamIdRef = useRef(currentStreamId);
  currentStreamIdRef.current = currentStreamId;

  const streamIdARef = useRef(streamIdA);
  streamIdARef.current = streamIdA;

  const streamIdBRef = useRef(streamIdB);
  streamIdBRef.current = streamIdB;

  const localMediaStreamRef = useRef(localMediaStream);
  localMediaStreamRef.current = localMediaStream;

  const cameraOnRef = useRef(cameraOn);
  cameraOnRef.current = cameraOn;

  const videoOnlyStreamCacheRef = useRef<{ trackId: string; stream: MediaStream } | null>(null);

  const leftNicknameRef = useRef(leftHost.nickname);
  leftNicknameRef.current = leftHost.nickname;

  const rightNicknameRef = useRef(rightHost.nickname);
  rightNicknameRef.current = rightHost.nickname;

  const isLeftVoiceOnly = pkBattle?.hostA?.type === 'voice' || (isSideA && !videoEnabled);
  const isRightVoiceOnly = pkBattle?.hostB?.type === 'voice' || (!isSideA && !videoEnabled);
  const isMySideVoiceOnly = isSideA ? isLeftVoiceOnly : isRightVoiceOnly;
  const isOpponentVoiceOnly = isSideA ? isRightVoiceOnly : isLeftVoiceOnly;

  const isMySideVoiceOnlyRef = useRef(isMySideVoiceOnly);
  isMySideVoiceOnlyRef.current = isMySideVoiceOnly;

  const isOpponentVoiceOnlyRef = useRef(isOpponentVoiceOnly);
  isOpponentVoiceOnlyRef.current = isOpponentVoiceOnly;

  const [leftVideoReady, setLeftVideoReady] = useState(false);
  const [rightVideoReady, setRightVideoReady] = useState(false);
  const [extraVideoReady, setExtraVideoReady] = useState<Record<number, boolean>>({});
  const [remoteTracksMap, setRemoteTracksMap] = useState<Record<string, any>>({});
  const [opponentRemoteVideoTrack, setOpponentRemoteVideoTrack] = useState<any>(null);
  const [remoteMicMutedMap, setRemoteMicMutedMap] = useState<Record<string, boolean>>({});
  const [liveLobbyState, setLiveLobbyState] = useState<{
    pkChannelName?: string;
    pkViewerToken?: string;
    participants?: any[];
    pendingInvitees?: any[];
    filledSlots?: number;
    totalSlots?: number;
  } | null>(null);

  const pkMode: 'single' | 'team_3' | 'team_4' =
    pkBattle?.pkMode === 'team_4' || pkBattle?.maxParticipants === 4
      ? 'team_4'
      : pkBattle?.pkMode === 'team_3' || pkBattle?.maxParticipants === 3
      ? 'team_3'
      : 'single';
  const maxParticipants = pkMode === 'team_4' ? 4 : pkMode === 'team_3' ? 3 : 2;
  const pkChannelName: string =
    liveLobbyState?.pkChannelName ||
    pkBattle?.pkChannelName ||
    (maxParticipants >= 3 && battleId ? `team_pk_${battleId}` : '');
  const pkViewerToken: string =
    liveLobbyState?.pkViewerToken || pkBattle?.pkViewerToken || '';
  const useUnifiedTeamRtc = Boolean(maxParticipants >= 2 && pkChannelName && AGORA_APP_ID);
  const useUnifiedTeamRtcRef = useRef(useUnifiedTeamRtc);
  useUnifiedTeamRtcRef.current = useUnifiedTeamRtc;
  const teamLocalAudioRef = useRef<any>(null);
  const teamLocalVideoRef = useRef<any>(null);
  const micOnRef = useRef(micOn);
  micOnRef.current = micOn;

  const rawParticipants: any[] = useMemo(() => {
    const src =
      Array.isArray(liveLobbyState?.participants) && liveLobbyState!.participants.length > 0
        ? liveLobbyState!.participants
        : Array.isArray(pkBattle?.participants)
        ? pkBattle.participants
        : [];
    const seen = new Set<string>();
    const deduped: any[] = [];
    const sorted = [...src].sort((a, b) => Number(a?.slotIndex ?? 0) - Number(b?.slotIndex ?? 0));
    for (const p of sorted) {
      const uid = String(p?.userId || '');
      if (!uid || seen.has(uid)) continue;
      seen.add(uid);
      deduped.push(p);
    }
    // Perspective-aware ordering: Slot 0 = Me (if Host) or entered room's Host (if Audience); Slots 1..3 = remaining distinct hosts
    const roomMatchParticipant = currentStreamId
      ? deduped.find(
          (p) =>
            String(p?.streamId || '') === String(currentStreamId) ||
            String(p?.roomId || '') === String(currentStreamId)
        )
      : undefined;
    const anchorId =
      currentUidStr && deduped.some((p) => String(p?.userId) === currentUidStr)
        ? currentUidStr
        : String(roomMatchParticipant?.userId || leftHost?.userId || deduped[0]?.userId || '');
    const anchorParticipant = deduped.find((p) => String(p?.userId) === anchorId);
    const otherParticipants = deduped.filter((p) => String(p?.userId) !== anchorId);
    return anchorParticipant ? [anchorParticipant, ...otherParticipants] : deduped;
  }, [liveLobbyState, pkBattle?.participants, currentUidStr, currentStreamId, leftHost?.userId]);
  const rawParticipantsRef = useRef(rawParticipants);
  rawParticipantsRef.current = rawParticipants;

  const slotKey = rawParticipants
    .map((s) => `${String(s?.userId || '')}:${Number(s?.rtcUid || s?.agoraUid || 0)}`)
    .join('|');
  // Stable reference that only changes when participant set or agoraUid mapping actually changes
  // (score, viewer count, chat, and timer updates never change slotKey!)
  const orderedSlots = useMemo(() => rawParticipants, [slotKey]);

  const slot0Participant = orderedSlots[0] || null;
  const slot1Participant = orderedSlots[1] || null;
  const slot2Participant = orderedSlots[2] || null;
  const slot3Participant = orderedSlots[3] || null;

  const filledSlotCount = liveLobbyState?.filledSlots ?? (rawParticipants.length || (rightHost.userId ? 2 : 1));
  const pendingInviteesList: any[] = liveLobbyState?.pendingInvitees ?? pkBattle?.pendingInvitees ?? [];

  const mySlotIdx = useMemo(() => {
    if (!currentUidStr || rawParticipants.length === 0) return -1;
    return rawParticipants.findIndex((p) => String(p?.userId) === currentUidStr);
  }, [currentUidStr, rawParticipants]);

  const isExtraTeamHost = Boolean(maxParticipants >= 3 && mySlotIdx >= 2);
  const mySlotIdxRef = useRef(mySlotIdx);
  mySlotIdxRef.current = mySlotIdx;
  const isExtraTeamHostRef = useRef(isExtraTeamHost);
  isExtraTeamHostRef.current = isExtraTeamHost;

  // Immediately re-attach localMediaStream ONLY when the actual live video track ID changes (for participating PK Host, or 1v1 audience)
  useEffect(() => {
    if (useUnifiedTeamRtc && !isCurrentHost) return;
    if (!localMediaStream || isMySideVoiceOnly || (isCurrentHost && !cameraOn)) return;
    const myContainerId =
      useUnifiedTeamRtc
        ? 'pk-video-left'
        : maxParticipants >= 3 && mySlotIdx >= 0
        ? mySlotIdx === 0
          ? 'pk-video-left'
          : mySlotIdx === 1
          ? 'pk-video-right'
          : `pk-video-slot-${mySlotIdx}`
        : mySide === 'left'
        ? 'pk-video-left'
        : 'pk-video-right';
    const myContainer = document.getElementById(myContainerId);
    if (!myContainer) return;
    const vTrack = localMediaStream.getVideoTracks().find((t) => t.readyState === 'live') || localMediaStream.getVideoTracks()[0];
    if (!vTrack || vTrack.readyState !== 'live') return;
    const videoEl = myContainer.querySelector('video:not(.agora_video_player):not(.agora_video_player video)') as HTMLVideoElement | null;
    if (!videoEl) return;

    const existingStream = videoEl.srcObject as MediaStream | null;
    const existingTrack = existingStream?.getVideoTracks?.()[0];
    // Never reset srcObject if the exact same live video track is already attached (prevents 1s blink/pause loop!)
    if (existingTrack && existingTrack.id === vTrack.id && existingTrack.readyState === 'live') {
      if (videoEl.paused) {
        videoEl.play().catch(() => {});
      }
      return;
    }

    const cached = videoOnlyStreamCacheRef.current;
    const nextStream =
      cached && cached.trackId === vTrack.id ? cached.stream : new MediaStream([vTrack]);
    videoOnlyStreamCacheRef.current = { trackId: vTrack.id, stream: nextStream };
    videoEl.srcObject = nextStream;
    videoEl.play().catch(() => {});
  }, [localMediaStream, mySide, isMySideVoiceOnly, isCurrentHost, cameraOn]);

  const [selectedSide, setSelectedSide] = useState<'left' | 'right'>(
    isSideA ? 'left' : 'right'
  );
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number>(isSideA ? 0 : 1);
  const [selectedTargetHostId, setSelectedTargetHostId] = useState<string>(
    isSideA ? hostAId : hostBId
  );

  useEffect(() => {
    setSelectedSide(isSideA ? 'left' : 'right');
    setSelectedSlotIdx(mySlotIdx >= 0 ? mySlotIdx : isSideA ? 0 : 1);
    setSelectedTargetHostId(isSideA ? hostAId : hostBId);
  }, [battleId, isSideA, hostAId, hostBId, mySlotIdx]);

  // Keep callback refs stable across frequent re-renders
  const onEndPKRef = useRef(onEndPK);
  const onQuitPKRef = useRef(onQuitPK);
  useEffect(() => {
    onEndPKRef.current = onEndPK;
    onQuitPKRef.current = onQuitPK;
  });

  useEffect(() => {
    if (!socket || !battleId) return;
    const hydrate = async () => {
      try {
        const snapshot = await pkApi.getLivePkSnapshot(battleId);
        if (!snapshot) return;
        if (typeof snapshot.scoreA === 'number') setLiveScoreA((prev) => Math.max(prev, snapshot.scoreA));
        if (typeof snapshot.scoreB === 'number') setLiveScoreB((prev) => Math.max(prev, snapshot.scoreB));
        if (snapshot.isUnlimitedTime) {
          setSnapshotUnlimited(true);
        } else if (snapshot.endsAt) {
          targetEndTimeRef.current = new Date(snapshot.endsAt).getTime();
        }
        if (snapshot.status === 'ended') setIsFinished(true);
        if (snapshot.winnerSide) setServerWinnerSide(snapshot.winnerSide);
        if (Array.isArray(snapshot.participants) && snapshot.participants.length > 0) {
          setLiveLobbyState({
            pkChannelName: snapshot.pkChannelName,
            pkViewerToken: snapshot.pkViewerToken,
            participants: snapshot.participants,
            pendingInvitees: snapshot.pendingInvitees,
            filledSlots: snapshot.filledSlots,
            totalSlots: snapshot.totalSlots,
          });
        }
      } catch (error) {
        console.warn('[PK] snapshot hydration failed:', error);
      }
    };
    hydrate();
    const onReconnect = () => hydrate();
    const onLobbyUpdated = (data: any) => {
      if (data?.battleId && String(data.battleId) !== String(battleId)) return;
      setLiveLobbyState({
        pkChannelName: data?.pkChannelName,
        pkViewerToken: data?.pkViewerToken,
        participants: Array.isArray(data?.participants) ? data.participants : undefined,
        pendingInvitees: Array.isArray(data?.pendingInvitees) ? data.pendingInvitees : undefined,
        filledSlots: typeof data?.filledSlots === 'number' ? data.filledSlots : undefined,
        totalSlots: typeof data?.totalSlots === 'number' ? data.totalSlots : undefined,
      });
    };
    const onTeamMicToggle = (data: any) => {
      if (data?.battleId && String(data.battleId) !== String(battleId)) return;
      if (data?.userId) {
        setRemoteMicMutedMap((prev) => ({ ...prev, [String(data.userId)]: Boolean(data.isMuted) }));
      }
    };
    socket.on('connect', onReconnect);
    socket.on('pk:lobby_updated', onLobbyUpdated);
    socket.on('pk:team:mic_toggle', onTeamMicToggle);
    return () => {
      socket.off('connect', onReconnect);
      socket.off('pk:lobby_updated', onLobbyUpdated);
      socket.off('pk:team:mic_toggle', onTeamMicToggle);
    };
  }, [socket, battleId]);
  // Score computation: monotonically accumulating scores that ONLY INCREASE, never decrease!
  const [liveScoreA, setLiveScoreA] = useState<number>(() => Math.max(0, Number(leftHost.score) || 0));
  const [liveScoreB, setLiveScoreB] = useState<number>(() => Math.max(0, Number(rightHost.score) || 0));

  const MAX_PK_TAPS = 200;
  const isParticipatingPkHost = useMemo(() => {
    if (isCurrentHost) return true;
    if (!currentUidStr) return false;
    if (rawParticipants.some((p) => String(p?.userId) === currentUidStr)) return true;
    const teamA = Array.isArray(pkBattle?.teamA) ? pkBattle.teamA : [];
    const teamB = Array.isArray(pkBattle?.teamB) ? pkBattle.teamB : [];
    return [...teamA, ...teamB].some((id: any) => String(id) === currentUidStr);
  }, [isCurrentHost, currentUidStr, rawParticipants, pkBattle?.teamA, pkBattle?.teamB]);

  // Quick-tap Flower (left) & Egg (right) floating +1 particle bursts + strict 200-tap cap
  const [myTapCount, setMyTapCount] = useState(0);
  const [maxTapsReached, setMaxTapsReached] = useState(false);
  const [tapParticles, setTapParticles] = useState<
    Array<{ id: number; side: 'left' | 'right'; offsetX: number }>
  >([]);
  const tapParticleIdRef = useRef(0);
  const tapRateRef = useRef<{ windowStart: number; count: number }>({ windowStart: 0, count: 0 });
  const lastCapToastAtRef = useRef(0);

  useEffect(() => {
    setMyTapCount(0);
    setMaxTapsReached(false);
  }, [battleId]);

  useEffect(() => {
    if (!socket) return;
    const onTapCap = (data: any) => {
      if (data?.battleId && battleId && String(data.battleId) !== String(battleId)) return;
      if (data?.maxTapsReached) {
        setMaxTapsReached(true);
        setMyTapCount(MAX_PK_TAPS);
      }
    };
    const onTapRejected = (data: any) => {
      if (data?.battleId && battleId && String(data.battleId) !== String(battleId)) return;
      if (data?.reason === 'host_blocked') {
        showToast(data?.message || 'Hosts cannot tap to boost their own PK score', 'info');
      }
    };
    socket.on('pk:tap_boost:cap', onTapCap);
    socket.on('pk:tap_boost:rejected', onTapRejected);
    return () => {
      socket.off('pk:tap_boost:cap', onTapCap);
      socket.off('pk:tap_boost:rejected', onTapRejected);
    };
  }, [socket, battleId]);

  const handleQuickTapBoost = useCallback(
    (e: React.MouseEvent, targetSide: 'left' | 'right') => {
      e.stopPropagation();
      if (isFinished || isMinimized || isInPip || !battleId || isParticipatingPkHost) return;

      if (maxTapsReached || myTapCount >= MAX_PK_TAPS) {
        setMaxTapsReached(true);
        const now = Date.now();
        if (now - lastCapToastAtRef.current > 2500) {
          lastCapToastAtRef.current = now;
          showToast('Max 200 tap points reached for this PK', 'info');
        }
        return;
      }

      const now = Date.now();
      if (now - tapRateRef.current.windowStart >= 1000) {
        tapRateRef.current = { windowStart: now, count: 1 };
      } else {
        if (tapRateRef.current.count >= 10) return;
        tapRateRef.current.count += 1;
      }

      const nextCount = myTapCount + 1;
      setMyTapCount(nextCount);
      if (nextCount >= MAX_PK_TAPS) {
        setMaxTapsReached(true);
        lastCapToastAtRef.current = now;
        showToast('Max 200 tap points reached for this PK', 'info');
      }

      const backendSide: 'A' | 'B' =
        targetSide === 'left' ? (isSideA ? 'A' : 'B') : isSideA ? 'B' : 'A';

      // Optimistic +1 PK score update
      if (backendSide === 'A') {
        setLiveScoreA((prev) => prev + 1);
      } else {
        setLiveScoreB((prev) => prev + 1);
      }

      socket?.emit('pk:tap_boost', {
        pkId: battleId,
        targetSide,
        side: backendSide,
      });

      const id = ++tapParticleIdRef.current;
      const offsetX = Math.round((Math.random() - 0.5) * 18);
      setTapParticles((prev) => [...prev.slice(-11), { id, side: targetSide, offsetX }]);
      setTimeout(() => {
        setTapParticles((prev) => prev.filter((p) => p.id !== id));
      }, 700);
    },
    [battleId, isFinished, isMinimized, isInPip, isParticipatingPkHost, isSideA, maxTapsReached, myTapCount, socket]
  );

  useEffect(() => {
    const s = Math.max(0, Number(leftHost.score) || 0);
    setLiveScoreA((prev) => Math.max(prev, s));
  }, [leftHost.score]);

  useEffect(() => {
    const s = Math.max(0, Number(rightHost.score) || 0);
    setLiveScoreB((prev) => Math.max(prev, s));
  }, [rightHost.score]);

  useEffect(() => {
    if (!socket) return;
    const onPkLiveScore = (data: any) => {
      if (!acceptPkEvent(data)) return;
      if (data.battleId && battleId && data.battleId !== battleId) return;
      if (typeof data.scoreA === 'number') {
        setLiveScoreA((prev) => Math.max(prev, data.scoreA));
      }
      if (typeof data.scoreB === 'number') {
        setLiveScoreB((prev) => Math.max(prev, data.scoreB));
      }
    };
    socket.on('pk:live:score', onPkLiveScore);
    return () => {
      socket.off('pk:live:score', onPkLiveScore);
    };
  }, [socket, battleId]);

  const [serverWinnerSide, setServerWinnerSide] = useState<'A' | 'B' | 'draw' | null>(
    (pkBattle as any)?.winner || null
  );
  const [isForfeited, setIsForfeited] = useState<boolean>(
    Boolean((pkBattle as any)?.forfeit)
  );
  const [forfeitData, setForfeitData] = useState<{
    forfeitedBy?: string;
    forfeitedNickname?: string;
    winnerNickname?: string;
    bonusPoints?: number;
  } | null>(
    (pkBattle as any)?.forfeit
      ? {
          forfeitedBy: (pkBattle as any)?.forfeitedBy,
          forfeitedNickname: (pkBattle as any)?.forfeitedNickname,
          winnerNickname: (pkBattle as any)?.winnerNickname,
          bonusPoints: (pkBattle as any)?.bonusPoints || 300,
        }
      : null
  );
  const [showQuitConfirm, setShowQuitConfirm] = useState(false);
  const [isOpponentMuted, setIsOpponentMuted] = useState(false);
  const isOpponentMutedRef = useRef(isOpponentMuted);
  isOpponentMutedRef.current = isOpponentMuted;
  const applyOpponentMuteRef = useRef<((muted: boolean) => void) | null>(null);
  const isMiniOrPip = Boolean(isMinimized || isInPip);
  const resumePkMediaRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!socket) return;
    const onPkEnd = (data: any) => {
      if (!acceptPkEvent(data)) return;
      if (data.battleId && battleId && data.battleId !== battleId) return;
      setIsFinished(true);
      if (typeof data.scoreA === 'number') {
        setLiveScoreA((prev) => Math.max(prev, data.scoreA));
      }
      if (typeof data.scoreB === 'number') {
        setLiveScoreB((prev) => Math.max(prev, data.scoreB));
      }
      if (data.winnerSide) {
        setServerWinnerSide(data.winnerSide);
      }
      if (data.forfeit) {
        setIsForfeited(true);
        setForfeitData({
          forfeitedBy: data.forfeitedBy,
          forfeitedNickname: data.forfeitedNickname,
          winnerNickname: data.winnerNickname,
          bonusPoints: data.bonusPoints || 300,
        });
      }
    };
    socket.on('pk:live:end', onPkEnd);
    return () => {
      socket.off('pk:live:end', onPkEnd);
    };
  }, [socket, battleId]);

  const ownHost = perspectiveView.own;
  const opponentHost = perspectiveView.opponent;
  const ownScore = isSideA ? liveScoreA : liveScoreB;
  const opponentScore = isSideA ? liveScoreB : liveScoreA;
  const leftScore = liveScoreA;
  const rightScore = liveScoreB;
  const totalScore = leftScore + rightScore;
  const leadDiff = Math.abs(leftScore - rightScore);
  const leadSide = leftScore > rightScore ? 'left' : rightScore > leftScore ? 'right' : 'tie';
  const winner = serverWinnerSide === 'A'
    ? 'left'
    : serverWinnerSide === 'B'
    ? 'right'
    : leftScore > rightScore
    ? 'left'
    : rightScore > leftScore
    ? 'right'
    : 'tie';

  // Monotonically growing gauge bar:
  // Each host's progress bar ONLY GROWS as their score increases, and NEVER shrinks backwards!
  const getFillPercentage = (score: number) => {
    if (score <= 0) return 0;
    // Starts at 8% with first score, smoothly climbs toward center (max 46%), never goes down!
    return Math.min(46, Math.max(8, Math.round(8 + Math.log10(Math.max(1, score / 50) + 1) * 32)));
  };

  const leftFillPct = getFillPercentage(leftScore);
  const rightFillPct = getFillPercentage(rightScore);

  // Real Dynamic Viewer Count calculation (per host & merged)
  const [liveLeftViewers, setLiveLeftViewers] = useState<number>(
    Math.max(0, Number(leftHost.viewerCount) || 0)
  );
  const [liveRightViewers, setLiveRightViewers] = useState<number>(
    Math.max(0, Number(rightHost.viewerCount) || 0)
  );

  useEffect(() => {
    setLiveLeftViewers(Math.max(0, Number(leftHost.viewerCount) || 0));
  }, [leftHost.viewerCount]);

  useEffect(() => {
    setLiveRightViewers(Math.max(0, Number(rightHost.viewerCount) || 0));
  }, [rightHost.viewerCount]);

  useEffect(() => {
    if (!socket) return;
    const onPkViewerCount = ({ streamId, count, side }: any) => {
      const num = Math.max(0, Number(count) || 0);
      if (side === 'left' || streamId === streamIdA) {
        setLiveLeftViewers(num);
      } else if (side === 'right' || streamId === streamIdB) {
        setLiveRightViewers(num);
      }
    };
    socket.on('pk:live:viewer-count', onPkViewerCount);
    return () => {
      socket.off('pk:live:viewer-count', onPkViewerCount);
    };
  }, [socket, streamIdA, streamIdB]);

  const leftViewers = liveLeftViewers;
  const rightViewers = liveRightViewers;
  const mergedViewerCount = leftViewers + rightViewers;

  const formatViewerNumber = (count: number) => {
    if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
    if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
    return count.toString();
  };

  // Sync isBattleFinished if server ends battle
  useEffect(() => {
    if (isBattleFinished) {
      setIsFinished(true);
    }
  }, [isBattleFinished]);

  // Main countdown timer (timed mode) or upward elapsed timer (No Time / unlimited mode)
  useEffect(() => {
    if (unlimitedTimeMode) {
      if (pkBattle?.startedAt) {
        const parsedStart = new Date(pkBattle.startedAt).getTime();
        if (!isNaN(parsedStart)) startTimeRef.current = parsedStart;
      }
      const tickElapsed = () => {
        setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startTimeRef.current) / 1000)));
      };
      tickElapsed();
      const interval = setInterval(tickElapsed, 1000);
      return () => clearInterval(interval);
    }

    if (endsAt) {
      const parsed = new Date(endsAt).getTime();
      if (!isNaN(parsed) && parsed > Date.now()) {
        targetEndTimeRef.current = parsed;
      }
    }

    const tick = () => {
      const remaining = Math.max(0, Math.ceil((targetEndTimeRef.current - Date.now()) / 1000));
      setTimeLeft(remaining);

      if (remaining <= 0) {
        setIsFinished(true);
        if (onEndPKRef.current) {
          onEndPKRef.current();
        }
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [battleId, endsAt, unlimitedTimeMode, pkBattle?.startedAt]);

  // Auto-close countdown when finished (closes back to normal live after 5s)
  useEffect(() => {
    if (!isFinished) return;
    setAutoCloseCountdown(5);

    const closeInterval = setInterval(() => {
      setAutoCloseCountdown((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(closeInterval);
          if (onQuitPKRef.current) {
            onQuitPKRef.current();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(closeInterval);
  }, [isFinished]);

  // Format MM:SS
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const showToast = useUIStore((s) => s.showToast);
  const [rewardSecondsLeft, setRewardSecondsLeft] = useState<number>(600);
  const [rewardClaiming, setRewardClaiming] = useState(false);

  useEffect(() => {
    if (rewardClaimed) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') {
        setRewardSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
      }
    }, 1000);
    return () => clearInterval(t);
  }, [rewardClaimed]);

  const handleClaimReward = async () => {
    if (rewardClaimed || rewardClaiming || !battleId) return;
    setRewardClaiming(true);
    try {
      const res = await pkApi.claimReward(battleId);
      const reward = res?.reward ?? res?.coins ?? 0;
      setRewardClaimed(true);
      showToast(`Claimed ${reward} coins watch reward!`, 'success');
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Reward not ready yet', 'info');
    } finally {
      setRewardClaiming(false);
    }
  };
  const [hasGivenPkLove, setHasGivenPkLove] = useState(false);
  const syntheticStreamRef = useRef<MediaStream | null>(null);

  // Immediately toggle host PK video box visibility when host manually toggles Camera On/Off
  useEffect(() => {
    if (!isCurrentHost) return;
    const myContainerId =
      maxParticipants >= 3
        ? mySlotIdx === 0
          ? 'pk-video-left'
          : mySlotIdx === 1
          ? 'pk-video-right'
          : mySlotIdx >= 2
          ? `pk-video-slot-${mySlotIdx}`
          : ''
        : mySide === 'left'
        ? 'pk-video-left'
        : 'pk-video-right';
    const myContainer = myContainerId ? document.getElementById(myContainerId) : null;
    if (!myContainer) return;
    const isMyExtra = maxParticipants >= 3 && mySlotIdx >= 2;
    if (!cameraOn) {
      myContainer.classList.remove('bg-black');
      if (isMyExtra) setExtraVideoReady((prev) => ({ ...prev, [mySlotIdx]: false }));
      else if (myContainerId === 'pk-video-left') setLeftVideoReady(false);
      else setRightVideoReady(false);
      myContainer.querySelectorAll('video').forEach((v) => {
        v.style.display = 'none';
      });
    } else {
      myContainer.querySelectorAll('video').forEach((v) => {
        v.style.display = 'block';
        if (v.readyState >= 2 && v.videoWidth > 0) {
          myContainer.classList.add('bg-black');
          if (isMyExtra) setExtraVideoReady((prev) => ({ ...prev, [mySlotIdx]: true }));
          else if (myContainerId === 'pk-video-left') setLeftVideoReady(true);
          else setRightVideoReady(true);
        }
        if (v.paused) {
          v.play().catch(() => {});
        }
      });
    }
  }, [cameraOn, isCurrentHost, mySide, maxParticipants, mySlotIdx]);

  useEffect(() => {
    setHasGivenPkLove(false);
    setIsOpponentMuted(false);
    isOpponentMutedRef.current = false;
    boundContainerTracksRef.current.clear();
    remoteVideoMapRef.current.clear();
    setRemoteTracksMap({});
    setLeftVideoReady(false);
    setRightVideoReady(false);
    setExtraVideoReady({});
  }, [battleId]);

  const [showWishModal, setShowWishModal] = useState(false);
  const [overlayRoomLevel, setOverlayRoomLevel] = useState<{ level: number; progressPercent: number }>({
    level: (ownHost as any)?.liveLevel || ownHost.level || 1,
    progressPercent: 0,
  });
  const [overlayWish, setOverlayWish] = useState<RoomWishState | null>(null);
  const [overlayGlobalFeed, setOverlayGlobalFeed] = useState<GlobalFeedMessage[]>([]);
  const [overlayRoomEvents, setOverlayRoomEvents] = useState<RoomSystemMessage[]>([]);

  useEffect(() => {
    const rid = currentStreamId || (isSideA ? streamIdA : streamIdB);
    if (!rid) return;
    let cancelled = false;
    roomOverlayApi
      .getState('live', rid)
      .then((res) => {
        if (cancelled) return;
        const d = res.data?.data;
        if (d?.roomLevel) {
          setOverlayRoomLevel({
            level: Number(d.roomLevel.level) || 1,
            progressPercent: Number(d.roomLevel.progressPercent) || 0,
          });
        }
        if (d && 'wish' in d) {
          setOverlayWish(d.wish ?? null);
        }
        if (Array.isArray(d?.recentGlobalFeed)) {
          setOverlayGlobalFeed(d.recentGlobalFeed);
        }
        if (Array.isArray(d?.recentRoomEvents)) {
          setOverlayRoomEvents(d.recentRoomEvents);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentStreamId, isSideA, streamIdA, streamIdB]);

  useEffect(() => {
    if (!socket) return;
    const onLevel = (payload: any) => {
      if (!payload) return;
      setOverlayRoomLevel({
        level: Number(payload.level) || 1,
        progressPercent: Number(payload.progressPercent) || 0,
      });
    };
    const onWish = (payload: RoomWishState | null) => {
      setOverlayWish(payload ?? null);
    };
    socket.on('room:level-update', onLevel);
    socket.on('room:wish-update', onWish);
    return () => {
      socket.off('room:level-update', onLevel);
      socket.off('room:wish-update', onWish);
    };
  }, [socket]);

  const handleToggleOpponentMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsOpponentMuted((prev) => {
      const next = !prev;
      isOpponentMutedRef.current = next;
      applyOpponentMuteRef.current?.(next);
      socket?.emit('pk:opponentAudioMute', {
        battleId,
        roomId: currentStreamId || (isSideA ? streamIdA : streamIdB),
        muted: next,
      });
      showToast(next ? 'Opponent speaker muted' : 'Opponent speaker unmuted', 'info');
      return next;
    });
  };

  useEffect(() => {
    if (!socket) return;
    const myRoomId = String(currentStreamId || (isSideA ? streamIdA : streamIdB) || '');
    const onOppMute = (data: { roomId?: string; muted?: boolean }) => {
      if (!isCurrentHostRef.current) return;
      if (data?.roomId && myRoomId && String(data.roomId) !== myRoomId) return;
      const muted = Boolean(data?.muted);
      setIsOpponentMuted(muted);
      isOpponentMutedRef.current = muted;
      applyOpponentMuteRef.current?.(muted);
    };
    socket.on('pk:opponentAudioMute', onOppMute);
    return () => {
      socket.off('pk:opponentAudioMute', onOppMute);
    };
  }, [socket, currentStreamId, isSideA, streamIdA, streamIdB]);

  const handleHeartClick = () => {
    onLike?.();

    if (hasGivenPkLove) {
      showToast('You already sent your Love points for this battle! (1 per battle) ÃƒÂ¢Ã‚ÂÃ‚Â¤ÃƒÂ¯Ã‚Â¸Ã‚Â', 'info');
      return;
    }

    setHasGivenPkLove(true);
    const targetSide = selectedSide === 'left' ? 'A' : 'B';
    const targetNickname = selectedSide === 'left' ? leftHost.nickname : rightHost.nickname;
    const targetStream = selectedSide === 'left' ? streamIdA : streamIdB;

    if (socket && battleId) {
      socket.emit('pk:live:like', {
        battleId,
        side: targetSide,
        streamId: targetStream,
      });
    }
    showToast(`+100 PK Points sent to ${targetNickname}! ÃƒÂ¢Ã‚ÂÃ‚Â¤ÃƒÂ¯Ã‚Â¸Ã‚Â`, 'success');
  };

  const handleHostQuitClick = () => {
    if (isFinished) {
      onQuitPK?.();
      return;
    }
    setShowQuitConfirm(true);
  };

  const handleConfirmQuit = () => {
    setShowQuitConfirm(false);
    if (socket && battleId) {
      socket.emit('pk:live:battle:leave', { battleId });
    }
  };

  const opponentChannel = isSideA
    ? agoraChannelB || pkBattle?.agoraChannelB || pkBattle?.hostB?.agoraChannel || (streamIdBStr ? `stream_${streamIdBStr}` : '')
    : agoraChannelA || pkBattle?.agoraChannelA || pkBattle?.hostA?.agoraChannel || (streamIdAStr ? `stream_${streamIdAStr}` : '');

  const opponentToken = isSideA
    ? agoraTokenB || pkBattle?.agoraTokenB || pkBattle?.hostB?.agoraToken || ''
    : agoraTokenA || pkBattle?.agoraTokenA || pkBattle?.hostA?.agoraToken || '';

  const opponentTokenRef = useRef(opponentToken);
  opponentTokenRef.current = opponentToken;

  // PK Dual-Video Streaming (Agora Subscribe-Only Primary + WebRTC Fallback Only If Agora Fails)
  useEffect(() => {
    let isCancelled = false;
    let opponentPc: RTCPeerConnection | null = null;
    let agoraSubClient: any = null;
    let isAgoraJoined = false;
    let isAgoraAudioActive = false;
    let isAgoraVideoActive = false;
    let fallbackStarted = false;
    let agoraRetryTimer: ReturnType<typeof setTimeout> | null = null;
    let fallbackWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
    let webrtcRetryTimer: ReturnType<typeof setInterval> | null = null;
    const sendingPcs = new Map<string, RTCPeerConnection>();
    const subscribingKeys = new Set<string>();
    const activeVideoTracks = new Map<string, any>();

    const stopWebRtcAudio = () => {
      const audioEl = document.getElementById('pk-remote-webrtc-audio') as HTMLAudioElement | null;
      if (audioEl) {
        try {
          audioEl.pause();
          audioEl.srcObject = null;
          audioEl.remove();
        } catch {}
      }
    };

    const leftContainer = document.getElementById('pk-video-left');
    const rightContainer = document.getElementById('pk-video-right');

    if (!leftContainer || !rightContainer) return;

    // Helper to keep a PK <video> layer opaque once frames arrive and auto-resume if Android WebView pauses it
    const attachVideoPlaybackGuards = (v: HTMLVideoElement, container: HTMLElement, kind: 'local' | 'remote') => {
      if (v.dataset.pkGuardAttached === '1') return;
      v.dataset.pkGuardAttached = '1';

      const markActiveBacking = () => {
        if (isCancelled) return;
        if (kind === 'local' && isCurrentHostRef.current && !cameraOnRef.current) return;
        if (v.videoWidth > 0 || v.readyState >= 2) {
          container.classList.add('bg-black');
          if (container.id === 'pk-video-left') setLeftVideoReady(true);
          else if (container.id === 'pk-video-right') setRightVideoReady(true);
          else if (container.id === 'pk-video-slot-2') setExtraVideoReady((prev) => ({ ...prev, 2: true }));
          else if (container.id === 'pk-video-slot-3') setExtraVideoReady((prev) => ({ ...prev, 3: true }));
        }
      };

      v.addEventListener('loadedmetadata', markActiveBacking);
      v.addEventListener('loadeddata', markActiveBacking);
      v.addEventListener('canplay', markActiveBacking);
      v.addEventListener('playing', markActiveBacking);
      v.addEventListener('pause', () => {
        if (isCancelled || !v.isConnected) return;
        if (kind === 'local' && isCurrentHostRef.current && !cameraOnRef.current) return;
        const src = v.srcObject as MediaStream | null;
        const vTrack = src?.getVideoTracks?.()[0];
        if (vTrack && vTrack.readyState !== 'live') return;
        console.warn('[PK-DEBUG] unexpected <video> pause detected ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â auto-resuming:', {
          ts: Date.now(),
          containerId: container.id,
          kind,
        });
        v.play().catch(() => {});
      });

      markActiveBacking();
    };

    // Helper to safely play a MediaStream inside a container without moving existing nodes
    const renderStreamInContainer = (
      container: HTMLElement,
      stream: MediaStream,
      isMuted: boolean = true,
      kind: 'local' | 'remote' = 'local'
    ) => {
      if (!container || !stream) return;

      // Never overwrite an active Agora video player with WebRTC or canvas fallback
      const activeAgoraVideo = container.querySelector('video.agora_video_player, .agora_video_player video') as HTMLVideoElement | null;
      if (activeAgoraVideo && activeAgoraVideo.readyState >= 2 && !activeAgoraVideo.paused) {
        return;
      }

      let videoEl = container.querySelector('video:not(.agora_video_player):not(.agora_video_player video)') as HTMLVideoElement | null;
      if (!videoEl) {
        videoEl = document.createElement('video');
        videoEl.autoplay = true;
        videoEl.muted = true;
        videoEl.defaultMuted = true;
        videoEl.playsInline = true;
        videoEl.controls = false;
        videoEl.poster = TRANSPARENT_VIDEO_POSTER;
        videoEl.disablePictureInPicture = true;
        (videoEl as any).disableRemotePlayback = true;
        videoEl.removeAttribute('controls');
        videoEl.setAttribute('controlsList', 'nodownload noplaybackrate noremoteplayback');
        videoEl.setAttribute('playsinline', 'true');
        videoEl.setAttribute('webkit-playsinline', 'true');
        videoEl.setAttribute('autoplay', 'true');
        videoEl.style.width = '100%';
        videoEl.style.height = '100%';
        videoEl.style.objectFit = 'cover';
        videoEl.style.pointerEvents = 'none';
        videoEl.style.backfaceVisibility = 'hidden';
        videoEl.className = 'w-full h-full object-cover';
        if (kind === 'local') {
          videoEl.dataset.pkLocal = '1';
        }
        container.appendChild(videoEl);
      } else if (kind === 'local') {
        videoEl.dataset.pkLocal = '1';
      } else if (videoEl.dataset.pkLocal === '1') {
        delete videoEl.dataset.pkLocal;
      }

      attachVideoPlaybackGuards(videoEl, container, kind);

      const existingStream = videoEl.srcObject as MediaStream | null;
      const existingTrack = existingStream?.getVideoTracks?.()[0];
      const nextTrack = stream.getVideoTracks?.()[0];
      const sameLiveTrack = Boolean(
        existingTrack &&
        nextTrack &&
        existingTrack.id === nextTrack.id &&
        existingTrack.readyState === 'live'
      );
      const srcChanged = !sameLiveTrack && videoEl.srcObject !== stream;
      if (srcChanged) {
        console.log('[CAM-DEBUG] PKBattleView attaching stream to container:', {
          ts: Date.now(),
          containerId: container.id,
          isMuted,
          trackId: nextTrack?.id,
        });
        videoEl.srcObject = stream;
      }
      if (srcChanged || videoEl.paused) {
        videoEl.play().catch(() => {
          videoEl.muted = true;
          videoEl.play().catch(() => {});
        });
      }
      if (nextTrack && nextTrack.readyState === 'live' && !(kind === 'local' && isCurrentHostRef.current && !cameraOnRef.current)) {
        container.classList.add('bg-black');
        if (container.id === 'pk-video-left') setLeftVideoReady(true);
        else if (container.id === 'pk-video-right') setRightVideoReady(true);
        else if (container.id === 'pk-video-slot-2') setExtraVideoReady((prev) => ({ ...prev, 2: true }));
        else if (container.id === 'pk-video-slot-3') setExtraVideoReady((prev) => ({ ...prev, 3: true }));
      }

      // Handle unmuted audio via a separate hidden audio element to strictly prevent browser video autoplay blocking
      // Never play WebRTC audio if Agora audio is already active (prevents double-audio echo!)
      if (!isMuted && !isAgoraAudioActive && stream.getAudioTracks().length > 0) {
        let audioEl = document.getElementById('pk-remote-webrtc-audio') as HTMLAudioElement;
        if (!audioEl) {
          audioEl = document.createElement('audio');
          audioEl.id = 'pk-remote-webrtc-audio';
          audioEl.autoplay = true;
          document.body.appendChild(audioEl);
        }
        audioEl.srcObject = new MediaStream(stream.getAudioTracks());
        audioEl.muted = isOpponentMutedRef.current;
        audioEl.volume = isOpponentMutedRef.current ? 0 : 1;
        audioEl.play().catch(() => {});
      }
    };

    // Helper to resolve the live local/room media stream (reusing existing tracks, never re-creating camera)
    const getActiveLocalStream = (): MediaStream | null => {
      const currentLocalStream = localMediaStreamRef.current;
      if (currentLocalStream && currentLocalStream.getTracks().length > 0) {
        const vTrack = currentLocalStream.getVideoTracks()[0];
        if (vTrack && vTrack.readyState === 'live') {
          return currentLocalStream;
        }
      }
      if (typeof document !== 'undefined') {
        const agoraAreaEl = document.getElementById('agora-video-area');
        if (agoraAreaEl) {
          const videos = agoraAreaEl.querySelectorAll('video');
          for (let i = 0; i < videos.length; i++) {
            const v = videos[i] as HTMLVideoElement;
            const srcObj = v.srcObject as any;
            if (
              srcObj &&
              typeof srcObj.getVideoTracks === 'function' &&
              srcObj.getVideoTracks().some((t: any) => t.readyState === 'live')
            ) {
              return srcObj as MediaStream;
            }
          }
        }
      }
      return null;
    };

    // Extract a stable video-only MediaStream so Android WebView never ties muted local <video> to audio focus
    const toVideoOnlyStream = (stream: MediaStream): MediaStream => {
      const vTrack = stream.getVideoTracks().find((t) => t.readyState === 'live') || stream.getVideoTracks()[0];
      if (!vTrack) return stream;
      if (stream.getAudioTracks().length === 0) return stream;
      const cached = videoOnlyStreamCacheRef.current;
      if (cached && cached.trackId === vTrack.id) {
        return cached.stream;
      }
      const next = new MediaStream([vTrack]);
      videoOnlyStreamCacheRef.current = { trackId: vTrack.id, stream: next };
      return next;
    };

    // 1. Render Current Side Stream (Host's own camera or Audience's current room host stream)
    let streamRendered = false;
    const renderMyStream = () => {
      if (isCancelled) return;
      // For Audience viewers in 3P/4P Unified Team PK, teamClient subscribes & renders ALL slots (0..3) cleanly by agoraUid
      if (useUnifiedTeamRtcRef.current && !isCurrentHostRef.current) return;
      const mySide = mySideRef.current;
      const slotIdx = mySlotIdxRef.current;
      if (useUnifiedTeamRtcRef.current && slotIdx < 0) return;
      const myContainerId = useUnifiedTeamRtcRef.current
        ? 'pk-video-left'
        : mySide === 'left'
        ? 'pk-video-left'
        : 'pk-video-right';
      // Ensure local <video> element is NEVER left behind in any other PK slot container
      // (strictly match data-pk-local="1" so remote Agora or fallback <video> elements are NEVER removed!)
      ['pk-video-left', 'pk-video-right', 'pk-video-slot-2', 'pk-video-slot-3'].forEach((cid) => {
        if (cid !== myContainerId) {
          const otherEl = document.getElementById(cid);
          otherEl?.querySelectorAll('video[data-pk-local="1"]').forEach((v) => v.remove());
        }
      });
      const myContainer = document.getElementById(myContainerId) || (mySide === 'left' ? leftContainer : rightContainer);
      // Audio-only live stays cleanly in Audio Mode in PK (show host avatar, never create fake canvas video)
      if (isMySideVoiceOnlyRef.current) {
        myContainer.classList.remove('bg-black');
        myContainer.querySelectorAll('video').forEach((v) => v.remove());
        return;
      }
      if (isCurrentHostRef.current && !cameraOnRef.current) {
        myContainer.classList.remove('bg-black');
        return;
      }
      const activeStream = getActiveLocalStream();
      const shouldMute = true; // Always mute local side clone to avoid audio echoing
      if (activeStream && activeStream.getVideoTracks().length > 0) {
        renderStreamInContainer(myContainer, toVideoOnlyStream(activeStream), shouldMute, 'local');
        streamRendered = true;
      } else if (!streamRendered) {
        if (!syntheticStreamRef.current) {
          syntheticStreamRef.current = createLiveCanvasStream(
            mySide === 'left' ? leftNicknameRef.current : rightNicknameRef.current
          );
        }
        renderStreamInContainer(myContainer, syntheticStreamRef.current, shouldMute, 'local');
      }
    };

    renderMyStream();
    const intervalCheck = setInterval(renderMyStream, 1500);

    // Helper to tear down PK Agora subscriber client safely (does NOT touch host's main Agora client)
    const cleanupAgoraSub = async () => {
      const client = agoraSubClient;
      agoraSubClient = null;
      const wasJoined = isAgoraJoined;
      isAgoraJoined = false;
      isAgoraAudioActive = false;
      isAgoraVideoActive = false;
      subscribingKeys.clear();
      activeVideoTracks.clear();
      if (!client) return;
      try {
        // Best-effort unsubscribe all remote users before leaving
        if (Array.isArray(client.remoteUsers)) {
          for (const u of client.remoteUsers) {
            try {
              u.videoTrack?.stop?.();
              u.audioTrack?.stop?.();
              await client.unsubscribe(u).catch(() => {});
            } catch {}
          }
        }
        client.removeAllListeners();
        if (wasJoined) {
          await client.leave().catch(() => {});
        }
      } catch {}
    };

    // Helper to stop WebRTC opponent fallback receiver (when Agora takes over or on cleanup)
    const stopWebRtcReceiver = () => {
      if (webrtcRetryTimer) {
        clearInterval(webrtcRetryTimer);
        webrtcRetryTimer = null;
      }
      stopWebRtcAudio();
      if (opponentPc) {
        try {
          opponentPc.close();
        } catch {}
        opponentPc = null;
      }
    };

    // 3. Connect to the OPPONENT stream via Dedicated PK WebRTC Signaling (True fallback ONLY when Agora fails)
    const RTC_CONFIG: RTCConfiguration = {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
        { urls: 'stun:stun.cloudflare.com:3478' },
        { urls: 'turn:openrelay.metered.ca:80', username: 'openrelay', credential: 'openrelay' },
        { urls: 'turn:openrelay.metered.ca:443', username: 'openrelay', credential: 'openrelay' },
        { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelay', credential: 'openrelay' },
      ],
    };

    const pendingRemoteCandidates: RTCIceCandidateInit[] = [];
    const senderCandidateQueues = new Map<string, RTCIceCandidateInit[]>();
    let remoteHostSocketId: string | null = null;

    const setupReceiverPc = (fromSocketId: string): RTCPeerConnection => {
      if (opponentPc) {
        try {
          opponentPc.close();
        } catch {}
        opponentPc = null;
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      opponentPc = pc;
      remoteHostSocketId = fromSocketId;

      try {
        pc.addTransceiver('video', { direction: 'recvonly' });
        pc.addTransceiver('audio', { direction: 'recvonly' });
      } catch {}

      pc.ontrack = (event) => {
        if (isCancelled) return;
        const targetContainer = opponentSideRef.current === 'left' ? leftContainer : rightContainer;
        if (!targetContainer) return;

        // If Agora audio is already active, ignore WebRTC audio track to prevent echo
        if (event.track.kind === 'audio' && isAgoraAudioActive) {
          return;
        }

        // Never overwrite an active Agora video player with WebRTC fallback
        const activeAgoraVideo = targetContainer.querySelector('video.agora_video_player, .agora_video_player video') as HTMLVideoElement | null;
        if (activeAgoraVideo && activeAgoraVideo.readyState >= 2 && !activeAgoraVideo.paused) {
          return;
        }

        const stream = event.streams[0] || new MediaStream([event.track]);
        renderStreamInContainer(targetContainer, stream, isAgoraAudioActive, 'remote');
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && remoteHostSocketId && socket) {
          socket.emit('pk:signal:candidate', {
            toSocketId: remoteHostSocketId,
            candidate: event.candidate,
            battleId,
            streamId: opponentStreamId,
          });
        }
      };

      return pc;
    };

    const startWebRtcFallback = (reason: string) => {
      if (isCancelled || fallbackStarted || !socket || !opponentStreamId) return;
      fallbackStarted = true;
      console.warn('[PK-DEBUG] fallback-start:', { reason, battleId, opponentChannel, opponentStreamId });

      // Ensure Agora opponent client is stopped before starting WebRTC fallback so they never compete
      cleanupAgoraSub();

      socket.emit('pk:signal:request-stream', {
        streamId: opponentStreamId,
        targetHostId: opponentHostIdRef.current,
        battleId,
      });

      webrtcRetryTimer = setInterval(() => {
        if (isCancelled) return;
        const targetContainer = opponentSideRef.current === 'left' ? leftContainer : rightContainer;
        const video = targetContainer?.querySelector('video') as HTMLVideoElement | null;
        if (video && video.paused) {
          video.muted = true;
          video.play().catch(() => {});
        }
        const isPlaying = video && !video.paused && video.readyState >= 2;
        if (!isPlaying) {
          socket.emit('pk:signal:request-stream', {
            streamId: opponentStreamId,
            targetHostId: opponentHostIdRef.current,
            battleId,
          });
        }
      }, 3500);
    };

    // 2. Connect to OPPONENT stream via Agora Multi-Channel (Primary - Subscribe-Only Client)
    const subscribeAndPlayRemoteUser = async (
      client: any,
      user: any,
      mediaType: 'video' | 'audio',
      source: 'user-published' | 'remoteUsers'
    ) => {
      if (isCancelled || agoraSubClient !== client || fallbackStarted) return;
      const uidStr = String(user.uid);
      const numUid = Number(user.uid);
      // Co-speaker guests join with UIDs 2,000,000..9,999,999 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â isolate them strictly to their own host's room
      // so the opposite side of the PK battle never hears opponent co-speakers.
      if (Number.isFinite(numUid) && numUid >= 2000000 && numUid < 10000000) {
        console.log('[PK-DEBUG] Skipping opponent guest co-speaker (isolated to opponent room):', { uid: uidStr, mediaType });
        return;
      }
      const lockKey = `${uidStr}:${mediaType}`;
      if (subscribingKeys.has(lockKey)) return;

      const targetContainer = opponentSideRef.current === 'left' ? leftContainer : rightContainer;
      if (mediaType === 'video' && user.videoTrack?.isPlaying && targetContainer) {
        const existingAgoraVid = targetContainer.querySelector('video.agora_video_player, .agora_video_player video') as HTMLVideoElement | null;
        if (existingAgoraVid && !existingAgoraVid.paused && existingAgoraVid.readyState >= 2) {
          return;
        }
      }
      if (mediaType === 'audio' && user.audioTrack?.isPlaying) {
        return;
      }

      subscribingKeys.add(lockKey);
      try {
        await client.subscribe(user, mediaType);
        pkDebugCollectorRef.current.subscribeResults[uidStr] = `ok(${mediaType})`;
        if (isCancelled || agoraSubClient !== client || fallbackStarted) return;

        if (mediaType === 'video' && user.videoTrack) {
          remoteVideoMapRef.current.set(Number(user.uid), user.videoTrack);
          setOpponentRemoteVideoTrack(user.videoTrack);
          activeVideoTracks.set(uidStr, user.videoTrack);
        }
        const liveTargetContainer =
          document.getElementById(opponentSideRef.current === 'left' ? 'pk-video-left' : 'pk-video-right') ||
          targetContainer;
        if (mediaType === 'video' && liveTargetContainer && user.videoTrack) {
          // If this exact track is already playing inside a <video> in liveTargetContainer, do NOTHING
          if (user.videoTrack.isPlaying && liveTargetContainer.querySelector('video')) {
            return;
          }

          // Stop any WebRTC fallback so it can never stack on top of Agora
          stopWebRtcReceiver();
          if (fallbackWatchdogTimer) {
            clearTimeout(fallbackWatchdogTimer);
            fallbackWatchdogTimer = null;
          }

          // Stop previous Agora player cleanly before re-playing so Agora re-creates <video> instead of leaving an empty .agora_video_player
          if (user.videoTrack.isPlaying) {
            try { user.videoTrack.stop(); } catch {}
          }

          try {
            const mountedEl = await waitForMountedNonZeroContainer(
              liveTargetContainer.id || (opponentSideRef.current === 'left' ? 'pk-video-left' : 'pk-video-right'),
              () => isCancelled || agoraSubClient !== client || fallbackStarted
            );
            const targetEl = mountedEl || liveTargetContainer;
            if (!mountedEl && (!targetEl || !targetEl.isConnected)) return;
            targetEl.innerHTML = '';
            user.videoTrack.play(targetEl, { fit: 'cover' });
            isAgoraVideoActive = true;
            pkDebugCollectorRef.current.events.push(`play:ok:${targetEl.id}`);
            setTimeout(() => {
              if (!isCancelled && agoraSubClient === client && user.videoTrack && !user.videoTrack.isPlaying && targetEl.isConnected) {
                try {
                  user.videoTrack.stop();
                  targetEl.innerHTML = '';
                  user.videoTrack.play(targetEl, { fit: 'cover' });
                } catch {}
              }
            }, 500);
            waitForLiveVideoFrame(
              targetEl,
              () => {
                if (targetEl.id === 'pk-video-left') setLeftVideoReady(true);
                else if (targetEl.id === 'pk-video-right') setRightVideoReady(true);
              },
              () => isCancelled || agoraSubClient !== client || fallbackStarted
            );
            console.log('[PK-RTC] track-play started:', { uid: uidStr, mediaType: 'video', source, channel: opponentChannel });
          } catch (playErr: any) {
            pkDebugCollectorRef.current.events.push(`play:err:${playErr?.message || 'fail'}`);
            console.error('[PK-RTC] track-play failure:', { uid: uidStr, mediaType: 'video', source, err: playErr });
          }

          // Ensure WebView attributes prevent native play icon overlays & auto-resume if Android WebView pauses
          const configureAgoraVideos = () => {
            const videos = targetContainer.querySelectorAll('video');
            videos.forEach((v) => {
              v.muted = true;
              v.defaultMuted = true;
              v.playsInline = true;
              v.controls = false;
              v.poster = TRANSPARENT_VIDEO_POSTER;
              v.disablePictureInPicture = true;
              (v as any).disableRemotePlayback = true;
              v.removeAttribute('controls');
              v.setAttribute('controlsList', 'nodownload noplaybackrate noremoteplayback');
              v.setAttribute('playsinline', 'true');
              v.setAttribute('webkit-playsinline', 'true');
              v.setAttribute('autoplay', 'true');
              v.style.width = '100%';
              v.style.height = '100%';
              v.style.objectFit = 'cover';
              v.style.pointerEvents = 'none';
              v.style.backfaceVisibility = 'hidden';
              attachVideoPlaybackGuards(v, targetContainer, 'remote');
              if (!isCancelled && v.isConnected && v.paused) {
                v.play().catch(() => {});
              }
            });
          };
          configureAgoraVideos();
          setTimeout(() => {
            if (!isCancelled) configureAgoraVideos();
          }, 150);
          if (typeof MutationObserver !== 'undefined') {
            const obs = new MutationObserver(() => {
              if (isCancelled) {
                obs.disconnect();
                return;
              }
              configureAgoraVideos();
            });
            obs.observe(targetContainer, { childList: true, subtree: true });
            setTimeout(() => obs.disconnect(), 4000);
          }
        }

        if (mediaType === 'audio' && user.audioTrack) {
          isAgoraAudioActive = true;
          stopWebRtcAudio();
          const effectiveMuted = isCurrentHostRef.current ? isOpponentMutedRef.current : false;
          try {
            const audioCtx = (AgoraRTC as any)?.audioContext;
            if (audioCtx && audioCtx.state === 'suspended') {
              audioCtx.resume?.().catch(() => {});
            }
            user.audioTrack.play();
            if (typeof user.audioTrack.setVolume === 'function') {
              user.audioTrack.setVolume(effectiveMuted ? 0 : 100);
            }
            setTimeout(() => {
              if (!isCancelled && user.audioTrack && !user.audioTrack.isPlaying) {
                try {
                  user.audioTrack.play();
                  user.audioTrack.setVolume?.(effectiveMuted ? 0 : 100);
                } catch {}
              }
            }, 400);
            console.log('[PK-DEBUG] track-play success:', { uid: uidStr, mediaType: 'audio', source, channel: opponentChannel });
          } catch (playErr) {
            console.error('[PK-DEBUG] track-play failure:', { uid: uidStr, mediaType: 'audio', source, err: playErr });
          }
          try {
            const bridge = (window as any).NevoNativeBridge;
            if (typeof bridge?.routeAudioToSpeaker === 'function') {
              bridge.routeAudioToSpeaker();
            }
          } catch {}
        }
      } catch (e: any) {
        pkDebugCollectorRef.current.subscribeResults[uidStr] = `err:${e?.code || e?.message || 'unknown'}`;
        console.warn('[PK-DEBUG] Agora subscribe error:', { uid: uidStr, mediaType, source, err: e });
      } finally {
        subscribingKeys.delete(lockKey);
      }
    };

    const renewPkSubscriberToken = async (client: any, reason: string) => {
      if (isCancelled || agoraSubClient !== client || !socket || !opponentChannel) return;
      try {
        socket.emit(
          'pk:live:renew-token',
          { battleId, channel: opponentChannel },
          async (res: any) => {
            if (isCancelled || agoraSubClient !== client) return;
            if (res?.ok && res?.token) {
              try {
                await client.renewToken(res.token);
                opponentTokenRef.current = res.token;
                console.log('[PK-DEBUG] renewToken succeeded:', { reason, channel: opponentChannel });
              } catch (renewErr) {
                console.warn('[PK-DEBUG] renewToken failed:', { reason, err: renewErr });
              }
            } else {
              console.warn('[PK-DEBUG] renewToken server response error:', res);
            }
          }
        );
      } catch (err) {
        console.warn('[PK-DEBUG] renewToken emit error:', err);
      }
    };

    const setupAgoraSub = async (attempt: number = 1) => {
      if (isCancelled || fallbackStarted) return;
      if (!opponentChannel || !AGORA_APP_ID) {
        startWebRtcFallback('missing-agora-channel-or-appid');
        return;
      }

      // Clean any previous subClient before creating a new one
      await cleanupAgoraSub();
      if (isCancelled || fallbackStarted) return;

      try {
        const client = AgoraRTC.createClient({ mode: 'live', codec: 'vp8' });
        agoraSubClient = client;
        pkDebugCollectorRef.current.clientType = 'sub';
        pkDebugCollectorRef.current.client = client;
        pkDebugCollectorRef.current.channelJoined = opponentChannel;
        pkDebugCollectorRef.current.tokenBuiltForUid = '0 (wildcard subscriber)';
        await client.setClientRole('audience');

        client.on('connection-state-change', (curState: string, prevState: string, reason?: string) => {
          pkDebugCollectorRef.current.connChanges.push(`${prevState}->${curState}(${reason || ''})`);
          console.log('[PK-RTC] connection-state-change:', { prevState, curState, reason, channel: opponentChannel });
        });

        client.on('channel-media-relay-state', (state: number, code: number) => {
          console.log('[PK-RTC] channel-media-relay-state:', { state, code, channel: opponentChannel });
          // State 3 = RELAY_STATE_FAILURE; attempt recovery if not cancelled
          if (state === 3 && !isCancelled && attempt < 3) {
            console.warn('[PK-RTC] Relay error detected, scheduling retry:', { attempt, channel: opponentChannel });
            cleanupAgoraSub().then(() => {
              if (!isCancelled && !fallbackStarted) {
                agoraRetryTimer = setTimeout(() => setupAgoraSub(attempt + 1), 800);
              }
            });
          }
        });

        client.on('exception', (evt: any) => {
          pkDebugCollectorRef.current.events.push(`exc:${evt?.code || evt?.msg || ''}`);
          console.warn('[PK-RTC] exception:', evt);
        });

        client.on('token-privilege-will-expire', () => {
          pkDebugCollectorRef.current.events.push('token-will-expire');
          console.warn('[PK-DEBUG] token-privilege-will-expire:', { channel: opponentChannel });
          renewPkSubscriberToken(client, 'will-expire');
        });

        client.on('token-privilege-did-expire', () => {
          pkDebugCollectorRef.current.events.push('token-did-expire');
          console.warn('[PK-DEBUG] token-privilege-did-expire:', { channel: opponentChannel });
          renewPkSubscriberToken(client, 'did-expire');
        });

        client.on('user-joined', (user: any) => {
          pkDebugCollectorRef.current.events.push(`join:${user.uid}`);
          console.log('[PK-DEBUG] user-joined:', { uid: user.uid, channel: opponentChannel });
        });

        client.on('user-left', (user: any, reason?: string) => {
          pkDebugCollectorRef.current.events.push(`left:${user.uid}`);
          console.log('[PK-DEBUG] user-left:', { uid: user.uid, reason, channel: opponentChannel });
          const uidStr = String(user.uid);
          if (activeVideoTracks.has(uidStr)) {
            activeVideoTracks.delete(uidStr);
            isAgoraVideoActive = activeVideoTracks.size > 0;
            const targetContainer = opponentSideRef.current === 'left' ? leftContainer : rightContainer;
            targetContainer?.classList.remove('bg-black');
            if (opponentSideRef.current === 'left') setLeftVideoReady(false);
            else setRightVideoReady(false);
            targetContainer?.querySelectorAll('.agora_video_player').forEach((el) => el.remove());
          }
        });

        client.on('user-published', async (user: any, mediaType: 'video' | 'audio') => {
          console.log('[PK-DEBUG] user-published:', { uid: user.uid, mediaType, channel: opponentChannel });
          await subscribeAndPlayRemoteUser(client, user, mediaType, 'user-published');
        });

        client.on('user-unpublished', (user: any, mediaType: string) => {
          console.log('[PK-DEBUG] user-unpublished:', { uid: user.uid, mediaType, channel: opponentChannel });
          if (mediaType === 'audio') {
            isAgoraAudioActive = false;
          }
          if (mediaType === 'video') {
            activeVideoTracks.delete(String(user.uid));
            isAgoraVideoActive = activeVideoTracks.size > 0;
            const targetContainer = opponentSideRef.current === 'left' ? leftContainer : rightContainer;
            targetContainer?.classList.remove('bg-black');
            if (opponentSideRef.current === 'left') setLeftVideoReady(false);
            else setRightVideoReady(false);
            targetContainer?.querySelectorAll('.agora_video_player').forEach((el) => el.remove());
          }
        });

        client.on('user-info-updated', (uid: any, msg: string) => {
          const numUid = Number(uid);
          if (Number.isFinite(numUid) && numUid >= 2000000 && numUid < 10000000) return;
          if (msg === 'mute-video') {
            const targetContainer = opponentSideRef.current === 'left' ? leftContainer : rightContainer;
            targetContainer?.classList.remove('bg-black');
            if (opponentSideRef.current === 'left') setLeftVideoReady(false);
            else setRightVideoReady(false);
          } else if (msg === 'unmute-video') {
            const targetContainer = opponentSideRef.current === 'left' ? leftContainer : rightContainer;
            if (activeVideoTracks.has(String(uid)) || targetContainer?.querySelector('video')) {
              targetContainer?.classList.add('bg-black');
              if (opponentSideRef.current === 'left') setLeftVideoReady(true);
              else setRightVideoReady(true);
              targetContainer?.querySelectorAll('video').forEach((v) => {
                if (v.paused) v.play().catch(() => {});
              });
            }
          }
        });

        // Full 32-bit random positive UID (10M..2B) to avoid colliding with host or viewer UIDs
        const subUid = Math.floor(Math.random() * 2000000000) + 10000000;
        pkDebugCollectorRef.current.uidUsed = subUid;
        await serializePkRtcOp(async () => {
          if (isCancelled) return;
          await client.join(
            AGORA_APP_ID,
            opponentChannel,
            opponentTokenRef.current || null,
            subUid
          );
        });
        if (isCancelled) {
          await client.leave().catch(() => {});
          return;
        }
        isAgoraJoined = true;
        console.log('[PK-RTC] Joined opponent channel:', { channel: opponentChannel, subUid, remoteCount: client.remoteUsers?.length || 0 });

        const runCatchUp = async (tag: string) => {
          if (isCancelled || agoraSubClient !== client) return;
          for (const user of client.remoteUsers) {
            if (isCancelled) break;
            if (Number(user.uid) === subUid) continue;
            if (user.hasVideo) {
              console.log('[PK-RTC] Catch-up subscribing remote video:', { uid: user.uid, tag });
              await subscribeAndPlayRemoteUser(client, user, 'video', 'remoteUsers');
            }
            if (user.hasAudio) {
              console.log('[PK-RTC] Catch-up subscribing remote audio:', { uid: user.uid, tag });
              await subscribeAndPlayRemoteUser(client, user, 'audio', 'remoteUsers');
            }
          }
        };

        // Subscribe to any opponent users already publishing before join completed
        await runCatchUp('immediate');
        setTimeout(() => { void runCatchUp('delayed-350ms'); }, 350);
      } catch (err) {
        console.warn(`[PK-RTC] Agora subClient attempt ${attempt}/3 failed:`, err);
        await cleanupAgoraSub();
        if (isCancelled || fallbackStarted) return;
        if (attempt < 3) {
          agoraRetryTimer = setTimeout(() => {
            setupAgoraSub(attempt + 1);
          }, 800);
        } else {
          startWebRtcFallback('agora-join-failed-after-3-attempts');
        }
      }
    };

    if (!useUnifiedTeamRtcRef.current && maxParticipants < 3) {
      setupAgoraSub(1);
    }

    // Register WebRTC signaling listeners (used ONLY if Agora fails/falls back or if peer requests fallback stream)
    let cleanupSocketSignaling: (() => void) | null = null;
    if (socket && opponentStreamId) {
      // Handler when opponent host sends an offer for their stream
      const onOpponentOffer = async ({ fromSocketId, offer }: any) => {
        if (!offer || fromSocketId === socket.id) return;
        // Ignore WebRTC offer if Agora video is already actively playing
        if (isAgoraVideoActive) return;
        try {
          const pc = setupReceiverPc(fromSocketId);
          await pc.setRemoteDescription(new RTCSessionDescription(offer));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);

          socket.emit('pk:signal:answer', {
            toSocketId: fromSocketId,
            answer,
            battleId,
            streamId: opponentStreamId,
          });

          while (pendingRemoteCandidates.length > 0) {
            const cand = pendingRemoteCandidates.shift();
            if (cand) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
          }
        } catch (err) {
          console.warn('[PKBattleView] WebRTC answer error for opponent:', err);
        }
      };

      // Handler when a peer (opponent host or audience) explicitly falls back to WebRTC and requests our stream
      const onPeerJoinedForMe = async ({ peerSocketId, streamId }: any) => {
        if (!isCurrentHostRef.current || !peerSocketId || peerSocketId === socket.id) return;
        const myStreamId = isSideARef.current ? streamIdARef.current : streamIdBRef.current;
        if (streamId && myStreamId && streamId !== myStreamId) return;

        const existingPc = sendingPcs.get(peerSocketId);
        if (
          existingPc &&
          ['connected', 'connecting'].includes(existingPc.connectionState) &&
          existingPc.signalingState !== 'closed'
        ) {
          return;
        }

        let streamToShare = getActiveLocalStream();
        if (!streamToShare || streamToShare.getVideoTracks().length === 0) {
          if (!syntheticStreamRef.current) {
            syntheticStreamRef.current = createLiveCanvasStream(
              mySideRef.current === 'left' ? leftNicknameRef.current : rightNicknameRef.current
            );
          }
          streamToShare = syntheticStreamRef.current;
        }
        if (!streamToShare) return;

        try {
          if (existingPc) {
            try {
              existingPc.close();
            } catch {}
            sendingPcs.delete(peerSocketId);
          }

          const sPc = new RTCPeerConnection(RTC_CONFIG);
          sendingPcs.set(peerSocketId, sPc);

          streamToShare.getTracks().forEach((track) => sPc.addTrack(track, streamToShare!));

          sPc.onicecandidate = (event) => {
            if (event.candidate) {
              socket.emit('pk:signal:candidate', {
                toSocketId: peerSocketId,
                candidate: event.candidate,
                battleId,
                streamId: myStreamId,
              });
            }
          };

          const offer = await sPc.createOffer();
          await sPc.setLocalDescription(offer);
          socket.emit('pk:signal:offer', {
            toSocketId: peerSocketId,
            offer,
            battleId,
            streamId: myStreamId,
          });
        } catch (err) {
          console.warn('[PKBattleView] Failed to broadcast stream to peer:', err);
        }
      };

      const onPkAnswer = async ({ fromSocketId, answer }: any) => {
        const sPc = sendingPcs.get(fromSocketId);
        if (sPc && answer && sPc.signalingState === 'have-local-offer') {
          try {
            await sPc.setRemoteDescription(new RTCSessionDescription(answer));

            const queue = senderCandidateQueues.get(fromSocketId);
            if (queue) {
              while (queue.length > 0) {
                const cand = queue.shift();
                if (cand) {
                  await sPc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
                }
              }
              senderCandidateQueues.delete(fromSocketId);
            }
          } catch (e) {
            console.warn('[PKBattleView] Failed to set remote description on sender:', e);
          }
        }
      };

      const onPkCandidate = async ({ fromSocketId, candidate }: any) => {
        if (!candidate) return;

        if (!remoteHostSocketId || remoteHostSocketId === fromSocketId) {
          if (opponentPc && opponentPc.remoteDescription) {
            try {
              await opponentPc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch {}
          } else {
            pendingRemoteCandidates.push(candidate);
          }
          return;
        }

        const sPc = sendingPcs.get(fromSocketId);
        if (sPc) {
          if (sPc.remoteDescription) {
            try {
              await sPc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch {}
          } else {
            if (!senderCandidateQueues.has(fromSocketId)) {
              senderCandidateQueues.set(fromSocketId, []);
            }
            senderCandidateQueues.get(fromSocketId)!.push(candidate);
          }
        }
      };

      socket.on('pk:signal:offer', onOpponentOffer);
      socket.on('pk:signal:answer', onPkAnswer);
      socket.on('pk:signal:candidate', onPkCandidate);
      socket.on('pk:signal:peer-joined', onPeerJoinedForMe);

      cleanupSocketSignaling = () => {
        socket.off('pk:signal:offer', onOpponentOffer);
        socket.off('pk:signal:answer', onPkAnswer);
        socket.off('pk:signal:candidate', onPkCandidate);
        socket.off('pk:signal:peer-joined', onPeerJoinedForMe);
      };
    }

    const applyOpponentMute = (muted: boolean) => {
      if (agoraSubClient && agoraSubClient.remoteUsers) {
        agoraSubClient.remoteUsers.forEach((u: any) => {
          const numUid = Number(u.uid);
          if (Number.isFinite(numUid) && numUid >= 2000000 && numUid < 10000000) return;
          if (u.audioTrack && typeof u.audioTrack.setVolume === 'function') {
            try {
              u.audioTrack.setVolume(muted ? 0 : 100);
            } catch {}
          }
        });
      }
      const webrtcAudio = document.getElementById('pk-remote-webrtc-audio') as HTMLAudioElement | null;
      if (webrtcAudio) {
        webrtcAudio.muted = muted;
        webrtcAudio.volume = muted ? 0 : 1;
      }
    };

    applyOpponentMuteRef.current = applyOpponentMute;

    // Keep PK audio & mic alive when screen turns off or app goes to background
    const resumePkAudio = () => {
      if (isCancelled) return;
      if (agoraSubClient && agoraSubClient.remoteUsers) {
        agoraSubClient.remoteUsers.forEach((u: any) => {
          const numUid = Number(u.uid);
          if (Number.isFinite(numUid) && numUid >= 2000000 && numUid < 10000000) return;
          if (u.audioTrack && !u.audioTrack.isPlaying) {
            try {
              u.audioTrack.play();
            } catch {}
          }
          if (u.audioTrack && typeof u.audioTrack.setVolume === 'function') {
            try {
              u.audioTrack.setVolume(isOpponentMutedRef.current ? 0 : 100);
            } catch {}
          }
        });
      }
      const webrtcAudio = document.getElementById('pk-remote-webrtc-audio') as HTMLAudioElement | null;
      if (webrtcAudio) {
        webrtcAudio.muted = isOpponentMutedRef.current;
        webrtcAudio.volume = isOpponentMutedRef.current ? 0 : 1;
        if (webrtcAudio.paused && !isAgoraAudioActive) {
          webrtcAudio.play().catch(() => {});
        }
      }
      try {
        const audioCtx = (AgoraRTC as any)?.audioContext;
        if (audioCtx && audioCtx.state === 'suspended') {
          audioCtx.resume?.().catch(() => {});
        }
      } catch {}
      try {
        const bridge = (window as any).NevoNativeBridge;
        if (typeof bridge?.routeAudioToSpeaker === 'function') {
          bridge.routeAudioToSpeaker();
        }
      } catch {}
    };

    const resumeAllPkMedia = () => {
      if (isCancelled) return;
      resumePkAudio();
      [leftContainer, rightContainer].forEach((c) => {
        c?.querySelectorAll('video').forEach((v) => {
          if (v.paused && v.isConnected) {
            v.play().catch(() => {});
          }
        });
      });
    };

    resumePkMediaRef.current = resumeAllPkMedia;

    const onPkVisibilityOrScreen = () => {
      resumeAllPkMedia();
      setTimeout(resumeAllPkMedia, 300);
      setTimeout(resumeAllPkMedia, 800);
    };

    document.addEventListener('visibilitychange', onPkVisibilityOrScreen);
    window.addEventListener('focus', onPkVisibilityOrScreen);
    window.addEventListener('nativeScreenOff', onPkVisibilityOrScreen);
    window.addEventListener('nativeScreenOn', onPkVisibilityOrScreen);
    window.addEventListener('click', resumePkAudio);
    window.addEventListener('touchstart', resumePkAudio);
    window.addEventListener('pointerdown', resumePkAudio);
    (AgoraRTC as any).onAudioAutoplayFailed = () => {
      resumePkAudio();
    };

    return () => {
      isCancelled = true;
      resumePkMediaRef.current = null;
      applyOpponentMuteRef.current = null;
      clearInterval(intervalCheck);
      if (agoraRetryTimer) clearTimeout(agoraRetryTimer);
      if (fallbackWatchdogTimer) clearTimeout(fallbackWatchdogTimer);
      stopWebRtcReceiver();
      document.removeEventListener('visibilitychange', onPkVisibilityOrScreen);
      window.removeEventListener('focus', onPkVisibilityOrScreen);
      window.removeEventListener('nativeScreenOff', onPkVisibilityOrScreen);
      window.removeEventListener('nativeScreenOn', onPkVisibilityOrScreen);
      window.removeEventListener('click', resumePkAudio);
      window.removeEventListener('touchstart', resumePkAudio);
      window.removeEventListener('pointerdown', resumePkAudio);
      cleanupSocketSignaling?.();
      cleanupAgoraSub();
      leftContainer.classList.remove('bg-black');
      rightContainer.classList.remove('bg-black');
      setLeftVideoReady(false);
      setRightVideoReady(false);
      leftContainer.querySelectorAll('.agora_video_player, video').forEach((el) => el.remove());
      rightContainer.querySelectorAll('.agora_video_player, video').forEach((el) => el.remove());
      sendingPcs.forEach((pc) => {
        try {
          pc.close();
        } catch {}
      });
      sendingPcs.clear();
      if (syntheticStreamRef.current) {
        try {
          (syntheticStreamRef.current as any)._stopCanvas?.();
          syntheticStreamRef.current.getTracks().forEach((t) => t.stop());
        } catch {}
        syntheticStreamRef.current = null;
      }
    };
  }, [socket, battleId, opponentStreamId, opponentChannel]);

  // Keep both PK hosts' audio & video seamlessly playing across full <-> minimized <-> audio-only game transitions
  useEffect(() => {
    const fn = resumePkMediaRef.current;
    if (!fn) return;
    fn();
    const t1 = setTimeout(() => resumePkMediaRef.current?.(), 150);
    const t2 = setTimeout(() => resumePkMediaRef.current?.(), 450);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isMinimized, isInPip, isAudioOnlyHidden]);

  // Re-bind opponent remote video track if it arrived before the split-screen video <div> mounted
  useEffect(() => {
    if (!opponentRemoteVideoTrack || useUnifiedTeamRtc) return;
    const containerId = opponentSide === 'left' ? 'pk-video-left' : 'pk-video-right';
    const container = document.getElementById(containerId);
    if (!container) return;
    const existingVid = container.querySelector('video.agora_video_player, .agora_video_player video') as HTMLVideoElement | null;
    if (existingVid && !existingVid.paused && existingVid.readyState >= 2) return;
    try {
      const prevTrack = boundContainerTracksRef.current.get(containerId);
      if (prevTrack === opponentRemoteVideoTrack && opponentRemoteVideoTrack.isPlaying && container.querySelector('video')) {
        return;
      }
      if (prevTrack && prevTrack !== opponentRemoteVideoTrack) {
        try {
          prevTrack.stop?.();
        } catch {}
      }
      boundContainerTracksRef.current.set(containerId, opponentRemoteVideoTrack);
      opponentRemoteVideoTrack.play(container, { fit: 'cover' });
      waitForLiveVideoFrame(
        container,
        () => {
          if (containerId === 'pk-video-left') setLeftVideoReady(true);
          else setRightVideoReady(true);
        },
        () => false
      );
      console.log('[PK-RTC] Re-bound opponentRemoteVideoTrack on DOM mount:', { containerId });
    } catch (err) {
      console.warn('[PK-RTC] Failed to re-bind opponentRemoteVideoTrack on DOM mount:', err);
    }
  }, [opponentRemoteVideoTrack, opponentSide, isMiniOrPip, useUnifiedTeamRtc]);

  const teamClientRef = useRef<any>(null);
  const teamCatchUpRef = useRef<((tag: string) => Promise<void>) | null>(null);

  useEffect(() => {
    if (useUnifiedTeamRtc && teamCatchUpRef.current) {
      void teamCatchUpRef.current('slot-key-change');
    }
  }, [useUnifiedTeamRtc, slotKey]);

  const pkViewerTokenRef = useRef(pkViewerToken);
  pkViewerTokenRef.current = pkViewerToken;

  // Keep remote video tracks and bound container tracks in refs so score/viewer updates never re-render or wipe DOM
  const remoteVideoMapRef = useRef<Map<number, any>>(new Map());
  const boundContainerTracksRef = useRef<Map<string, any>>(new Map());

  const attachRemoteTrackToSlot = useCallback(
    (slotIdx: number, agoraUidNum: number, track: any, isAborted: () => boolean) => {
      if (!track || !agoraUidNum) return;
      const cid =
        slotIdx === 0 ? 'pk-video-left' : slotIdx === 1 ? 'pk-video-right' : `pk-video-slot-${slotIdx}`;
      const container = document.getElementById(cid);
      if (!container) return;

      const setSlotReadyFn = (ready: boolean) => {
        if (slotIdx === 0) setLeftVideoReady(ready);
        else if (slotIdx === 1) setRightVideoReady(ready);
        else setExtraVideoReady((prev) => ({ ...prev, [slotIdx]: ready }));
      };

      const prevTrack = boundContainerTracksRef.current.get(cid);
      const existingVid = container.querySelector('video') as HTMLVideoElement | null;
      // Already playing the exact same track object inside this container (either via Agora or direct <video>) — do NOTHING!
      if (prevTrack === track && existingVid) {
        if (existingVid.paused) existingVid.play().catch(() => {});
        return;
      }

      // If track object itself changed (new subscription), stop the old one cleanly
      if (prevTrack && prevTrack !== track) {
        try {
          prevTrack.stop?.();
        } catch {}
        container.innerHTML = '';
      }

      try {
        boundContainerTracksRef.current.set(cid, track);
        pkDebugCollectorRef.current.frameGateWaitStart[slotIdx] = Date.now();
        container.dataset.boundAgoraUid = String(agoraUidNum);
        track.play(container, { fit: 'cover' });
        pkDebugCollectorRef.current.events.push(`tplay:s${slotIdx}:v=${Boolean(container.querySelector('video'))}`);
        // Synchronous + 150ms fallback: if Agora's .play() didn't insert <video>, mount <video> directly with MediaStreamTrack
        const ensureVideoEl = () => {
          if (!container.isConnected) return;
          if (!container.querySelector('video')) {
            const mst = typeof track.getMediaStreamTrack === 'function' ? track.getMediaStreamTrack() : null;
            if (mst && mst.readyState === 'live') {
              container.innerHTML = '';
              const v = document.createElement('video');
              v.autoplay = true;
              v.muted = true;
              v.defaultMuted = true;
              v.playsInline = true;
              v.setAttribute('playsinline', 'true');
              v.setAttribute('webkit-playsinline', 'true');
              v.setAttribute('autoplay', 'true');
              v.style.width = '100%';
              v.style.height = '100%';
              v.style.objectFit = 'cover';
              v.style.display = 'block';
              v.style.opacity = '1';
              v.srcObject = new MediaStream([mst]);
              container.appendChild(v);
              v.play().catch(() => {});
              pkDebugCollectorRef.current.events.push(`direct:s${slotIdx}:ok`);
            }
          }
        };
        ensureVideoEl();
        setTimeout(ensureVideoEl, 150);
        waitForLiveVideoFrame(
          container,
          () => {
            delete pkDebugCollectorRef.current.frameGateWaitStart[slotIdx];
            setSlotReadyFn(true);
          },
          isAborted
        );
      } catch (err) {
        console.warn('[PK-RTC] Slot track attach error:', { slotIdx, agoraUidNum, err });
      }
    },
    []
  );

  // Self-healing DOM check: if a slot container remounted or lost its <video>, re-attach from remoteVideoMapRef
  useEffect(() => {
    if (!useUnifiedTeamRtc || !slotKey) return;
    const heal = () => {
      orderedSlots.slice(0, maxParticipants).forEach((slot, slotIdx) => {
        if (isCurrentHost && slotIdx === 0 && String(slot?.userId || '') === currentUidStr) return;
        const agoraUidNum = Number(slot?.rtcUid || slot?.agoraUid || 0);
        const track = remoteVideoMapRef.current.get(agoraUidNum);
        if (!track) return;
        const cid =
          slotIdx === 0 ? 'pk-video-left' : slotIdx === 1 ? 'pk-video-right' : `pk-video-slot-${slotIdx}`;
        const container = document.getElementById(cid);
        if (container && !container.querySelector('video')) {
          attachRemoteTrackToSlot(slotIdx, agoraUidNum, track, () => false);
        }
      });
    };
    heal();
    const t = setInterval(heal, 1000);
    return () => clearInterval(t);
  }, [slotKey, useUnifiedTeamRtc, maxParticipants, isCurrentHost, currentUidStr, attachRemoteTrackToSlot, orderedSlots]);

  // Unified Shared Team PK RTC Client (3 & 4 Players) — all hosts publish audio+video to one shared pkChannelName
  useEffect(() => {
    if (!useUnifiedTeamRtc || !pkChannelName || !AGORA_APP_ID) return;
    let cancelled = false;
    let teamClient: any = null;
    let localAudioTrack: any = null;
    let localVideoTrack: any = null;
    let unlockTeamAudioFn: (() => void) | null = null;

    const getContainerIdForSlot = (slotIdx: number) => {
      if (slotIdx === 0) return 'pk-video-left';
      if (slotIdx === 1) return 'pk-video-right';
      return `pk-video-slot-${slotIdx}`;
    };

    const setSlotVideoReady = (slotIdx: number, ready: boolean) => {
      if (slotIdx === 0) setLeftVideoReady(ready);
      else if (slotIdx === 1) setRightVideoReady(ready);
      else setExtraVideoReady((prev) => ({ ...prev, [slotIdx]: ready }));
    };

    const resolveSlotForUid = (uidNum: number): number => {
      const idx = rawParticipantsRef.current.findIndex(
        (p) => Number(p?.rtcUid || p?.agoraUid) === uidNum
      );
      if (idx >= 0) return idx;
      if (uidNum >= 100001 && uidNum <= 100004) return uidNum - 100001;
      return -1;
    };

    const resolveUserIdForUid = (uidNum: number): string => {
      const found = rawParticipantsRef.current.find(
        (p) => Number(p?.rtcUid || p?.agoraUid) === Number(uidNum)
      );
      return found?.userId ? String(found.userId) : '';
    };

    const subscribeTeamUser = async (remoteUser: any, mediaType: 'video' | 'audio') => {
      if (cancelled || !teamClient) return;
      try {
        const uidNum = Number(remoteUser.uid);
        const slotIdx = resolveSlotForUid(uidNum);
        const pUserId = resolveUserIdForUid(uidNum);
        const myPartNow = rawParticipantsRef.current.find((p) => currentUidStr && String(p?.userId) === currentUidStr);
        const myJoinUidNow = myPartNow ? Number(myPartNow.rtcUid || 100001 + Math.max(0, mySlotIdxRef.current)) : -1;
        // Strictly exclude local broadcaster's own stream & Slot 0 ONLY when current viewer IS the Host in Slot 0
        const isMyOwnHostUid = Boolean(
          (myJoinUidNow > 0 && uidNum === myJoinUidNow) ||
          (pUserId && currentUidStr && pUserId === currentUidStr) ||
          (isCurrentHostRef.current && slotIdx === 0)
        );
        if (isMyOwnHostUid) {
          return;
        }
        // Never re-subscribe an already-subscribed live track (re-subscribing replaces videoTrack and causes 1s black flash!)
        if (mediaType === 'video' && remoteUser.videoTrack && remoteVideoMapRef.current.get(uidNum) === remoteUser.videoTrack && remoteUser.videoTrack.isPlaying) {
          attachRemoteTrackToSlot(slotIdx, uidNum, remoteUser.videoTrack, () => cancelled);
          return;
        }
        if (mediaType === 'audio' && remoteUser.audioTrack && remoteUser.audioTrack.isPlaying) {
          return;
        }
        await teamClient.subscribe(remoteUser, mediaType);
        pkDebugCollectorRef.current.subscribeResults[String(remoteUser.uid)] = `ok(${mediaType})`;
        if (cancelled) return;
        const remoteUidStr = String(remoteUser.uid);

        if (mediaType === 'audio' && remoteUser.audioTrack) {
          const isHostPart = Boolean(
            rawParticipantsRef.current.find((p) => currentUidStr && String(p?.userId) === currentUidStr)
          );
          const primaryRoomSlot = 0; // Slot 0 is ALWAYS the room the audience entered
          // For audience viewers, useAgora plays Slot 0 host audio; skip Slot 0 audio if audience entered LiveRoom so voice doesn't double
          if (isHostPart || slotIdx !== primaryRoomSlot) {
            const effectiveMuted = isCurrentHostRef.current ? isOpponentMutedRef.current : false;
            try {
              const audioCtx = (AgoraRTC as any)?.audioContext;
              if (audioCtx && audioCtx.state === 'suspended') {
                audioCtx.resume?.().catch(() => {});
              }
              remoteUser.audioTrack.play();
              if (typeof remoteUser.audioTrack.setVolume === 'function') {
                remoteUser.audioTrack.setVolume(effectiveMuted ? 0 : 100);
              }
            } catch {}
          }
          if (pUserId) {
            setRemoteMicMutedMap((prev) => ({ ...prev, [pUserId]: false }));
          }
        }

        if (mediaType === 'video' && remoteUser.videoTrack && slotIdx >= 0) {
          remoteVideoMapRef.current.set(uidNum, remoteUser.videoTrack);
          setRemoteTracksMap((prev) =>
            prev[remoteUidStr] === remoteUser.videoTrack ? prev : { ...prev, [remoteUidStr]: remoteUser.videoTrack }
          );
          attachRemoteTrackToSlot(slotIdx, uidNum, remoteUser.videoTrack, () => cancelled);
        }
      } catch (err: any) {
        pkDebugCollectorRef.current.subscribeResults[String(remoteUser?.uid || '')] = `err:${err?.code || err?.message || 'unknown'}`;
        console.warn('[TeamPK RTC] subscribe error:', err);
      }
    };

    let ownsLocalAudioTrack = false;
    let ownsLocalVideoTrack = false;
    let teamRetryTimer: any = null;
    const startUnifiedTeamRtc = async (attempt = 1) => {
      try {
        teamClient = AgoraRTC.createClient({ mode: 'live', codec: 'vp8' });
        teamClientRef.current = teamClient;
        pkDebugCollectorRef.current.clientType = 'team';
        pkDebugCollectorRef.current.client = teamClient;
        pkDebugCollectorRef.current.channelJoined = pkChannelName;
        const myPart = rawParticipantsRef.current.find(
          (p) => currentUidStr && String(p?.userId) === currentUidStr
        );
        const isHostParticipant = Boolean(myPart);
        await teamClient.setClientRole(isHostParticipant ? 'host' : 'audience');

        teamClient.on('connection-state-change', (curState: string, prevState: string, reason?: string) => {
          pkDebugCollectorRef.current.connChanges.push(`${prevState}->${curState}(${reason || ''})`);
          if (curState === 'CONNECTED' && (prevState === 'RECONNECTING' || prevState === 'DISCONNECTED')) {
            if (teamCatchUpRef.current) {
              void teamCatchUpRef.current('reconnect');
            }
          }
        });

        teamClient.on('exception', (evt: any) => {
          pkDebugCollectorRef.current.events.push(`exc:${evt?.code || evt?.msg || ''}`);
        });

        teamClient.on('token-privilege-will-expire', () => {
          pkDebugCollectorRef.current.events.push('token-will-expire');
          if (!socket || !pkChannelName) return;
          const myPartNow = rawParticipantsRef.current.find(
            (p) => currentUidStr && String(p?.userId) === currentUidStr
          );
          const renewUid = myPartNow
            ? Number(myPartNow.rtcUid || myPartNow.agoraUid || 0)
            : 0;
          socket.emit(
            'pk:live:renew-token',
            {
              battleId,
              channel: pkChannelName,
              uid: renewUid,
              role: myPartNow ? 'publisher' : 'subscriber',
            },
            (res: any) => {
              if (res?.ok && res?.token && teamClient && !cancelled) {
                teamClient.renewToken(res.token).catch(() => {});
              }
            }
          );
        });

        teamClient.on('user-joined', (user: any) => {
          pkDebugCollectorRef.current.events.push(`join:${user.uid}`);
        });

        teamClient.on('user-published', async (user: any, mediaType: 'video' | 'audio') => {
          pkDebugCollectorRef.current.events.push(`pub:${user.uid}:${mediaType}`);
          await subscribeTeamUser(user, mediaType);
        });

        teamClient.on('user-unpublished', (user: any, mediaType: string) => {
          pkDebugCollectorRef.current.events.push(`unpub:${user.uid}:${mediaType}`);
          const uidNum = Number(user.uid);
          const slotIdx = resolveSlotForUid(uidNum);
          const pUserId = resolveUserIdForUid(uidNum);
          if (mediaType === 'audio' && pUserId) {
            setRemoteMicMutedMap((prev) => ({ ...prev, [pUserId]: true }));
          }
          if (mediaType === 'video') {
            const oldTrack = remoteVideoMapRef.current.get(uidNum);
            remoteVideoMapRef.current.delete(uidNum);
            try {
              oldTrack?.stop?.();
            } catch {}
            if (slotIdx >= 0) {
              const cid = getContainerIdForSlot(slotIdx);
              if (boundContainerTracksRef.current.get(cid) === oldTrack) {
                boundContainerTracksRef.current.delete(cid);
              }
              setSlotVideoReady(slotIdx, false);
            }
            setRemoteTracksMap((prev) => {
              if (!prev[String(user.uid)]) return prev;
              const next = { ...prev };
              delete next[String(user.uid)];
              return next;
            });
          }
        });

        teamClient.on('user-left', (user: any) => {
          pkDebugCollectorRef.current.events.push(`left:${user.uid}`);
          const uidNum = Number(user.uid);
          const slotIdx = resolveSlotForUid(uidNum);
          const oldTrack = remoteVideoMapRef.current.get(uidNum);
          remoteVideoMapRef.current.delete(uidNum);
          try {
            oldTrack?.stop?.();
          } catch {}
          if (slotIdx >= 0) {
            const cid = getContainerIdForSlot(slotIdx);
            if (boundContainerTracksRef.current.get(cid) === oldTrack) {
              boundContainerTracksRef.current.delete(cid);
            }
            setSlotVideoReady(slotIdx, false);
          }
        });

        teamClient.on('user-info-updated', (uid: any, msg: string) => {
          const uidNum = Number(uid);
          const slotIdx = resolveSlotForUid(uidNum);
          const pUserId = resolveUserIdForUid(uidNum);
          if (msg === 'mute-audio' && pUserId) {
            setRemoteMicMutedMap((prev) => ({ ...prev, [pUserId]: true }));
          } else if (msg === 'unmute-audio' && pUserId) {
            setRemoteMicMutedMap((prev) => ({ ...prev, [pUserId]: false }));
          } else if (msg === 'mute-video' && slotIdx >= 0) {
            setSlotVideoReady(slotIdx, false);
          } else if (msg === 'unmute-video' && slotIdx >= 0) {
            setSlotVideoReady(slotIdx, true);
          }
        });

        const joinUid = isHostParticipant
          ? Number(myPart.rtcUid || myPart.agoraUid || 100001 + Math.max(0, mySlotIdxRef.current))
          : Math.floor(Math.random() * 2000000000) + 10000000;
        const joinToken = isHostParticipant
          ? myPart.rtcToken || null
          : pkViewerTokenRef.current || null;
        pkDebugCollectorRef.current.uidUsed = joinUid;
        pkDebugCollectorRef.current.tokenBuiltForUid = isHostParticipant
          ? Number(myPart.rtcUid || myPart.agoraUid || 0)
          : '0 (wildcard subscriber)';

        await serializePkRtcOp(async () => {
          if (cancelled) return;
          await teamClient.join(AGORA_APP_ID, pkChannelName, joinToken, joinUid);
        });
        if (cancelled) {
          await teamClient.leave().catch(() => {});
          return;
        }
        console.log('[PK-RTC] Joined Team PK channel:', { pkChannelName, joinUid, remoteCount: teamClient.remoteUsers?.length || 0 });

        const unlockTeamAudio = () => {
          if (cancelled || !teamClient) return;
          const primaryRoomSlot = 0;
          teamClient.remoteUsers?.forEach((u: any) => {
            if (Number(u.uid) === joinUid) return;
            const sIdx = resolveSlotForUid(Number(u.uid));
            if (!isHostParticipant && sIdx === primaryRoomSlot) return;
            if (u.audioTrack && !u.audioTrack.isPlaying) {
              try {
                const audioCtx = (AgoraRTC as any)?.audioContext;
                if (audioCtx && audioCtx.state === 'suspended') {
                  audioCtx.resume?.().catch(() => {});
                }
                u.audioTrack.play();
                const effectiveMuted = isCurrentHostRef.current ? isOpponentMutedRef.current : false;
                u.audioTrack.setVolume?.(effectiveMuted ? 0 : 100);
              } catch {}
            }
          });
        };
        window.addEventListener('click', unlockTeamAudio);
        window.addEventListener('touchstart', unlockTeamAudio);
        unlockTeamAudioFn = unlockTeamAudio;

        // Catch-up loop: subscribe immediately to any hosts already publishing in the shared channel
        const runTeamCatchUp = async (tag: string) => {
          if (cancelled || !teamClient) return;
          for (const u of teamClient.remoteUsers) {
            if (cancelled) break;
            if (Number(u.uid) === joinUid) continue;
            if (u.hasVideo) {
              console.log('[PK-RTC] Team catch-up video:', { uid: u.uid, tag });
              await subscribeTeamUser(u, 'video');
            }
            if (u.hasAudio) {
              console.log('[PK-RTC] Team catch-up audio:', { uid: u.uid, tag });
              await subscribeTeamUser(u, 'audio');
            }
          }
        };
        teamCatchUpRef.current = runTeamCatchUp;
        await runTeamCatchUp('immediate');
        setTimeout(() => { void runTeamCatchUp('delayed-350ms'); }, 350);

        // If this client is one of the 4 Team PK hosts, publish BOTH localAudioTrack and localVideoTrack
        if (isHostParticipant && !cancelled) {
          // Wait briefly if useAgora localMediaStream is still initializing so we avoid black .clone() or camera lock conflicts
          for (let w = 0; w < 6 && !cancelled; w++) {
            const s = localMediaStreamRef.current;
            const hasV = s?.getVideoTracks?.().some((t: any) => t.readyState === 'live');
            const hasA = s?.getAudioTracks?.().some((t: any) => t.readyState === 'live');
            if ((hasV || !cameraOnRef.current) && hasA) break;
            await new Promise((r) => setTimeout(r, 250));
          }
          if (cancelled) return;

          const tracksToPublish: any[] = [];
          const baseStream = localMediaStreamRef.current;
          const liveAudioMediaTrack = baseStream?.getAudioTracks?.().find((t: any) => t.readyState === 'live');
          const liveVideoMediaTrack = baseStream?.getVideoTracks?.().find((t: any) => t.readyState === 'live');

          try {
            if (liveAudioMediaTrack) {
              localAudioTrack = AgoraRTC.createCustomAudioTrack({
                mediaStreamTrack: typeof liveAudioMediaTrack.clone === 'function' ? liveAudioMediaTrack.clone() : liveAudioMediaTrack,
              });
              ownsLocalAudioTrack = typeof liveAudioMediaTrack.clone === 'function';
            } else {
              localAudioTrack = await AgoraRTC.createMicrophoneAudioTrack();
              ownsLocalAudioTrack = true;
            }
            if (localAudioTrack) {
              await localAudioTrack.setEnabled(true).catch(() => {});
              if (typeof localAudioTrack.setMuted === 'function') {
                await localAudioTrack.setMuted(!micOnRef.current).catch(() => {});
              }
              teamLocalAudioRef.current = localAudioTrack;
              tracksToPublish.push(localAudioTrack);
            }
          } catch (audErr) {
            console.warn('[TeamPK RTC] localAudioTrack error:', audErr);
          }

          try {
            if (liveVideoMediaTrack && cameraOnRef.current) {
              localVideoTrack = AgoraRTC.createCustomVideoTrack({
                mediaStreamTrack: typeof liveVideoMediaTrack.clone === 'function' ? liveVideoMediaTrack.clone() : liveVideoMediaTrack,
              });
              ownsLocalVideoTrack = typeof liveVideoMediaTrack.clone === 'function';
            } else if (cameraOnRef.current) {
              localVideoTrack = await AgoraRTC.createCameraVideoTrack();
              ownsLocalVideoTrack = true;
            }
            if (localVideoTrack) {
              await localVideoTrack.setEnabled(Boolean(cameraOnRef.current)).catch(() => {});
              teamLocalVideoRef.current = localVideoTrack;
              tracksToPublish.push(localVideoTrack);
            }
          } catch (vidErr) {
            console.warn('[TeamPK RTC] localVideoTrack error:', vidErr);
          }

          if (tracksToPublish.length > 0 && !cancelled) {
            await teamClient.publish(tracksToPublish);
            pkDebugCollectorRef.current.publishCount += 1;
            pkDebugCollectorRef.current.localPublishedTracks = tracksToPublish.map((t: any) => {
              const mst = typeof t.getMediaStreamTrack === 'function' ? t.getMediaStreamTrack() : null;
              return {
                kind: t.trackMediaType || mst?.kind || 'unknown',
                enabled: Boolean(t.enabled ?? mst?.enabled),
                muted: Boolean(t.muted ?? mst?.muted),
                readyState: mst?.readyState || 'unknown',
              };
            });
            console.log('[PK-RTC] TeamPK published local tracks:', {
              joinUid,
              hasAudio: Boolean(localAudioTrack),
              hasVideo: Boolean(localVideoTrack),
              ownsVideo: ownsLocalVideoTrack,
            });
          }
        }
      } catch (err) {
        console.warn(`[PK-RTC] TeamPK unified channel attempt ${attempt}/3 failed:`, err);
        if (teamClient) {
          try {
            teamClient.removeAllListeners();
            await teamClient.leave().catch(() => {});
          } catch {}
          teamClient = null;
        }
        if (!cancelled && attempt < 3) {
          teamRetryTimer = setTimeout(() => {
            void startUnifiedTeamRtc(attempt + 1);
          }, 800);
        }
      }
    };

    void startUnifiedTeamRtc(1);

    return () => {
      cancelled = true;
      teamCatchUpRef.current = null;
      if (teamRetryTimer) clearTimeout(teamRetryTimer);
      if (unlockTeamAudioFn) {
        window.removeEventListener('click', unlockTeamAudioFn);
        window.removeEventListener('touchstart', unlockTeamAudioFn);
      }
      teamLocalAudioRef.current = null;
      teamLocalVideoRef.current = null;
      remoteVideoMapRef.current.clear();
      boundContainerTracksRef.current.clear();
      setRemoteTracksMap({});
      if (localAudioTrack) {
        try {
          if (teamClient) {
            pkDebugCollectorRef.current.unpublishCount += 1;
            teamClient.unpublish([localAudioTrack]).catch(() => {});
          }
          pkDebugCollectorRef.current.stopCount += 1;
          localAudioTrack.stop();
          if (ownsLocalAudioTrack) {
            pkDebugCollectorRef.current.closeCount += 1;
            localAudioTrack.close();
          }
        } catch {}
      }
      if (localVideoTrack) {
        try {
          if (teamClient) {
            pkDebugCollectorRef.current.unpublishCount += 1;
            teamClient.unpublish([localVideoTrack]).catch(() => {});
          }
          pkDebugCollectorRef.current.stopCount += 1;
          localVideoTrack.stop();
          if (ownsLocalVideoTrack) {
            pkDebugCollectorRef.current.closeCount += 1;
            localVideoTrack.close();
          }
        } catch {}
      }
      if (teamClient) {
        const closingClient = teamClient;
        teamClient = null;
        void serializePkRtcOp(async () => {
          try {
            closingClient.removeAllListeners();
            await closingClient.leave().catch(() => {});
          } catch {}
        });
      }
      teamClientRef.current = null;
    };
  }, [useUnifiedTeamRtc, pkChannelName, currentUidStr, isCurrentHost]);

  // Sync host micOn & cameraOn state with published Team PK tracks + broadcast mute badge
  useEffect(() => {
    if (!useUnifiedTeamRtc || !isParticipatingPkHost) return;
    if (teamLocalAudioRef.current) {
      try {
        if (typeof teamLocalAudioRef.current.setMuted === 'function') {
          teamLocalAudioRef.current.setMuted(!micOn);
        }
      } catch {}
    }
    if (socket && battleId && currentUidStr) {
      socket.emit('pk:team:mic_toggle', { battleId, userId: currentUidStr, isMuted: !micOn });
    }
  }, [useUnifiedTeamRtc, isParticipatingPkHost, micOn, socket, battleId, currentUidStr]);

  useEffect(() => {
    if (!useUnifiedTeamRtc || !isParticipatingPkHost) return;
    if (teamLocalVideoRef.current) {
      const targetEnabled = Boolean(cameraOn);
      if (Boolean(teamLocalVideoRef.current.enabled) !== targetEnabled) {
        try {
          console.log('[CAM-DEBUG] teamLocalVideoRef.setEnabled:', { ts: Date.now(), cameraOn: targetEnabled });
          teamLocalVideoRef.current.setEnabled(targetEnabled).catch(() => {});
        } catch {}
      }
    } else if (cameraOn && teamClientRef.current && teamClientRef.current.connectionState === 'CONNECTED') {
      const liveV = localMediaStream?.getVideoTracks?.().find((t: any) => t.readyState === 'live');
      if (liveV) {
        try {
          const track = AgoraRTC.createCustomVideoTrack({ mediaStreamTrack: liveV });
          teamLocalVideoRef.current = track;
          teamClientRef.current.publish([track]).then(() => {
            pkDebugCollectorRef.current.publishCount += 1;
          }).catch(() => {});
        } catch {}
      }
    }
  }, [useUnifiedTeamRtc, isParticipatingPkHost, cameraOn, localMediaStream]);

  // Subscribe to extra Team PK participants (legacy fallback when pkChannelName is not active)
  const slot0Channel = slot0Participant?.agoraChannel || agoraChannelA || '';
  const slot0Token = slot0Participant?.agoraToken || agoraTokenA || '';
  const slot1Channel = slot1Participant?.agoraChannel || agoraChannelB || '';
  const slot1Token = slot1Participant?.agoraToken || agoraTokenB || '';
  const slot2Channel = slot2Participant?.agoraChannel || '';
  const slot2Token = slot2Participant?.agoraToken || '';
  const slot3Channel = slot3Participant?.agoraChannel || '';
  const slot3Token = slot3Participant?.agoraToken || '';

  useEffect(() => {
    if (useUnifiedTeamRtc) return;
    const candidateSlots = isExtraTeamHost
      ? [
          { idx: 0, containerId: 'pk-video-left', channel: slot0Channel, token: slot0Token },
          { idx: 1, containerId: 'pk-video-right', channel: slot1Channel, token: slot1Token },
          { idx: 2, containerId: 'pk-video-slot-2', channel: slot2Channel, token: slot2Token },
          { idx: 3, containerId: 'pk-video-slot-3', channel: slot3Channel, token: slot3Token },
        ].filter((s) => s.idx !== mySlotIdx && Boolean(s.channel) && s.channel !== opponentChannel)
      : [
          { idx: 2, containerId: 'pk-video-slot-2', channel: slot2Channel, token: slot2Token },
          { idx: 3, containerId: 'pk-video-slot-3', channel: slot3Channel, token: slot3Token },
        ].filter((s) => Boolean(s.channel) && s.channel !== opponentChannel);

    if (candidateSlots.length === 0 || !AGORA_APP_ID) return;
    let cancelled = false;
    const clients: any[] = [];

    candidateSlots.forEach(async ({ idx, containerId, channel, token }) => {
      try {
        const client = AgoraRTC.createClient({ mode: 'live', codec: 'vp8' });
        clients.push(client);
        await client.setClientRole('audience');

        const setSlotReady = (ready: boolean) => {
          if (containerId === 'pk-video-left') setLeftVideoReady(ready);
          else if (containerId === 'pk-video-right') setRightVideoReady(ready);
          else setExtraVideoReady((prev) => ({ ...prev, [idx]: ready }));
        };

        const handleSub = async (user: any, mediaType: 'video' | 'audio') => {
          if (cancelled) return;
          const numUid = Number(user.uid);
          if (Number.isFinite(numUid) && numUid >= 2000000 && numUid < 10000000) return;
          try {
            await client.subscribe(user, mediaType);
            if (cancelled) return;
            if (mediaType === 'video' && user.videoTrack) {
              const container = document.getElementById(containerId);
              if (container) {
                container.innerHTML = '';
                user.videoTrack.play(container, { fit: 'cover' });
                setSlotReady(true);
              }
            }
            if (mediaType === 'audio' && user.audioTrack) {
              user.audioTrack.play();
              if (typeof user.audioTrack.setVolume === 'function') {
                user.audioTrack.setVolume(isOpponentMutedRef.current ? 0 : 100);
              }
            }
          } catch {}
        };

        client.on('user-published', handleSub);
        client.on('user-unpublished', (_user: any, mediaType: string) => {
          if (mediaType === 'video') {
            setSlotReady(false);
            const container = document.getElementById(containerId);
            container?.querySelectorAll('.agora_video_player, video').forEach((el) => el.remove());
          }
        });
        client.on('user-left', () => {
          setSlotReady(false);
        });
        client.on('user-info-updated', (uid: any, msg: string) => {
          const numUid = Number(uid);
          if (Number.isFinite(numUid) && numUid >= 2000000 && numUid < 10000000) return;
          if (msg === 'mute-video') setSlotReady(false);
          else if (msg === 'unmute-video') setSlotReady(true);
        });

        const subUid = Math.floor(Math.random() * 2000000000) + 10000000;
        await client.join(AGORA_APP_ID, channel, token || null, subUid);
        for (const u of client.remoteUsers) {
          if (cancelled) break;
          if (u.hasVideo) await handleSub(u, 'video');
          if (u.hasAudio) await handleSub(u, 'audio');
        }
      } catch {}
    });

    return () => {
      cancelled = true;
      setExtraVideoReady({});
      clients.forEach((c) => {
        try {
          c.removeAllListeners();
          c.leave().catch(() => {});
        } catch {}
      });
    };
  }, [
    isExtraTeamHost,
    mySlotIdx,
    slot0Channel,
    slot0Token,
    slot1Channel,
    slot1Token,
    slot2Channel,
    slot2Token,
    slot3Channel,
    slot3Token,
    opponentChannel,
  ]);

  // Process and separate received gifts for Host A (Left) and Host B (Right)
  const { leftGifts, rightGifts, leftGiftTotal, rightGiftTotal } = useMemo(() => {
    const left: PKRecentGift[] = [];
    const right: PKRecentGift[] = [];

    // 1. Process recent gifts prop from socket / pk battle events
    if (Array.isArray(recentGifts)) {
      for (const g of recentGifts) {
        if (!g) continue;
        const isRight =
          g.hostSide === 'right' ||
          g.hostSide === 'B' ||
          g.targetSide === 'right' ||
          g.targetSide === 'B';
        const item: PKRecentGift = {
          id: g.id || g._id || Math.random().toString(),
          icon: g.icon || g.giftIcon || 'ÃƒÂ°Ã…Â¸Ã…Â½Ã‚Â',
          name: g.name || g.giftName || 'Gift',
          points: g.points || g.amount || 10,
          count: g.count || 1,
          senderName: g.senderName || 'Supporter',
          senderAvatar: g.senderAvatar,
          hostSide: isRight ? 'right' : 'left',
        };
        if (isRight) right.push(item);
        else left.push(item);
      }
    }

    // 2. Process room chat gift messages
    if (Array.isArray(messages)) {
      for (const m of messages) {
        if (!m.isGift || !m.gift) continue;
        const pts = (m.gift.diamondPrice || m.gift.coinPrice || 10) * (m.count || 1);
        const isRight =
          (m as any).receiverId === rightHost.userId || (m as any).targetSide === 'B';
        const item: PKRecentGift = {
          id: `${m.userId}-${m.gift._id || m.gift.name}-${pts}`,
          icon: m.gift.icon || m.gift.animation || 'ÃƒÂ°Ã…Â¸Ã…Â½Ã‚Â',
          name: m.gift.name || 'Gift',
          points: pts,
          count: m.count || 1,
          senderName: m.nickname || 'Viewer',
          senderAvatar: m.avatar,
          hostSide: isRight ? 'right' : 'left',
        };
        if (isRight) {
          if (!right.some((x) => x.id === item.id)) right.push(item);
        } else {
          if (!left.some((x) => x.id === item.id)) left.push(item);
        }
      }
    }

    // By default blank: only actual gifts sent during the stream/battle are shown
    const finalLeft = left;
    const finalRight = right;

    const lTotal = finalLeft.reduce((acc, curr) => acc + (curr.points || curr.amount || 0), 0);
    const rTotal = finalRight.reduce((acc, curr) => acc + (curr.points || curr.amount || 0), 0);

    return {
      leftGifts: finalLeft.slice(-8).reverse(),
      rightGifts: finalRight.slice(-8).reverse(),
      leftGiftTotal: lTotal,
      rightGiftTotal: rTotal,
    };
  }, [recentGifts, messages, rightHost.userId]);

  // Merge liveTopGifters + gift messages + recentGifts so top 3 seats update in realtime (deduplicated)
  const { ownTopSupporters, oppTopSupporters } = useMemo(() => {
    const ownList: Array<{ userId: string; nickname: string; avatar?: string; amount: number }> = [];
    const oppList: Array<{ userId: string; nickname: string; avatar?: string; amount: number }> = [];

    const addEntry = (
      list: Array<{ userId: string; nickname: string; avatar?: string; amount: number }>,
      userId: string,
      nickname: string,
      avatar: string | undefined,
      amount: number
    ) => {
      const cleanName = (nickname || '').trim();
      if (!cleanName) return;
      const cleanUid = userId && userId !== 'undefined' && userId !== 'null' ? String(userId) : '';
      const existing = list.find(
        (item) =>
          (cleanUid && item.userId === cleanUid) ||
          item.nickname.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (existing) {
        existing.amount = Math.max(existing.amount, amount);
        if (!existing.avatar && avatar) existing.avatar = avatar;
      } else {
        list.push({ userId: cleanUid || cleanName, nickname: cleanName, avatar, amount });
      }
    };

    liveTopGifters.forEach((g: any, idx: number) => {
      const targetList = idx < 3 ? ownList : oppList;
      addEntry(targetList, String(g.userId || ''), g.nickname || 'Supporter', g.avatar, Number(g.amount) || 1);
    });

    if (Array.isArray(messages)) {
      for (const m of messages) {
        if (!m.isGift || !m.gift) continue;
        const pts = (m.gift.diamondPrice || m.gift.coinPrice || 10) * (m.count || 1);
        const receiverId = (m as any).receiverId ? String((m as any).receiverId) : '';
        const isOpp =
          (opponentHost.userId && receiverId === String(opponentHost.userId)) ||
          (isSideA ? (m as any).targetSide === 'B' : (m as any).targetSide === 'A');
        addEntry(isOpp ? oppList : ownList, String(m.userId || ''), m.nickname || 'Viewer', m.avatar, pts);
      }
    }

    if (Array.isArray(recentGifts)) {
      for (const g of recentGifts) {
        if (!g) continue;
        const pts = Number(g.points || g.amount || 10) * Number(g.count || 1);
        const isRightA = g.hostSide === 'right' || g.hostSide === 'B' || g.targetSide === 'right' || g.targetSide === 'B';
        const isOpp = isSideA ? isRightA : !isRightA;
        addEntry(isOpp ? oppList : ownList, String((g as any).senderId || ''), g.senderName || 'Supporter', g.senderAvatar, pts);
      }
    }

    return {
      ownTopSupporters: ownList.sort((a, b) => b.amount - a.amount).slice(0, 3),
      oppTopSupporters: oppList.sort((a, b) => b.amount - a.amount).slice(0, 3),
    };
  }, [liveTopGifters, messages, recentGifts, opponentHost.userId, isSideA]);

  const nonHostViewers = useMemo(
    () =>
      (viewers || []).filter(
        (v) =>
          String(v.userId) !== String(ownHost.userId) &&
          String(v.userId) !== String(opponentHost.userId)
      ),
    [viewers, ownHost.userId, opponentHost.userId]
  );

  // Own host's active call/mic guests (never opponent's)
  const ownRoomCoGuests = useMemo(() => {
    const map = new Map<string, { userId: string; nickname: string; avatar?: string; muted?: boolean; giftCount?: number }>();
    for (const s of speakers || []) {
      const uid = String(s.userId || '');
      if (!uid || uid === String(ownHost.userId) || uid === String(opponentHost.userId)) continue;
      map.set(uid, {
        userId: uid,
        nickname: s.nickname || 'Guest',
        avatar: s.avatar,
        muted: Boolean((s as any).isMuted),
        giftCount: 0,
      });
    }
    for (const g of liveCoGuests || []) {
      const uid = String(g.userId || '');
      if (!uid || uid === String(ownHost.userId) || uid === String(opponentHost.userId)) continue;
      if (!map.has(uid)) {
        map.set(uid, {
          userId: uid,
          nickname: g.nickname || 'Guest',
          avatar: g.avatar,
          muted: Boolean(g.muted),
          giftCount: (g as any).giftCount || 0,
        });
      }
    }
    return Array.from(map.values());
  }, [speakers, liveCoGuests, ownHost.userId, opponentHost.userId]);

  const handleSendChatMessage = (msg: string, mentions?: string[]) => {
    if (!msg.trim()) return;
    onSendMessage(msg.trim(), mentions);
  };

  return (
    <div
      className={
        isMiniOrPip
          ? 'absolute inset-0 z-30 flex flex-col bg-[#080511] text-white overflow-hidden select-none rounded-2xl'
          : 'absolute inset-0 z-30 flex flex-col bg-[linear-gradient(180deg,#0b1938_0%,#101538_38%,#140d30_72%,#090616_100%)] text-white overflow-hidden select-none safe-top safe-bottom'
      }
    >
      {!isMiniOrPip && (
        <PKTopBar
          ownHost={ownHost}
          likeCount={likeCount}
          onFollow={onLike}
          topGifter={ownTopSupporters[0] || liveTopGifters[0] || null}
          viewers={nonHostViewers}
          mergedViewerCount={isSideA ? liveLeftViewers : liveRightViewers}
          roomIdDisplay={String(roomUid || currentStreamId || streamIdA || '').slice(-8) || '79616886'}
          isHost={isCurrentHost}
          roomLevel={overlayRoomLevel}
          wish={overlayWish}
          onOpenWish={() => {
            if (isCurrentHost) setShowWishModal(true);
          }}
          onViewerSendWish={() => {
            if (onOpenGift) onOpenGift();
            else onSendGift(ownHost.userId, 'left');
          }}
          rewardSecondsLeft={rewardSecondsLeft}
          rewardClaimed={rewardClaimed}
          rewardClaiming={rewardClaiming}
          onClaimReward={handleClaimReward}
          onOpenViewers={onOpenViewers}
          onOpenVipBanner={onOpenPKRank}
          onClose={() => {
            if (isCurrentHost) {
              setShowQuitConfirm(true);
            } else if (onMinimize) {
              onMinimize();
            } else {
              onLeaveStream?.();
            }
          }}
          onUserClick={onUserClick}
        />
      )}
      {!isMiniOrPip && (
        <PKScoreBar
          ownScore={ownScore}
          opponentScore={opponentScore}
        />
      )}
      {/* Dynamic atmospheric ambient glow behind the battle arena (full-screen only) */}
      {!isMiniOrPip && (
        <>
          <div className="absolute inset-x-0 top-0 h-56 bg-gradient-to-b from-sky-500/20 via-blue-600/12 to-transparent pointer-events-none" />
          <div className="absolute -top-10 left-0 w-80 h-80 bg-blue-500/20 rounded-full blur-[120px] pointer-events-none" />
          <div className="absolute top-6 right-0 w-80 h-80 bg-cyan-500/15 rounded-full blur-[120px] pointer-events-none" />
          <div className="absolute bottom-10 left-1/3 w-80 h-60 bg-indigo-600/15 rounded-full blur-[100px] pointer-events-none" />
        </>
      )}

      {/* Legacy header controls are intentionally replaced by the reference header above. */}      {/* Host Incoming Mic Request Popup Banner */}
      {!isMiniOrPip && isHost && pendingMicRequester && onAcceptMicRequest && onDeclineMicRequest && (
        <MicRequestBanner
          requester={pendingMicRequester}
          onAccept={onAcceptMicRequest}
          onDecline={onDeclineMicRequest}
        />
      )}

      {/* Host Incoming PK Audience Call-In Request Banner */}
      {!isMiniOrPip && isHost && pendingPkCallRequests.length > 0 && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-sm rounded-2xl bg-slate-900/95 border border-emerald-400/40 px-3.5 py-2.5 shadow-2xl backdrop-blur-md flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={getMediaUrl(pendingPkCallRequests[0].userAvatar) || '/default-avatar.png'}
              alt={pendingPkCallRequests[0].userName}
              className="w-9 h-9 rounded-full object-cover border border-emerald-400/60 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">{pendingPkCallRequests[0].userName}</p>
              <p className="text-[10px] text-emerald-300 font-medium">wants to join PK voice call</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleRejectPkCall(pendingPkCallRequests[0])}
              className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white/80"
            >
              Reject
            </button>
            <button
              type="button"
              onClick={() => handleApprovePkCall(pendingPkCallRequests[0])}
              className="px-2.5 py-1 rounded-full bg-emerald-500 hover:bg-emerald-600 text-[11px] font-bold text-white shadow"
            >
              Approve
            </button>
          </div>
        </div>
      )}

      {/* 2. LIVE STAGE: Two Hosts' Live Videos ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â always mounted in BOTH full-screen and minimized {[live-1][live-2]} split view */}
      <div
        className={
          isMiniOrPip
            ? 'relative z-10 w-full h-full flex-1 flex flex-col p-0 m-0'
            : 'relative z-20 mt-1.5 shrink-0 h-[38dvh] min-h-[260px] max-h-[360px] flex flex-col justify-center'
        }
      >
        {!isMiniOrPip && (
          <div className="absolute top-0 left-1/2 z-30 -translate-x-1/2 flex items-center gap-1.5">
            <div
              onPointerDown={() => {
                pkDebugLongPressRef.current = setTimeout(() => {
                  setShowPkDebug((v) => {
                    const next = !v;
                    try { window.localStorage?.setItem('pkdebug', next ? '1' : '0'); } catch {}
                    return next;
                  });
                }, 600);
              }}
              onPointerUp={() => clearTimeout(pkDebugLongPressRef.current)}
              onPointerCancel={() => clearTimeout(pkDebugLongPressRef.current)}
              onPointerLeave={() => clearTimeout(pkDebugLongPressRef.current)}
              className={`pointer-events-auto select-none flex items-center gap-1 rounded-b-lg bg-black/50 px-2.5 py-0.5 text-[11px] backdrop-blur-sm border border-t-0 border-white/10 ${
                !unlimitedTimeMode && timeLeft <= 10 && !isFinished ? 'animate-pulse text-red-400' : ''
              }`}
            >
              <span className="bg-gradient-to-b from-[#FFC83D] to-[#FF9F1C] bg-clip-text font-black italic tracking-wide text-transparent">
                PK
              </span>
              {unlimitedTimeMode ? (
                <>
                  <span className="text-cyan-300 font-black">• ∞</span>
                  <span className="font-bold tabular-nums text-white/90">{formatTime(elapsedSeconds)}</span>
                </>
              ) : (
                <span className={`font-bold tabular-nums ${timeLeft <= 10 && !isFinished ? 'text-red-400' : 'text-white'}`}>
                  {formatTime(timeLeft)}
                </span>
              )}
            </div>
            {unlimitedTimeMode && isCurrentHost && !isFinished && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onEndPKRef.current) {
                    onEndPKRef.current();
                  } else if (socket && battleId) {
                    socket.emit('pk:live:battle:end', { battleId });
                  }
                }}
                className="pointer-events-auto rounded-b-lg bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-white shadow-md active:scale-95 transition-all"
              >
                End PK
              </button>
            )}
          </div>
        )}
        {!isMiniOrPip && (
          <div className="pointer-events-none absolute bottom-3 left-2 z-40 w-[88%] max-w-[320px]">
            
          </div>
        )}
        {!isMiniOrPip && maxParticipants >= 3 && filledSlotCount < maxParticipants && (
          <div className="pointer-events-none absolute top-7 left-1/2 z-30 -translate-x-1/2 flex items-center gap-1.5 rounded-full bg-indigo-950/85 border border-fuchsia-400/50 px-2.5 py-0.5 text-[10px] font-bold text-fuchsia-200 shadow-lg backdrop-blur-md">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
            <span>Team Lobby {filledSlotCount}/{maxParticipants} • Searching Host…</span>
          </div>
        )}
        <div
          className={
            isMiniOrPip
              ? 'relative flex gap-[2px] h-full w-full bg-black overflow-hidden'
              : maxParticipants === 3 || maxParticipants === 4
              ? 'relative grid grid-cols-2 grid-rows-2 gap-1 h-full w-full bg-white/20 overflow-hidden'
              : 'relative flex gap-[1px] h-full w-full bg-white/20 overflow-hidden'
          }
        >
          {/* Compact Top Overlay when Minimized / PiP */}
          {isMiniOrPip && (
            <div className="absolute top-1.5 inset-x-1.5 z-20 flex items-center justify-between pointer-events-none">
              <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-gradient-to-r from-purple-600/90 to-pink-600/90 shadow-md">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                <span className="text-[8px] font-black text-white tracking-wider uppercase">
                  {unlimitedTimeMode ? `PK ∞ ${formatTime(elapsedSeconds)}` : `PK ${formatTime(timeLeft)}`}
                </span>
              </div>
              {!isInPip && (
                <div className="flex items-center gap-1 pointer-events-auto">
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onMaximize?.();
                    }}
                    aria-label="Maximize PK battle"
                    className="w-5 h-5 rounded-full bg-black/70 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
                  >
                    <MaximizeIcon className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseMini?.();
                    }}
                    aria-label="Close stream"
                    className="w-5 h-5 rounded-full bg-black/70 hover:bg-red-500/80 text-white flex items-center justify-center transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Window 1: Host 1 / Me (2P: Left 50%, 3P: Left Full-Height row-span-2, 4P: Top-Left col-1 row-1) */}
          {(() => {
            const win1Host = maxParticipants >= 3 ? (slot0Participant || ownHost) : ownHost;
            const isSlot0Local = mySlotIdx === 0 || (maxParticipants === 2 && isCurrentHost);
            const win1Muted = isSlot0Local
              ? !micOn
              : Boolean(remoteMicMutedMap[String(win1Host?.userId || '')] ?? (win1Host as any)?.isMuted);
            return (
          <div
            onClick={() => {
              if (!isMiniOrPip) {
                setSelectedSide('left');
                setSelectedSlotIdx(0);
                setSelectedTargetHostId(String(win1Host?.userId || ownHost.userId || ''));
              }
            }}
            className={
              isMiniOrPip
                ? 'relative flex-1 h-full overflow-hidden bg-[#120d22]'
                : maxParticipants === 4
                ? `col-start-1 row-start-1 relative w-full h-full min-w-0 min-h-0 overflow-hidden bg-[#120d22] transition-colors cursor-pointer ${
                    selectedSlotIdx === 0
                      ? 'border-2 border-fuchsia-300 shadow-[0_0_16px_rgba(244,114,182,0.55)]'
                      : 'border border-white/15'
                  }`
                : maxParticipants === 3
                ? `col-start-1 row-start-1 row-span-2 relative w-full h-full min-w-0 min-h-0 overflow-hidden bg-[#120d22] transition-colors cursor-pointer ${
                    selectedSlotIdx === 0
                      ? 'border-2 border-fuchsia-300 shadow-[0_0_18px_rgba(244,114,182,0.6)]'
                      : 'border border-white/15'
                  }`
                : `relative flex-1 h-full min-w-0 overflow-hidden bg-[#120d22] transition-colors cursor-pointer ${
                    selectedSide === 'left'
                      ? 'border-fuchsia-300 shadow-[0_0_22px_rgba(244,114,182,0.7)]'
                      : 'border-white/20 hover:border-fuchsia-300/60'
                  }`
            }
          >
            {/* Live Video Mount Point (always opacity-100 so Android WebView never suspends decode; avatar covers at z-10 until ready) */}
            <div className="absolute inset-0 z-[1]">
              <PKVideoMount id="pk-video-left" />
            </div>

            {/* Camera-Off / Audio Mode Centered Circular Profile Picture Fallback */}
            <div
              className={`absolute inset-0 z-[5] flex flex-col items-center justify-center overflow-hidden pointer-events-none bg-gradient-to-br from-[#1d1136] via-[#130b26] to-[#0a0616] transition-opacity duration-200 ${
                leftVideoReady && !(maxParticipants >= 3 ? (win1Host as any)?.type === 'voice' : isLeftVoiceOnly) ? 'opacity-0' : 'opacity-100'
              }`}
            >
              {win1Host.avatar && (
                <img
                  src={getMediaUrl(win1Host.avatar)}
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-30 scale-125"
                />
              )}
              <div className="relative z-10 flex flex-col items-center gap-1.5 px-2 text-center">
                <div className={`${isMiniOrPip ? 'w-10 h-10' : maxParticipants >= 3 ? 'w-14 h-14' : 'w-20 h-20'} rounded-full overflow-hidden border-2 border-purple-400/70 shadow-xl bg-purple-950 flex items-center justify-center`}>
                  {win1Host.avatar ? (
                    <img src={getMediaUrl(win1Host.avatar)} alt={win1Host.nickname} className="w-full h-full object-cover" />
                  ) : (
                    <span className="font-black text-xl text-purple-200">{(win1Host.nickname || 'H').charAt(0)}</span>
                  )}
                </div>
                {!isMiniOrPip && (
                  <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/55 border border-white/10">
                    <span className="text-[10px] font-bold text-white truncate max-w-[90px]">{win1Host.nickname}</span>
                    {!win1Muted ? <Mic className="w-2.5 h-2.5 text-emerald-400" /> : <MicOff className="w-2.5 h-2.5 text-rose-400" />}
                  </div>
                )}
              </div>
            </div>
            {isMiniOrPip ? (
              <div className="absolute bottom-1 inset-x-1 z-10 pointer-events-none flex items-center justify-between gap-1 bg-black/60 rounded px-1 py-0.5">
                <span className="text-[9px] font-bold text-white truncate">{ownHost.nickname}</span>
                <span className="text-[9px] font-black text-pink-300 tabular-nums shrink-0">{ownScore}</span>
              </div>
            ) : (
              <>
                <div className="absolute top-2 left-2 z-10 flex items-center gap-1.5 pointer-events-none">
                  <div
                    className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold backdrop-blur-md border transition-colors ${
                      ownScore > opponentScore
                        ? 'bg-gradient-to-r from-amber-500/85 to-orange-500/85 border-amber-300/80 text-white shadow-[0_0_10px_rgba(245,158,11,0.45)]'
                        : 'bg-black/45 border-white/10 text-white/80'
                    }`}
                  >
                    {ownScore > opponentScore && <Trophy className="h-3 w-3 text-yellow-200" />}
                    <span>
                      {ownScore > opponentScore
                        ? `Winning x${ownScore.toLocaleString()}`
                        : ownScore === opponentScore
                        ? `Tie · ${ownScore.toLocaleString()}`
                        : `${ownScore.toLocaleString()} pts`}
                    </span>
                  </div>
                </div>
                {(() => {
                  const slot0Uid = String(slot0Participant?.userId || ownHost.userId || '');
                  const isSlot0Local = mySlotIdx === 0 || (maxParticipants === 2 && isCurrentHost);
                  const slot0Muted = isSlot0Local
                    ? !micOn
                    : Boolean(remoteMicMutedMap[slot0Uid] ?? slot0Participant?.isMuted);
                  const slot0VideoActive =
                    leftVideoReady || Boolean(slot0Participant?.rtcUid && remoteTracksMap[String(slot0Participant.rtcUid)]);
                  return (
                    <button
                      type="button"
                      data-video-active={slot0VideoActive ? 'true' : 'false'}
                      onClick={isSlot0Local && onToggleMic ? onToggleMic : undefined}
                      aria-label={slot0Muted ? 'Microphone muted' : 'Microphone active'}
                      className={`absolute bottom-2 right-2 z-20 flex h-7 w-7 items-center justify-center rounded-full border backdrop-blur-md ${
                        slot0Muted
                          ? 'border-red-400/60 bg-red-600/70 text-white'
                          : 'border-white/20 bg-black/45 text-white'
                      } ${isSlot0Local && onToggleMic ? 'pointer-events-auto' : 'pointer-events-none'}`}
                    >
                      {slot0Muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    </button>
                  );
                })()}
                {!isFinished && !isParticipatingPkHost && maxParticipants !== 4 && (
                  <div className="absolute bottom-2 left-2 z-20 pointer-events-auto flex flex-col items-center gap-0.5">
                    <AnimatePresence>
                      {tapParticles
                        .filter((p) => p.side === 'left')
                        .map((p) => (
                          <motion.span
                            key={p.id}
                            initial={{ opacity: 1, y: 0, x: p.offsetX, scale: 0.8 }}
                            animate={{ opacity: 0, y: -44, x: p.offsetX, scale: 1.15 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.65, ease: 'easeOut' }}
                            className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap text-xs font-black text-pink-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
                          >
                            +1 🌸
                          </motion.span>
                        ))}
                    </AnimatePresence>
                    <button
                      type="button"
                      disabled={maxTapsReached || myTapCount >= MAX_PK_TAPS}
                      onClick={(e) => handleQuickTapBoost(e, 'left')}
                      aria-label="Send free Flower boost (+1 PK point)"
                      className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center shadow-md transition-transform text-lg leading-none select-none ${
                        maxTapsReached || myTapCount >= MAX_PK_TAPS
                          ? 'bg-black/40 border-white/15 opacity-45 grayscale cursor-not-allowed'
                          : 'bg-white/20 border-white/40 active:scale-90'
                      }`}
                    >
                      🌸
                    </button>
                    <span className="px-1.5 py-[1px] rounded-full bg-black/65 text-[9px] font-bold text-white/90 tabular-nums border border-white/15">
                      {maxTapsReached || myTapCount >= MAX_PK_TAPS ? 'Max 200' : `${MAX_PK_TAPS - myTapCount}`}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
            );
          })()}

          {/* Window 2: Host 2 (2P: Right 50%, 3P: Top-Right col-2 row-1, 4P: Bottom-Left col-1 row-2) */}
          {(() => {
            const win2Host =
              maxParticipants >= 3
                ? slot1Participant || (!rawParticipants.length ? opponentHost : null)
                : opponentHost;
            const win2Side: 'left' | 'right' = maxParticipants === 4 ? 'left' : 'right';
            const isWin2Selected =
              maxParticipants >= 3 ? selectedSlotIdx === 1 : selectedSide === 'right';
            return (
          <div
            onClick={() => {
              if (!isMiniOrPip) {
                setSelectedSide(win2Side);
                setSelectedSlotIdx(1);
                if (win2Host?.userId) setSelectedTargetHostId(String(win2Host.userId));
              }
            }}
            className={
              isMiniOrPip
                ? 'relative flex-1 h-full overflow-hidden bg-[#1a0d1e]'
                : maxParticipants === 4
                ? `col-start-1 row-start-2 relative w-full h-full min-w-0 min-h-0 overflow-hidden bg-[#1a0d1e] transition-colors cursor-pointer ${
                    isWin2Selected
                      ? 'border-2 border-fuchsia-300 shadow-[0_0_16px_rgba(244,114,182,0.5)]'
                      : 'border border-white/15'
                  }`
                : maxParticipants === 3
                ? `col-start-2 row-start-1 relative w-full h-full min-w-0 min-h-0 overflow-hidden bg-[#1a0d1e] transition-colors cursor-pointer ${
                    isWin2Selected
                      ? 'border-2 border-pink-500 shadow-[0_0_16px_rgba(236,72,153,0.45)]'
                      : 'border border-white/15'
                  }`
                : `relative flex-1 h-full overflow-hidden bg-[#1a0d1e] transition-colors cursor-pointer ${
                    selectedSide === 'right'
                      ? 'border-pink-500 shadow-[0_0_20px_rgba(236,72,153,0.5)]'
                      : 'border-white/10 hover:border-pink-500/50'
                  }`
            }
          >
            {/* Live Video Mount Point (always opacity-100 so Android WebView never suspends decode) */}
            <div className="absolute inset-0 z-[1]">
              <PKVideoMount id="pk-video-right" />
            </div>

            {/* Camera-Off / Audio Mode / Waiting Placeholder */}
            <div
              className={`absolute inset-0 z-[5] flex flex-col items-center justify-center overflow-hidden pointer-events-none bg-gradient-to-br from-[#161b3a] via-[#101229] to-[#080917] transition-opacity duration-200 ${
                win2Host && rightVideoReady && !(maxParticipants >= 3 ? (win2Host as any)?.type === 'voice' : isRightVoiceOnly) ? 'opacity-0' : 'opacity-100'
              }`}
            >
              {win2Host ? (
                <>
                  {win2Host.avatar && (
                    <img
                      src={getMediaUrl(win2Host.avatar)}
                      alt=""
                      className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-30 scale-125"
                    />
                  )}
                  <div className="relative z-10 flex flex-col items-center gap-1.5 px-2 text-center">
                    <div className={`${isMiniOrPip ? 'w-10 h-10' : maxParticipants >= 3 ? 'w-12 h-12' : 'w-20 h-20'} rounded-full overflow-hidden border-2 border-sky-400/70 shadow-xl bg-blue-950 flex items-center justify-center`}>
                      {win2Host.avatar ? (
                        <img src={getMediaUrl(win2Host.avatar)} alt={win2Host.nickname} className="w-full h-full object-cover" />
                      ) : (
                        <span className="font-black text-xl text-sky-200">{(win2Host.nickname || 'H').charAt(0)}</span>
                      )}
                    </div>
                    {!isMiniOrPip && (
                      <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/55 border border-white/10">
                        <span className="text-[10px] font-bold text-white truncate max-w-[90px]">{win2Host.nickname}</span>
                        <Mic className="w-2.5 h-2.5 text-emerald-400" />
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="relative z-10 flex flex-col items-center gap-2 px-2 text-center">
                  <div className="w-11 h-11 rounded-full border-2 border-dashed border-fuchsia-400/60 bg-fuchsia-500/10 flex items-center justify-center animate-pulse">
                    <UsersIcon className="w-5 h-5 text-fuchsia-300" />
                  </div>
                  <span className="text-[11px] font-bold text-white/75 animate-pulse">Waiting for Host…</span>
                </div>
              )}
            </div>

            {isMiniOrPip ? (
              <div className="absolute bottom-1 inset-x-1 z-10 pointer-events-none flex items-center justify-between gap-1 bg-black/60 rounded px-1 py-0.5">
                <span className="text-[9px] font-black text-sky-300 tabular-nums shrink-0">{opponentScore}</span>
                <span className="text-[9px] font-bold text-white truncate text-right">{win2Host?.nickname || opponentHost.nickname}</span>
              </div>
            ) : (
              <>
                {maxParticipants !== 4 && (
                  <div className="absolute top-2 right-2 z-20 flex flex-col items-end gap-1.5">
                    <div className="flex items-center gap-1.5 pointer-events-none">
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-md bg-gradient-to-br from-[#FFC83D] to-[#FF9F1C] px-1.5 text-[10px] font-black text-[#2a1200] shadow">{win2Host?.level || 1}</span>
                      <div
                        className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold backdrop-blur-md border transition-colors ${
                          opponentScore > ownScore
                            ? 'bg-gradient-to-r from-amber-500/85 to-orange-500/85 border-amber-300/80 text-white shadow-[0_0_10px_rgba(245,158,11,0.45)]'
                            : 'bg-black/45 border-white/10 text-white/80'
                        }`}
                      >
                        {opponentScore > ownScore && <Trophy className="h-3 w-3 text-yellow-200" />}
                        <span>
                          {opponentScore > ownScore
                            ? `Winning x${opponentScore.toLocaleString()}`
                            : opponentScore === ownScore
                            ? `Tie · ${opponentScore.toLocaleString()}`
                            : `${opponentScore.toLocaleString()} pts`}
                        </span>
                      </div>
                    </div>
                    <button type="button" onClick={isCurrentHost ? handleToggleOpponentMute : undefined} aria-label={isOpponentMuted ? "Unmute opponent speaker" : "Mute opponent speaker"} className={`flex h-7 w-7 items-center justify-center rounded-full border backdrop-blur-md transition ${isOpponentMuted ? "border-red-400/60 bg-red-600/75 text-white" : "border-white/15 bg-black/45 text-white/85"} ${isCurrentHost ? "pointer-events-auto active:scale-95" : "pointer-events-none"}`}>
                      {isOpponentMuted ? <SpeakerOff className="h-3.5 w-3.5" /> : <SpeakerOn className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                )}

                {win2Host && (() => {
                  const win2Uid = String(win2Host?.userId || '');
                  const win2Muted =
                    mySlotIdx === 1 ? !micOn : Boolean(remoteMicMutedMap[win2Uid] ?? (win2Host as any)?.isMuted);
                  return (
                    <button
                      type="button"
                      onClick={mySlotIdx === 1 && onToggleMic ? onToggleMic : undefined}
                      aria-label={win2Muted ? 'Microphone muted' : 'Microphone active'}
                      className={`absolute bottom-2 ${maxParticipants === 4 ? 'right-2' : 'left-2'} z-10 flex h-7 w-7 items-center justify-center rounded-full border backdrop-blur-md ${
                        win2Muted
                          ? 'border-red-400/60 bg-red-600/70 text-white'
                          : 'border-white/20 bg-black/45 text-white'
                      } ${mySlotIdx === 1 && onToggleMic ? 'pointer-events-auto' : 'pointer-events-none'}`}
                    >
                      {win2Muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    </button>
                  );
                })()}

                {/* In 4P Team PK, Bottom-Left of Window 2 carries the Flower boost button cleanly */}
                {!isFinished && !isParticipatingPkHost && maxParticipants === 4 && (
                  <div className="absolute bottom-2 left-2 z-20 pointer-events-auto flex flex-col items-center gap-0.5">
                    <AnimatePresence>
                      {tapParticles
                        .filter((p) => p.side === 'left')
                        .map((p) => (
                          <motion.span
                            key={p.id}
                            initial={{ opacity: 1, y: 0, x: p.offsetX, scale: 0.8 }}
                            animate={{ opacity: 0, y: -44, x: p.offsetX, scale: 1.15 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.65, ease: 'easeOut' }}
                            className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap text-xs font-black text-pink-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
                          >
                            +1 🌸
                          </motion.span>
                        ))}
                    </AnimatePresence>
                    <button
                      type="button"
                      disabled={maxTapsReached || myTapCount >= MAX_PK_TAPS}
                      onClick={(e) => handleQuickTapBoost(e, 'left')}
                      aria-label="Send free Flower boost (+1 PK point)"
                      className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center shadow-md transition-transform text-lg leading-none select-none ${
                        maxTapsReached || myTapCount >= MAX_PK_TAPS
                          ? 'bg-black/40 border-white/15 opacity-45 grayscale cursor-not-allowed'
                          : 'bg-white/20 border-white/40 active:scale-90'
                      }`}
                    >
                      🌸
                    </button>
                    <span className="px-1.5 py-[1px] rounded-full bg-black/65 text-[9px] font-bold text-white/90 tabular-nums border border-white/15">
                      {maxTapsReached || myTapCount >= MAX_PK_TAPS ? 'Max 200' : `${MAX_PK_TAPS - myTapCount}`}
                    </span>
                  </div>
                )}

                {/* In 2P Single PK, Bottom-Right of Window 2 carries the Egg boost button cleanly */}
                {!isFinished && !isParticipatingPkHost && maxParticipants === 2 && (
                  <div className="absolute bottom-2 right-2 z-20 pointer-events-auto flex flex-col items-center gap-0.5">
                    <AnimatePresence>
                      {tapParticles
                        .filter((p) => p.side === 'right')
                        .map((p) => (
                          <motion.span
                            key={p.id}
                            initial={{ opacity: 1, y: 0, x: p.offsetX, scale: 0.8 }}
                            animate={{ opacity: 0, y: -44, x: p.offsetX, scale: 1.15 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.65, ease: 'easeOut' }}
                            className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap text-xs font-black text-amber-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
                          >
                            +1 🍳
                          </motion.span>
                        ))}
                    </AnimatePresence>
                    <button
                      type="button"
                      disabled={maxTapsReached || myTapCount >= MAX_PK_TAPS}
                      onClick={(e) => handleQuickTapBoost(e, 'right')}
                      aria-label="Send free Egg boost (+1 PK point)"
                      className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center shadow-md transition-transform text-lg leading-none select-none ${
                        maxTapsReached || myTapCount >= MAX_PK_TAPS
                          ? 'bg-black/40 border-white/15 opacity-45 grayscale cursor-not-allowed'
                          : 'bg-white/20 border-white/40 active:scale-90'
                      }`}
                    >
                      🍳
                    </button>
                    <span className="px-1.5 py-[1px] rounded-full bg-black/65 text-[9px] font-bold text-white/90 tabular-nums border border-white/15">
                      {maxTapsReached || myTapCount >= MAX_PK_TAPS ? 'Max 200' : `${MAX_PK_TAPS - myTapCount}`}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
            );
          })()}

          {/* Window 3: Host 3 (3P: Bottom-Right col-2 row-2, 4P: Top-Right col-2 row-1) */}
          {!isMiniOrPip && maxParticipants >= 3 && (
            <div
              onClick={() => {
                setSelectedSide('right');
                setSelectedSlotIdx(2);
                if (slot2Participant?.userId) setSelectedTargetHostId(String(slot2Participant.userId));
              }}
              className={
                maxParticipants === 4
                  ? `col-start-2 row-start-1 relative w-full h-full min-w-0 min-h-0 overflow-hidden bg-[#150d26] transition-colors cursor-pointer ${
                      selectedSlotIdx === 2
                        ? 'border-2 border-pink-500 shadow-[0_0_16px_rgba(236,72,153,0.5)]'
                        : 'border border-white/15'
                    }`
                  : `col-start-2 row-start-2 relative w-full h-full min-w-0 min-h-0 overflow-hidden bg-[#150d26] transition-colors cursor-pointer ${
                      selectedSlotIdx === 2
                        ? 'border-2 border-pink-500 shadow-[0_0_16px_rgba(236,72,153,0.5)]'
                        : 'border border-white/15'
                    }`
              }
            >
              <div className="absolute inset-0 z-[1]">
                <PKVideoMount id="pk-video-slot-2" />
              </div>
              <div
                className={`absolute inset-0 z-[5] flex flex-col items-center justify-center overflow-hidden pointer-events-none bg-gradient-to-br from-[#1f1238] via-[#130a26] to-[#0a0616] px-2 text-center transition-opacity duration-200 ${
                  slot2Participant && extraVideoReady[2] ? 'opacity-0' : 'opacity-100'
                }`}
              >
                {slot2Participant ? (
                  <>
                    {slot2Participant.avatar && (
                      <img src={getMediaUrl(slot2Participant.avatar)} alt="" className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-30 scale-125" />
                    )}
                    <div className="relative z-10 w-12 h-12 rounded-full overflow-hidden border-2 border-fuchsia-400/70 shadow-lg bg-purple-950 flex items-center justify-center mb-1">
                      {slot2Participant.avatar ? (
                        <img src={getMediaUrl(slot2Participant.avatar)} alt={slot2Participant.nickname} className="w-full h-full object-cover" />
                      ) : (
                        <span className="font-black text-base text-purple-200">{(slot2Participant.nickname || 'P').charAt(0)}</span>
                      )}
                    </div>
                    <div className="relative z-10 flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/55 border border-white/10">
                      <span className="text-[10px] font-bold text-white truncate max-w-[88px]">
                        {slot2Participant.nickname || 'Host 3'}
                      </span>
                      <Mic className="w-2.5 h-2.5 text-emerald-400" />
                    </div>
                  </>
                ) : (
                  <div className="relative z-10 flex flex-col items-center gap-2">
                    <div className="w-11 h-11 rounded-full border-2 border-dashed border-sky-400/60 bg-sky-500/10 flex items-center justify-center animate-pulse">
                      <UsersIcon className="w-5 h-5 text-sky-300" />
                    </div>
                    <span className="text-[11px] font-bold text-white/75 animate-pulse">Waiting for Host…</span>
                  </div>
                )}
              </div>

              {/* In 4P mode Window 3 is Top-Right, so it shows Team B's Win x{score} + speaker toggle */}
              {maxParticipants === 4 && (
                <div className="absolute top-2 right-2 z-20 flex flex-col items-end gap-1.5">
                  <div className="flex items-center gap-1.5 pointer-events-none">
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-md bg-gradient-to-br from-[#FFC83D] to-[#FF9F1C] px-1.5 text-[10px] font-black text-[#2a1200] shadow">{slot2Participant?.level || 1}</span>
                    <div
                      className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold backdrop-blur-md border transition-colors ${
                        opponentScore > ownScore
                          ? 'bg-gradient-to-r from-amber-500/85 to-orange-500/85 border-amber-300/80 text-white shadow-[0_0_10px_rgba(245,158,11,0.45)]'
                          : 'bg-black/45 border-white/10 text-white/80'
                      }`}
                    >
                      {opponentScore > ownScore && <Trophy className="h-3 w-3 text-yellow-200" />}
                      <span>
                        {opponentScore > ownScore
                          ? `Winning x${opponentScore.toLocaleString()}`
                          : opponentScore === ownScore
                          ? `Tie · ${opponentScore.toLocaleString()}`
                          : `${opponentScore.toLocaleString()} pts`}
                      </span>
                    </div>
                  </div>
                  <button type="button" onClick={isCurrentHost ? handleToggleOpponentMute : undefined} aria-label={isOpponentMuted ? "Unmute opponent speaker" : "Mute opponent speaker"} className={`flex h-7 w-7 items-center justify-center rounded-full border backdrop-blur-md transition ${isOpponentMuted ? "border-red-400/60 bg-red-600/75 text-white" : "border-white/15 bg-black/45 text-white/85"} ${isCurrentHost ? "pointer-events-auto active:scale-95" : "pointer-events-none"}`}>
                    {isOpponentMuted ? <SpeakerOff className="h-3.5 w-3.5" /> : <SpeakerOn className="h-3.5 w-3.5" />}
                  </button>
                </div>
              )}

              {slot2Participant && (() => {
                const slot2Uid = String(slot2Participant?.userId || '');
                const slot2Muted =
                  mySlotIdx === 2 ? !micOn : Boolean(remoteMicMutedMap[slot2Uid] ?? slot2Participant?.isMuted);
                return (
                  <button
                    type="button"
                    onClick={mySlotIdx === 2 && onToggleMic ? onToggleMic : undefined}
                    aria-label={slot2Muted ? 'Microphone muted' : 'Microphone active'}
                    className={`absolute bottom-2 left-2 z-10 flex h-7 w-7 items-center justify-center rounded-full border backdrop-blur-md ${
                      slot2Muted
                        ? 'border-red-400/60 bg-red-600/70 text-white'
                        : 'border-white/20 bg-black/45 text-white'
                    } ${mySlotIdx === 2 && onToggleMic ? 'pointer-events-auto' : 'pointer-events-none'}`}
                  >
                    {slot2Muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  </button>
                );
              })()}

              {/* In 3P Team PK, Window 3 is Bottom-Right -> renders the Egg quick-tap button cleanly */}
              {!isFinished && !isParticipatingPkHost && maxParticipants === 3 && (
                <div className="absolute bottom-2 right-2 z-20 pointer-events-auto flex flex-col items-center gap-0.5">
                  <AnimatePresence>
                    {tapParticles
                      .filter((p) => p.side === 'right')
                      .map((p) => (
                        <motion.span
                          key={p.id}
                          initial={{ opacity: 1, y: 0, x: p.offsetX, scale: 0.8 }}
                          animate={{ opacity: 0, y: -44, x: p.offsetX, scale: 1.15 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.65, ease: 'easeOut' }}
                          className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap text-xs font-black text-amber-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
                        >
                          +1 🍳
                        </motion.span>
                      ))}
                  </AnimatePresence>
                  <button
                    type="button"
                    disabled={maxTapsReached || myTapCount >= MAX_PK_TAPS}
                    onClick={(e) => handleQuickTapBoost(e, 'right')}
                    aria-label="Send free Egg boost (+1 PK point)"
                    className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center shadow-md transition-transform text-lg leading-none select-none ${
                      maxTapsReached || myTapCount >= MAX_PK_TAPS
                        ? 'bg-black/40 border-white/15 opacity-45 grayscale cursor-not-allowed'
                        : 'bg-white/20 border-white/40 active:scale-90'
                    }`}
                  >
                    🍳
                  </button>
                  <span className="px-1.5 py-[1px] rounded-full bg-black/65 text-[9px] font-bold text-white/90 tabular-nums border border-white/15">
                    {maxTapsReached || myTapCount >= MAX_PK_TAPS ? 'Max 200' : `${MAX_PK_TAPS - myTapCount}`}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Window 4: Host 4 (4P: Bottom-Right col-2 row-2) */}
          {!isMiniOrPip && maxParticipants >= 4 && (
            <div
              onClick={() => {
                setSelectedSide('right');
                setSelectedSlotIdx(3);
                if (slot3Participant?.userId) setSelectedTargetHostId(String(slot3Participant.userId));
              }}
              className={`col-start-2 row-start-2 relative w-full h-full min-w-0 min-h-0 overflow-hidden bg-[#1a0f2e] transition-colors cursor-pointer ${
                selectedSlotIdx === 3
                  ? 'border-2 border-pink-500 shadow-[0_0_16px_rgba(236,72,153,0.5)]'
                  : 'border border-white/15'
              }`}
            >
              <div className="absolute inset-0 z-[1]">
                <PKVideoMount id="pk-video-slot-3" />
              </div>
              <div
                className={`absolute inset-0 z-[5] flex flex-col items-center justify-center overflow-hidden pointer-events-none bg-gradient-to-br from-[#24133e] via-[#140b29] to-[#0a0616] px-2 text-center transition-opacity duration-200 ${
                  slot3Participant && extraVideoReady[3] ? 'opacity-0' : 'opacity-100'
                }`}
              >
                {slot3Participant ? (
                  <>
                    {slot3Participant.avatar && (
                      <img src={getMediaUrl(slot3Participant.avatar)} alt="" className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-30 scale-125" />
                    )}
                    <div className="relative z-10 w-12 h-12 rounded-full overflow-hidden border-2 border-pink-400/70 shadow-lg bg-pink-950 flex items-center justify-center mb-1">
                      {slot3Participant.avatar ? (
                        <img src={getMediaUrl(slot3Participant.avatar)} alt={slot3Participant.nickname} className="w-full h-full object-cover" />
                      ) : (
                        <span className="font-black text-base text-pink-200">{(slot3Participant.nickname || 'P').charAt(0)}</span>
                      )}
                    </div>
                    <div className="relative z-10 flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/55 border border-white/10">
                      <span className="text-[10px] font-bold text-white truncate max-w-[88px]">
                        {slot3Participant.nickname || 'Host 4'}
                      </span>
                      <Mic className="w-2.5 h-2.5 text-emerald-400" />
                    </div>
                  </>
                ) : (
                  <div className="relative z-10 flex flex-col items-center gap-2">
                    <div className="w-11 h-11 rounded-full border-2 border-dashed border-pink-400/60 bg-pink-500/10 flex items-center justify-center animate-pulse">
                      <UsersIcon className="w-5 h-5 text-pink-300" />
                    </div>
                    <span className="text-[11px] font-bold text-white/75 animate-pulse">Waiting for Host…</span>
                  </div>
                )}
              </div>

              {slot3Participant && (() => {
                const slot3Uid = String(slot3Participant?.userId || '');
                const slot3Muted =
                  mySlotIdx === 3 ? !micOn : Boolean(remoteMicMutedMap[slot3Uid] ?? slot3Participant?.isMuted);
                return (
                  <button
                    type="button"
                    onClick={mySlotIdx === 3 && onToggleMic ? onToggleMic : undefined}
                    aria-label={slot3Muted ? 'Microphone muted' : 'Microphone active'}
                    className={`absolute bottom-2 left-2 z-10 flex h-7 w-7 items-center justify-center rounded-full border backdrop-blur-md ${
                      slot3Muted
                        ? 'border-red-400/60 bg-red-600/70 text-white'
                        : 'border-white/20 bg-black/45 text-white'
                    } ${mySlotIdx === 3 && onToggleMic ? 'pointer-events-auto' : 'pointer-events-none'}`}
                  >
                    {slot3Muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  </button>
                );
              })()}

              {/* In 4P Team PK, Bottom-Right of Window 4 carries the Egg boost button cleanly */}
              {!isFinished && !isParticipatingPkHost && (
                <div className="absolute bottom-2 right-2 z-20 pointer-events-auto flex flex-col items-center gap-0.5">
                  <AnimatePresence>
                    {tapParticles
                      .filter((p) => p.side === 'right')
                      .map((p) => (
                        <motion.span
                          key={p.id}
                          initial={{ opacity: 1, y: 0, x: p.offsetX, scale: 0.8 }}
                          animate={{ opacity: 0, y: -44, x: p.offsetX, scale: 1.15 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.65, ease: 'easeOut' }}
                          className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap text-xs font-black text-amber-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
                        >
                          +1 🍳
                        </motion.span>
                      ))}
                  </AnimatePresence>
                  <button
                    type="button"
                    disabled={maxTapsReached || myTapCount >= MAX_PK_TAPS}
                    onClick={(e) => handleQuickTapBoost(e, 'right')}
                    aria-label="Send free Egg boost (+1 PK point)"
                    className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center shadow-md transition-transform text-lg leading-none select-none ${
                      maxTapsReached || myTapCount >= MAX_PK_TAPS
                        ? 'bg-black/40 border-white/15 opacity-45 grayscale cursor-not-allowed'
                        : 'bg-white/20 border-white/40 active:scale-90'
                    }`}
                  >
                    🍳
                  </button>
                  <span className="px-1.5 py-[1px] rounded-full bg-black/65 text-[9px] font-bold text-white/90 tabular-nums border border-white/15">
                    {maxTapsReached || myTapCount >= MAX_PK_TAPS ? 'Max 200' : `${MAX_PK_TAPS - myTapCount}`}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Approved PK Audience Guest Voice Seat (Bottom-Right of PK Board) */}
        {!isMiniOrPip && activePkGuest && (
          <div className="absolute bottom-2 right-2 z-30">
            <button
              type="button"
              onClick={() => {
                if (isHost) setShowGuestActionPopover((v) => !v);
              }}
              className={`flex items-center gap-2 rounded-full bg-black/75 border border-emerald-400/50 pl-1.5 pr-2.5 py-1 backdrop-blur-md shadow-lg max-w-[180px] ${
                isHost ? 'cursor-pointer active:scale-95 transition' : 'cursor-default'
              }`}
            >
              <div className="relative shrink-0">
                <img
                  src={getMediaUrl(activePkGuest.userAvatar) || '/default-avatar.png'}
                  alt={activePkGuest.userName}
                  className={`w-7 h-7 rounded-full object-cover border-2 ${
                    activePkGuest.isMuted ? 'border-red-400/70' : 'border-emerald-400 animate-pulse'
                  }`}
                />
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full flex items-center justify-center border border-black ${
                    activePkGuest.isMuted ? 'bg-red-500 text-white' : 'bg-emerald-500 text-white'
                  }`}
                >
                  {activePkGuest.isMuted ? <MicOff className="w-2 h-2" /> : <Mic className="w-2 h-2" />}
                </span>
              </div>
              <span className="text-[11px] font-bold text-white truncate">{activePkGuest.userName}</span>
            </button>

            {/* Host Tap-to-Kick Guest Action Popover */}
            {isHost && showGuestActionPopover && (
              <div className="absolute bottom-11 right-0 w-52 rounded-2xl bg-slate-900/95 border border-white/15 p-3 shadow-2xl backdrop-blur-xl z-40">
                <div className="flex items-center gap-2.5 pb-2.5 border-b border-white/10">
                  <img
                    src={getMediaUrl(activePkGuest.userAvatar) || '/default-avatar.png'}
                    alt={activePkGuest.userName}
                    className="w-9 h-9 rounded-full object-cover border border-emerald-400/60 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-white truncate">{activePkGuest.userName}</p>
                    <p className="text-[10px] text-emerald-300">
                      {activePkGuest.isMuted ? 'Mic Muted' : 'Speaking on PK Call'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowGuestActionPopover(false)}
                    className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-white/70 hover:text-white"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleRemovePkGuest}
                  className="mt-2.5 w-full py-1.5 px-3 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white text-xs font-bold shadow-md active:scale-95 transition"
                >
                  Kick from Call
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {!isMiniOrPip && (
      <>
      {/* 4. SUPPORTERS STRIP (Own pink left, Opponent blue right) */}
      <PKSupporters
        ownSupporters={ownTopSupporters}
        opponentSupporters={oppTopSupporters}
        onUserClick={onUserClick}
      />

      <GiftPopupStack socket={socket} roomId={currentStreamId || (isSideA ? streamIdA : streamIdB) || streamIdA || ''} acceptedRoomIds={[currentStreamId, streamIdA, streamIdB, battleId].filter(Boolean) as string[]} />

      {/* 5. CHAT AREA + CO-GUESTS + FLOATING EVENT CARD */}
      <div className="relative z-10 flex-1 min-h-0 overflow-hidden mt-1 flex items-end px-2.5 pb-1 bg-transparent">
        <div className="min-w-0 flex-1 h-full min-h-0 flex items-end">
          <RoomChatPanel
            socket={socket}
            roomType="pk"
            roomId={currentStreamId || (isSideA ? streamIdA : streamIdB) || streamIdA || ''}
            messages={messages}
            initialGlobalFeed={overlayGlobalFeed}
            initialRoomEvents={overlayRoomEvents}
            onOpenGiftTab={() =>
              onSendGift(
                selectedTargetHostId || (selectedSide === 'left' ? ownHost.userId : opponentHost.userId),
                selectedSide
              )
            }
            onMinimizeBeforeNavigate={onMinimize}
          />
        </div>
        <div className="ml-2 mb-1 flex shrink-0 flex-col items-end gap-2">
          {customRightOverlay ? (
            customRightOverlay
          ) : (
            <PKCoGuestPanel
              guests={ownRoomCoGuests}
              isHost={isCurrentHost}
              onMuteGuest={onMuteSpeaker}
              onRemoveGuest={onKickSpeaker}
              onUserClick={onUserClick}
            />
          )}
        </div>
      </div>

      {/* 6. BOTTOM ACTION BAR */}
      <PKDebugOverlay
        visible={!isMiniOrPip && showPkDebug}
        onClose={() => {
          setShowPkDebug(false);
          try { window.localStorage?.setItem('pkdebug', '0'); } catch {}
        }}
        collectorRef={pkDebugCollectorRef}
        orderedSlots={orderedSlots}
        maxParticipants={maxParticipants}
        remoteVideoMapRef={remoteVideoMapRef}
        isCurrentHost={isCurrentHost}
        localMediaStream={localMediaStream}
      />
      <PKBottomBar
        showChatInput={showChatInput}
        setShowChatInput={setShowChatInput}
        onSendChatMessage={handleSendChatMessage}
        socket={socket}
        roomId={currentStreamId || (isSideA ? streamIdA : streamIdB) || streamIdA || ''}
        mentionUsers={[
          ...(ownHost?.userId ? [{ _id: String(ownHost.userId), nickname: ownHost.nickname || 'Host', avatar: ownHost.avatar }] : []),
          ...(ownRoomCoGuests || []).map((g: any) => ({ _id: String(g.userId), nickname: g.nickname || 'Guest', avatar: g.avatar })),
          ...(ownTopSupporters || []).map((s: any) => ({ _id: String(s.userId), nickname: s.nickname || 'Supporter', avatar: s.avatar })),
        ]}
        micOn={micOn}
        canToggleMic={isCurrentHost || isSpeaker}
        onToggleMic={onToggleMic}
        isHost={isCurrentHost}
        pkCallStatus={pkCallStatus}
        pkCallMicMuted={pkCallMicMuted}
        onJoinPkCall={handleJoinPkCall}
        onCancelPkCall={handleCancelPkCall}
        onLeavePkCall={handleLeavePkCall}
        onTogglePkCallMic={handleTogglePkCallMic}
        onOpenTools={onOpenTools}
        onOpenEffects={onOpenBeauty || onOpenFilters}
        onInvite={onOpenInvite || onOpenInviteCall}
        onOpenGame={() => {
          useLivePlayerStore.getState().setMinimized(true);
          navigate('/game/teen-patti-gold');
        }}
        onOpenGift={() => {
          if (onOpenGift) {
            onOpenGift();
          } else {
            onSendGift(
              selectedTargetHostId || (selectedSide === 'left' ? ownHost.userId : opponentHost.userId),
              selectedSide
            );
          }
        }}
      />
      </>
      )}
      {!isMiniOrPip && showWishModal && (
        <MakeAWishModal
          isOpen={showWishModal}
          onClose={() => setShowWishModal(false)}
          roomType="live"
          roomId={currentStreamId || streamIdA || ''}
          currentWish={overlayWish}
          onUpdated={async (w) => {
            setShowWishModal(false);
            setOverlayWish(w);
            const nextWish = w
              ? { name: w.gift?.name || 'Wish', icon: w.gift?.icon, targetCount: w.targetCount, receivedCount: w.receivedCount || 0 }
              : null;
            setLiveWish(nextWish);
            if (battleId) {
              try {
                await pkApi.updateWish(battleId, nextWish ? { name: nextWish.name || 'Gift', icon: nextWish.icon, targetCount: nextWish.targetCount || 1 } : null);
              } catch {}
            }
          }}
        />
      )}

      {/* 5. QUIT PK CONFIRMATION MODAL */}
      <AnimatePresence>
        {!isMiniOrPip && showQuitConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="w-full max-w-xs rounded-3xl bg-[#140d2b] border border-red-500/40 p-6 shadow-2xl text-center text-white"
            >
              <div className="w-14 h-14 rounded-full bg-red-500/20 border border-red-500/40 flex items-center justify-center mx-auto mb-3 text-red-400">
                <X className="w-7 h-7" />
              </div>
              <h3 className="text-base font-black text-white mb-1.5">Leave PK Battle?</h3>
              <p className="text-xs text-white/70 mb-5 leading-relaxed">
                If you leave early, you forfeit this battle. Your opponent will immediately win and be awarded <span className="text-amber-300 font-extrabold">+300 bonus points</span>!
              </p>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowQuitConfirm(false)}
                  className="flex-1 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-all active:scale-95"
                >
                  Stay
                </button>
                <button
                  type="button"
                  onClick={handleConfirmQuit}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-xs font-black text-white shadow-lg shadow-red-600/30 active:scale-95 transition-all"
                >
                  Quit & Forfeit
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 6. VICTORY / SETTLEMENT OVERLAY AT FINISH */}
      <AnimatePresence>
        {isFinished && (
          isMiniOrPip ? (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/75 p-2 text-center pointer-events-none"
            >
              <Trophy className="w-6 h-6 text-amber-400 mb-1" />
              <p className="text-[11px] font-black text-white uppercase truncate max-w-full">
                {isForfeited
                  ? `${winner === 'left' ? leftHost.nickname : rightHost.nickname} WINS!`
                  : winner === 'tie'
                  ? 'PK TIED!'
                  : winner === 'left'
                  ? `${leftHost.nickname} WINS!`
                  : `${rightHost.nickname} WINS!`}
              </p>
              {autoCloseCountdown !== null && (
                <span className="text-[9px] text-purple-300 font-bold mt-0.5">
                  Returning in {autoCloseCountdown}s
                </span>
              )}
            </motion.div>
          ) : (
          <motion.div
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/90 backdrop-blur-xl p-6 text-center"
          >
            <motion.div
              initial={{ y: -30 }}
              animate={{ y: 0 }}
              transition={{ type: 'spring', damping: 15 }}
              className="flex flex-col items-center max-w-xs"
            >
              <div className="w-20 h-20 rounded-full bg-gradient-to-tr from-amber-400 via-yellow-400 to-amber-500 flex items-center justify-center shadow-[0_0_50px_rgba(251,191,36,0.7)] mb-4">
                <Trophy className="w-10 h-10 text-black" />
              </div>

              <h2 className="text-2xl font-black text-white tracking-wider uppercase mb-1 drop-shadow">
                {isForfeited
                  ? `${(winner === 'left' ? leftHost.nickname : rightHost.nickname)} WINS!`
                  : winner === 'tie'
                  ? 'PK BATTLE TIED!'
                  : winner === 'left'
                  ? `${leftHost.nickname} WINS!`
                  : `${rightHost.nickname} WINS!`}
              </h2>

              {isForfeited && (
                <div className="mb-3 px-3 py-1.5 rounded-full bg-amber-500/25 border border-amber-400/50 text-amber-300 text-xs font-black shadow-[0_0_15px_rgba(245,158,11,0.3)] animate-pulse">
                  ⚡ {forfeitData?.forfeitedNickname || (winner === 'left' ? rightHost.nickname : leftHost.nickname)} left early! +{forfeitData?.bonusPoints || 300} Bonus Points Awarded!
                </div>
              )}

              <p className="text-xs text-purple-300 font-bold mb-6">
                Final Score: {leftScore.toLocaleString()} vs {rightScore.toLocaleString()}
              </p>

              <div className="flex flex-col gap-2 w-full">
                <button
                  type="button"
                  onClick={onQuitPK}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-purple-600 via-fuchsia-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 font-black text-sm text-white shadow-xl shadow-purple-600/40 active:scale-95 transition-all"
                >
                  Back to Normal Live {autoCloseCountdown !== null ? `(${autoCloseCountdown}s)` : ''}
                </button>
              </div>
            </motion.div>
          </motion.div>
          )
        )}
      </AnimatePresence>
    </div>
  );
};
