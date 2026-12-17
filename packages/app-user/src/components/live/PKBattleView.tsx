import React, { useState, useEffect, useRef, useMemo } from 'react';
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
} from 'react-icons/pi';
import AgoraRTC from 'agora-rtc-sdk-ng';
import { getMediaUrl } from '../../lib/media';
import { MicRequestBanner } from './MicRequestBanner';
import { GiftPopupStack } from '../room-overlay/GiftPopupStack';
import { RoomChatPanel } from '../room-overlay/RoomChatPanel';
import { WomenHostMissionWidget } from '../room-overlay/WomenHostMissionWidget';
import { useUIStore, useBeautyStore } from '../../stores';
import type { LiveHost, RoomMessage } from './types';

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
    ctx.fillText('🔴 LIVE IN BATTLE', 360, 800);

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
  if (!iconStr) return <span className="text-sm shrink-0">🎁</span>;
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
            fallback.textContent = '🎁';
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
    className="absolute inset-0 w-full h-full overflow-hidden [&_video]:!w-full [&_video]:!h-full [&_video]:!object-cover [&_video]:pointer-events-none [&_div]:!w-full [&_div]:!h-full z-[1]"
  />
));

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
  endsAt?: string | Date;
  isBattleFinished?: boolean;
  leftHost: PKHostData;
  rightHost: PKHostData;
  isHost: boolean;
  currentUserId?: string;
  messages: RoomMessage[];
  onSendMessage: (msg: string) => void;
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
  isMirrored?: boolean;
  agoraChannelA?: string;
  agoraTokenA?: string;
  agoraChannelB?: string;
  agoraTokenB?: string;
  pkBattle?: any;
}

export const PKBattleView: React.FC<PKBattleViewProps> = ({
  battleId,
  streamIdA,
  streamIdB,
  currentStreamId,
  socket,
  localMediaStream,
  initialDurationSeconds = 180,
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
}) => {
  // Resilient target end time calculated from endsAt timestamp or initial duration
  const targetEndTimeRef = useRef<number>(
    endsAt ? new Date(endsAt).getTime() : Date.now() + (initialDurationSeconds || 180) * 1000
  );

  const [timeLeft, setTimeLeft] = useState<number>(() => {
    return Math.max(0, Math.ceil((targetEndTimeRef.current - Date.now()) / 1000));
  });
  const [isFinished, setIsFinished] = useState(Boolean(isBattleFinished));
  const [autoCloseCountdown, setAutoCloseCountdown] = useState<number | null>(null);

  const [textInput, setTextInput] = useState('');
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
  const mySide = isSideA ? 'left' : 'right';
  const opponentSide = isSideA ? 'right' : 'left';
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

  // Immediately re-attach localMediaStream ONLY when the actual live video track ID changes (e.g. beauty swap / camera switch)
  useEffect(() => {
    if (!localMediaStream || isMySideVoiceOnly || (isCurrentHost && !cameraOn)) return;
    const myContainer = document.getElementById(mySide === 'left' ? 'pk-video-left' : 'pk-video-right');
    if (!myContainer) return;
    const vTrack = localMediaStream.getVideoTracks().find((t) => t.readyState === 'live') || localMediaStream.getVideoTracks()[0];
    if (!vTrack || vTrack.readyState !== 'live') return;
    const videoEl = myContainer.querySelector('video:not(.agora_video_player video)') as HTMLVideoElement | null;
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

  useEffect(() => {
    setSelectedSide(isSideA ? 'left' : 'right');
  }, [battleId, isSideA]);

  // Keep callback refs stable across frequent re-renders
  const onEndPKRef = useRef(onEndPK);
  const onQuitPKRef = useRef(onQuitPK);
  useEffect(() => {
    onEndPKRef.current = onEndPK;
    onQuitPKRef.current = onQuitPK;
  });

  // Score computation: monotonically accumulating scores that ONLY INCREASE, never decrease!
  const [liveScoreA, setLiveScoreA] = useState<number>(() => Math.max(0, Number(leftHost.score) || 0));
  const [liveScoreB, setLiveScoreB] = useState<number>(() => Math.max(0, Number(rightHost.score) || 0));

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

  // Main countdown timer: computes exact wall-clock remaining time
  useEffect(() => {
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
  }, [battleId, endsAt]);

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
  const [hasGivenPkLove, setHasGivenPkLove] = useState(false);
  const syntheticStreamRef = useRef<MediaStream | null>(null);

  // Immediately toggle host PK video box visibility when host manually toggles Camera On/Off
  useEffect(() => {
    if (!isCurrentHost) return;
    const myContainer = document.getElementById(mySide === 'left' ? 'pk-video-left' : 'pk-video-right');
    if (!myContainer) return;
    if (!cameraOn) {
      myContainer.classList.remove('bg-black');
      if (mySide === 'left') setLeftVideoReady(false);
      else setRightVideoReady(false);
      myContainer.querySelectorAll('video').forEach((v) => {
        v.style.display = 'none';
      });
    } else {
      myContainer.querySelectorAll('video').forEach((v) => {
        v.style.display = 'block';
        if (v.readyState >= 2 && v.videoWidth > 0) {
          myContainer.classList.add('bg-black');
          if (mySide === 'left') setLeftVideoReady(true);
          else setRightVideoReady(true);
        }
        if (v.paused) {
          v.play().catch(() => {});
        }
      });
    }
  }, [cameraOn, isCurrentHost, mySide]);

  useEffect(() => {
    setHasGivenPkLove(false);
    setIsOpponentMuted(false);
    isOpponentMutedRef.current = false;
  }, [battleId]);

  const handleToggleOpponentMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsOpponentMuted((prev) => {
      const next = !prev;
      isOpponentMutedRef.current = next;
      applyOpponentMuteRef.current?.(next);
      showToast(next ? 'Opponent speaker muted' : 'Opponent speaker unmuted', 'info');
      return next;
    });
  };

  const handleHeartClick = () => {
    onLike?.();

    if (hasGivenPkLove) {
      showToast('You already sent your Love points for this battle! (1 per battle) ❤️', 'info');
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
    showToast(`+100 PK Points sent to ${targetNickname}! ❤️`, 'success');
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
        }
      };

      v.addEventListener('loadeddata', markActiveBacking);
      v.addEventListener('playing', markActiveBacking);
      v.addEventListener('pause', () => {
        if (isCancelled || !v.isConnected) return;
        if (kind === 'local' && isCurrentHostRef.current && !cameraOnRef.current) return;
        const src = v.srcObject as MediaStream | null;
        const vTrack = src?.getVideoTracks?.()[0];
        if (vTrack && vTrack.readyState !== 'live') return;
        console.warn('[PK-DEBUG] unexpected <video> pause detected — auto-resuming:', {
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
      const activeAgoraVideo = container.querySelector('.agora_video_player video') as HTMLVideoElement;
      if (activeAgoraVideo && activeAgoraVideo.readyState >= 2 && !activeAgoraVideo.paused) {
        return;
      }

      let videoEl = container.querySelector('video:not(.agora_video_player video)') as HTMLVideoElement;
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
        container.appendChild(videoEl);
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
      const mySide = mySideRef.current;
      const myContainer = mySide === 'left' ? leftContainer : rightContainer;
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
        const activeAgoraVideo = targetContainer.querySelector('.agora_video_player video') as HTMLVideoElement;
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
      // Co-speaker guests join with UIDs 2,000,000..9,999,999 — isolate them strictly to their own host's room
      // so the opposite side of the PK battle never hears opponent co-speakers.
      if (Number.isFinite(numUid) && numUid >= 2000000 && numUid < 10000000) {
        console.log('[PK-DEBUG] Skipping opponent guest co-speaker (isolated to opponent room):', { uid: uidStr, mediaType });
        return;
      }
      const lockKey = `${uidStr}:${mediaType}`;
      if (subscribingKeys.has(lockKey)) return;

      const targetContainer = opponentSideRef.current === 'left' ? leftContainer : rightContainer;
      if (mediaType === 'video' && user.videoTrack?.isPlaying && targetContainer) {
        const existingAgoraVid = targetContainer.querySelector('.agora_video_player video') as HTMLVideoElement | null;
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
        if (isCancelled || agoraSubClient !== client || fallbackStarted) return;

        if (mediaType === 'video' && targetContainer && user.videoTrack) {
          // Stop any WebRTC fallback so it can never stack on top of Agora
          stopWebRtcReceiver();
          if (fallbackWatchdogTimer) {
            clearTimeout(fallbackWatchdogTimer);
            fallbackWatchdogTimer = null;
          }

          // Remove stale players before calling play() once for this track
          targetContainer.querySelectorAll('.agora_video_player, video').forEach((el) => el.remove());

          try {
            user.videoTrack.play(targetContainer, { fit: 'cover' });
            activeVideoTracks.set(uidStr, user.videoTrack);
            isAgoraVideoActive = true;
            console.log('[PK-DEBUG] track-play success:', { uid: uidStr, mediaType: 'video', source, channel: opponentChannel });
          } catch (playErr) {
            console.error('[PK-DEBUG] track-play failure:', { uid: uidStr, mediaType: 'video', source, err: playErr });
          }

          // Ensure WebView attributes prevent native play icon overlays & auto-resume if Android WebView pauses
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
            setTimeout(() => {
              if (!isCancelled && v.isConnected && v.paused) {
                v.play().catch(() => {});
              }
            }, 150);
          });
        }

        if (mediaType === 'audio' && user.audioTrack) {
          isAgoraAudioActive = true;
          stopWebRtcAudio();
          try {
            user.audioTrack.play();
            if (typeof user.audioTrack.setVolume === 'function') {
              user.audioTrack.setVolume(isOpponentMutedRef.current ? 0 : 100);
            }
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
      } catch (e) {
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
        await client.setClientRole('audience');

        client.on('connection-state-change', (curState: string, prevState: string, reason?: string) => {
          console.log('[PK-DEBUG] connection-state-change:', { prevState, curState, reason, channel: opponentChannel });
        });

        client.on('exception', (evt: any) => {
          console.warn('[PK-DEBUG] exception:', evt);
        });

        client.on('token-privilege-will-expire', () => {
          console.warn('[PK-DEBUG] token-privilege-will-expire:', { channel: opponentChannel });
          renewPkSubscriberToken(client, 'will-expire');
        });

        client.on('token-privilege-did-expire', () => {
          console.warn('[PK-DEBUG] token-privilege-did-expire:', { channel: opponentChannel });
          renewPkSubscriberToken(client, 'did-expire');
        });

        client.on('user-joined', (user: any) => {
          console.log('[PK-DEBUG] user-joined:', { uid: user.uid, channel: opponentChannel });
        });

        client.on('user-left', (user: any, reason?: string) => {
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

        // Full 32-bit random positive UID (10M..2B) to avoid colliding with host or viewer UIDs
        const subUid = Math.floor(Math.random() * 2000000000) + 10000000;
        await client.join(
          AGORA_APP_ID,
          opponentChannel,
          opponentTokenRef.current || null,
          subUid
        );
        if (isCancelled) {
          await client.leave().catch(() => {});
          return;
        }
        isAgoraJoined = true;

        // Subscribe to any opponent users already publishing before join completed
        for (const user of client.remoteUsers) {
          if (isCancelled) break;
          if (user.hasVideo) {
            await subscribeAndPlayRemoteUser(client, user, 'video', 'remoteUsers');
          }
          if (user.hasAudio) {
            await subscribeAndPlayRemoteUser(client, user, 'audio', 'remoteUsers');
          }
        }
      } catch (err) {
        console.warn(`[PK-DEBUG] Agora subClient attempt ${attempt}/3 failed:`, err);
        await cleanupAgoraSub();
        if (isCancelled || fallbackStarted) return;
        if (attempt < 3) {
          agoraRetryTimer = setTimeout(() => {
            setupAgoraSub(attempt + 1);
          }, attempt * 1500);
        } else {
          startWebRtcFallback('agora-join-failed-after-3-attempts');
        }
      }
    };

    setupAgoraSub(1);

    // Watchdog: only trigger WebRTC fallback if Agora fails to deliver video within 6 seconds (skip if opponent is audio-only)
    fallbackWatchdogTimer = setTimeout(() => {
      if (isCancelled || fallbackStarted || isAgoraVideoActive || isOpponentVoiceOnlyRef.current) return;
      const targetContainer = opponentSideRef.current === 'left' ? leftContainer : rightContainer;
      const agoraVid = targetContainer?.querySelector('.agora_video_player video') as HTMLVideoElement | null;
      if (!agoraVid || agoraVid.readyState < 2) {
        startWebRtcFallback('agora-video-timeout-6s');
      }
    }, 6000);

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
          icon: g.icon || g.giftIcon || '🎁',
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
          icon: m.gift.icon || m.gift.animation || '🎁',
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

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    onSendMessage(textInput.trim());
    setTextInput('');
  };

  return (
    <div
      className={
        isMiniOrPip
          ? 'absolute inset-0 z-30 flex flex-col bg-[#080511] text-white overflow-hidden select-none rounded-2xl'
          : 'absolute inset-0 z-30 flex flex-col bg-[#080511] text-white overflow-hidden select-none'
      }
    >
      {/* Dynamic atmospheric ambient glow behind the battle arena (full-screen only) */}
      {!isMiniOrPip && (
        <>
          <div className="absolute top-0 left-0 w-80 h-80 bg-purple-700/20 rounded-full blur-[120px] pointer-events-none" />
          <div className="absolute top-10 right-0 w-80 h-80 bg-pink-700/20 rounded-full blur-[120px] pointer-events-none" />
          <div className="absolute bottom-10 left-1/3 w-80 h-60 bg-indigo-700/15 rounded-full blur-[100px] pointer-events-none" />
        </>
      )}

      {/* 1. TOP HEADER: Back + Merged User Count + Center Remaining Time (Min:Sec) + Tools/Exit */}
      {!isMiniOrPip && isHost && (
        <div className="absolute top-14 left-2.5 z-30 pointer-events-none">
          <WomenHostMissionWidget socket={socket} onBeforeNavigate={onMinimize} />
        </div>
      )}
      {!isMiniOrPip && (
        <GiftPopupStack
          socket={socket}
          roomId={currentStreamId || streamIdA || ''}
          acceptedRoomIds={[streamIdA, streamIdB].filter(Boolean) as string[]}
        />
      )}
      {!isMiniOrPip && (
      <div className="relative z-20 flex items-center justify-between px-3 pt-3 pb-2 shrink-0 border-b border-white/5 bg-black/40 backdrop-blur-md">
        {/* Left: Minimize button & Merged Total Viewers */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onMinimize}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 transition-all active:scale-95 flex items-center justify-center text-white/90"
            aria-label="Back"
          >
            <CaretLeft className="w-5 h-5" />
          </button>

          {/* Merged Audience / User Count */}
          <div
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-purple-500/30 backdrop-blur-md shadow-sm"
            title="Total Merged Viewers"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]" />
            <UsersIcon className="w-3.5 h-3.5 text-purple-300" />
            <span className="text-xs font-black tracking-wide text-white tabular-nums">
              {formatViewerNumber(mergedViewerCount)}
            </span>
            <span className="text-[9px] font-bold uppercase tracking-wider text-purple-200/70 hidden sm:inline">
              Viewers
            </span>
          </div>
        </div>

        {/* Center: Prominent Remaining Time Capsule (Min:Sec) */}
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-gradient-to-r from-purple-950/90 via-black to-pink-950/90 border border-purple-400/40 backdrop-blur-xl shadow-[0_0_20px_rgba(168,85,247,0.35)]">
            <TimerIcon className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
            <span className="text-sm sm:text-base font-black tracking-widest text-amber-300 tabular-nums drop-shadow">
              {formatTime(timeLeft)}
            </span>
          </div>
          <span className="text-[9px] font-extrabold text-white/50 uppercase tracking-widest mt-0.5">
            Round 1 of 1
          </span>
        </div>

        {/* Right: Host Mic, Tools button / Settings & Exit */}
        <div className="flex items-center gap-1.5">
          {/* Quick Host Mic On/Off button */}
          {isHost && onToggleMic && (
            <button
              type="button"
              onClick={onToggleMic}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-black transition-all shadow-sm active:scale-95 ${
                micOn
                  ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.3)]'
                  : 'bg-red-500/25 border-red-400/50 text-red-300'
              }`}
              title={micOn ? 'Microphone On (Tap to Mute)' : 'Microphone Muted (Tap to Unmute)'}
            >
              {micOn ? <Mic className="w-3.5 h-3.5 text-emerald-300 animate-pulse" /> : <MicOff className="w-3.5 h-3.5 text-red-400" />}
              <span className="hidden sm:inline">{micOn ? 'Mic On' : 'Muted'}</span>
            </button>
          )}

          {/* Quick Host Opponent Speaker Mute/Unmute button */}
          {isHost && (
            <button
              type="button"
              onClick={handleToggleOpponentMute}
              className={`flex items-center gap-1 px-2 py-1 rounded-full border text-[11px] font-black transition-all shadow-sm active:scale-95 ${
                isOpponentMuted
                  ? 'bg-red-500/25 border-red-400/50 text-red-300'
                  : 'bg-purple-500/25 border-purple-400/50 text-purple-200'
              }`}
              title={isOpponentMuted ? 'Opponent Speaker Muted (Tap to Unmute)' : 'Opponent Speaker On (Tap to Mute)'}
            >
              {isOpponentMuted ? <SpeakerOff className="w-3.5 h-3.5 text-red-400" /> : <SpeakerOn className="w-3.5 h-3.5 text-purple-200" />}
              <span className="hidden sm:inline">{isOpponentMuted ? 'Spk Off' : 'Speaker'}</span>
            </button>
          )}

          {/* Quick Co-Speakers Pill if any guest on mic */}
          {speakers && speakers.length > 0 && (
            <button
              type="button"
              onClick={onOpenTools}
              className="flex items-center gap-1 px-2 py-1 rounded-full bg-pink-500/20 border border-pink-400/40 text-[10px] font-bold text-pink-300 active:scale-95 shadow-sm"
              title="Active Guest Speakers on Mic"
            >
              <Mic className="w-3 h-3 text-pink-400" />
              <span>{speakers.length}</span>
            </button>
          )}

          {/* Quick Host Call Invite Button (Invite Friends + Viewers to Call in PK) */}
          {isHost && onOpenInviteCall && (
            <button
              type="button"
              onClick={onOpenInviteCall}
              className="flex items-center gap-1 px-2 py-1 rounded-full bg-gradient-to-r from-pink-500/80 to-purple-600/80 hover:from-pink-500 hover:to-purple-600 border border-pink-400/50 text-[11px] font-black text-white transition-all shadow-sm active:scale-95"
              title="Invite Friends & Viewers to Call"
            >
              <PhonePlus className="w-3.5 h-3.5 text-white" />
              <span className="hidden sm:inline">Invite</span>
            </button>
          )}

          {/* Quick Host Live Tools button if Host */}
          {isHost && (
            <button
              type="button"
              onClick={onOpenTools}
              className="flex items-center gap-1 px-2 py-1 rounded-full bg-gradient-to-r from-purple-600/60 to-pink-600/60 hover:from-purple-600 hover:to-pink-600 border border-purple-400/40 text-[11px] font-black text-white transition-all shadow-sm active:scale-95"
              title="Host Live Tools"
            >
              <Sliders className="w-3.5 h-3.5 text-purple-200" />
              <span className="hidden sm:inline">Tools</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenTools}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 transition-all flex items-center justify-center text-white/80 active:scale-95"
            title="Settings & Tools"
          >
            <SettingsIcon className="w-4 h-4" />
          </button>

          {isHost ? (
            <button
              type="button"
              onClick={handleHostQuitClick}
              className="w-8 h-8 rounded-full bg-red-600/40 hover:bg-red-600/70 border border-red-500/40 transition-all flex items-center justify-center text-red-200 active:scale-95"
              title="Quit PK"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            onLeaveStream && (
              <button
                type="button"
                onClick={onLeaveStream}
                className="flex items-center gap-1 px-2.5 h-8 rounded-full bg-red-600/40 hover:bg-red-600/70 border border-red-500/40 transition-all text-[11px] font-black text-red-100 active:scale-95"
                title="Leave Live"
                aria-label="Leave Live"
              >
                <X className="w-3.5 h-3.5" />
                <span>Leave</span>
              </button>
            )
          )}
        </div>
      </div>
      )}

      {/* Host Incoming Mic Request Popup Banner */}
      {!isMiniOrPip && isHost && pendingMicRequester && onAcceptMicRequest && onDeclineMicRequest && (
        <MicRequestBanner
          requester={pendingMicRequester}
          onAccept={onAcceptMicRequest}
          onDecline={onDeclineMicRequest}
        />
      )}

      {/* 2. LIVE STAGE: Two Hosts' Live Videos — always mounted in BOTH full-screen and minimized {[live-1][live-2]} split view */}
      <div
        className={
          isMiniOrPip
            ? 'relative z-10 w-full h-full flex-1 flex flex-col p-0 m-0'
            : 'relative z-10 px-2 shrink-0 h-[48dvh] max-h-[50dvh] flex flex-col justify-center my-1'
        }
      >
        <div
          className={
            isMiniOrPip
              ? 'relative flex gap-[2px] h-full w-full bg-black overflow-hidden'
              : 'relative flex gap-2 h-full rounded-2xl overflow-hidden p-1 bg-gradient-to-r from-purple-950/40 via-black to-pink-950/40 border border-purple-500/30 shadow-2xl'
          }
        >
          {/* Compact Top Overlay when Minimized / PiP */}
          {isMiniOrPip && (
            <div className="absolute top-1.5 inset-x-1.5 z-20 flex items-center justify-between pointer-events-none">
              <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-gradient-to-r from-purple-600/90 to-pink-600/90 shadow-md">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                <span className="text-[8px] font-black text-white tracking-wider uppercase">
                  PK {formatTime(timeLeft)}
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

          {/* Left Host Feed (Host A) */}
          <div
            onClick={() => {
              if (!isMiniOrPip) setSelectedSide('left');
            }}
            className={
              isMiniOrPip
                ? 'relative flex-1 h-full overflow-hidden bg-[#120d22]'
                : `relative flex-1 h-full rounded-xl overflow-hidden bg-[#120d22] border-2 transition-colors cursor-pointer ${
                    selectedSide === 'left'
                      ? 'border-purple-500 shadow-[0_0_20px_rgba(168,85,247,0.5)]'
                      : 'border-white/10 hover:border-purple-500/50'
                  }`
            }
          >
            {/* Live Video Mount Point (Agora/WebRTC video streams attach here) */}
            <PKVideoMount id="pk-video-left" />

            {/* Ambient Background & Poster Fallback (hidden while live video is playing so avatar can never flash) */}
            <div
              className={`absolute inset-0 z-0 flex flex-col items-center justify-center overflow-hidden pointer-events-none ${
                leftVideoReady && !isLeftVoiceOnly ? 'opacity-0' : 'opacity-100'
              }`}
            >
              {leftHost.avatar ? (
                <img
                  src={getMediaUrl(leftHost.avatar)}
                  alt={leftHost.nickname}
                  className="w-full h-full object-cover scale-105 filter brightness-90"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-purple-950 to-indigo-950 flex items-center justify-center font-black text-4xl text-purple-300">
                  {leftHost.nickname.charAt(0)}
                </div>
              )}
              <div className="absolute w-28 h-28 rounded-full bg-purple-500/15 pointer-events-none" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-black/60 pointer-events-none" />
            </div>

            {isMiniOrPip ? (
              <div className="absolute bottom-1 inset-x-1 z-10 pointer-events-none flex items-center justify-between gap-1 bg-black/60 rounded px-1 py-0.5">
                <span className="text-[9px] font-bold text-white truncate">{leftHost.nickname}</span>
                <span className="text-[9px] font-black text-purple-300 tabular-nums shrink-0">{leftScore}</span>
              </div>
            ) : (
              <>
            {/* Top Badges: LIVE + Individual Viewers + Voice / Audio Speaking Waves */}
            <div className="absolute top-2 inset-x-2 flex items-center justify-between z-10 pointer-events-none">
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-full bg-red-600 text-[9px] font-black text-white flex items-center gap-1 shadow-md">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  {isLeftVoiceOnly ? 'AUDIO' : 'LIVE'}
                </span>

                {/* Animated Speaking / Audio wave equalizer OR Host Mute/Unmute Opponent Speaker */}
                {isHost && opponentSide === 'left' ? (
                  <button
                    type="button"
                    onClick={handleToggleOpponentMute}
                    className={`pointer-events-auto flex items-center gap-1 px-2 py-0.5 rounded-full border text-[9px] font-black transition-all active:scale-95 ${
                      isOpponentMuted
                        ? 'bg-red-600/80 border-red-400/60 text-white'
                        : 'bg-black/70 border-emerald-400/50 text-emerald-300'
                    }`}
                    title={isOpponentMuted ? 'Unmute Opponent Speaker' : 'Mute Opponent Speaker'}
                    aria-label={isOpponentMuted ? 'Unmute Opponent Speaker' : 'Mute Opponent Speaker'}
                  >
                    {isOpponentMuted ? <SpeakerOff className="w-3 h-3" /> : <SpeakerOn className="w-3 h-3" />}
                    <span>{isOpponentMuted ? 'Muted' : 'Sound'}</span>
                  </button>
                ) : (
                  <div
                    className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-black/70 border border-emerald-400/40"
                    title="Microphone Active"
                  >
                    <span className="w-1 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="w-1 h-3 rounded-full bg-emerald-400 animate-pulse [animation-delay:150ms]" />
                    <span className="w-1 h-2 rounded-full bg-emerald-400 animate-pulse [animation-delay:300ms]" />
                  </div>
                )}
              </div>

              {/* Host A Individual Viewer Count */}
              <span className="px-2 py-0.5 rounded-full bg-black/70 border border-white/10 text-[10px] font-bold text-white/90">
                👁 {formatViewerNumber(leftViewers)}
              </span>
            </div>

            {/* Bottom Overlay: Host Info & PK Score */}
            <div className="absolute bottom-2 inset-x-2 z-10 pointer-events-none">
              <div className="flex items-center gap-1.5 mb-1">
                <div className="w-7 h-7 rounded-full overflow-hidden border-2 border-purple-400 shrink-0 shadow-md">
                  {leftHost.avatar ? (
                    <img
                      src={getMediaUrl(leftHost.avatar)}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-purple-800 flex items-center justify-center text-xs font-bold text-white">
                      {leftHost.nickname.charAt(0)}
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-black text-white truncate leading-tight drop-shadow">
                    {leftHost.nickname}
                  </p>
                  <span className="px-1.5 py-0.2 rounded bg-purple-500/30 border border-purple-400/30 text-[8px] text-purple-200 font-extrabold uppercase">
                    RANK {leftHost.level || 100}
                  </span>
                </div>
              </div>

              {/* Score Display */}
              <div className="flex items-baseline justify-between bg-black/70 px-2 py-0.5 rounded-lg border border-purple-500/20">
                <span className="text-[9px] uppercase tracking-wider text-purple-300 font-extrabold">
                  PK SCORE
                </span>
                <span className="text-sm sm:text-base font-black text-purple-300 tabular-nums drop-shadow">
                  {leftScore.toLocaleString()}
                </span>
              </div>
            </div>
              </>
            )}
          </div>

          {/* Electric Centered "VS" Badge */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none">
            {isMiniOrPip ? (
              <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-purple-700 via-fuchsia-600 to-pink-600 border border-white flex items-center justify-center shadow-md">
                <span className="text-[9px] font-black italic tracking-tighter text-white">VS</span>
              </div>
            ) : (
            <motion.div
              animate={{ scale: [1, 1.1, 1] }}
              transition={{ repeat: Infinity, duration: 1.8, ease: 'easeInOut' }}
              className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-gradient-to-tr from-purple-700 via-fuchsia-600 to-pink-600 border-2 border-white flex items-center justify-center shadow-[0_0_30px_rgba(236,72,153,0.85)]"
            >
              <Lightning className="absolute -top-2.5 text-yellow-300 w-5 h-5 drop-shadow animate-pulse" />
              <span className="text-lg sm:text-xl font-black italic tracking-tighter text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
                VS
              </span>
              <Lightning className="absolute -bottom-2.5 text-yellow-300 w-5 h-5 drop-shadow animate-pulse" />
            </motion.div>
            )}
          </div>

          {/* Right Host Feed (Host B) */}
          <div
            onClick={() => {
              if (!isMiniOrPip) setSelectedSide('right');
            }}
            className={
              isMiniOrPip
                ? 'relative flex-1 h-full overflow-hidden bg-[#1a0d1e]'
                : `relative flex-1 h-full rounded-xl overflow-hidden bg-[#1a0d1e] border-2 transition-colors cursor-pointer ${
                    selectedSide === 'right'
                      ? 'border-pink-500 shadow-[0_0_20px_rgba(236,72,153,0.5)]'
                      : 'border-white/10 hover:border-pink-500/50'
                  }`
            }
          >
            {/* Live Video Mount Point */}
            <PKVideoMount id="pk-video-right" />

            {/* Ambient Background & Poster Fallback (hidden while live video is playing so avatar can never flash) */}
            <div
              className={`absolute inset-0 z-0 flex flex-col items-center justify-center overflow-hidden pointer-events-none ${
                rightVideoReady && !isRightVoiceOnly ? 'opacity-0' : 'opacity-100'
              }`}
            >
              {rightHost.avatar ? (
                <img
                  src={getMediaUrl(rightHost.avatar)}
                  alt={rightHost.nickname}
                  className="w-full h-full object-cover scale-105 filter brightness-90"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-pink-950 to-rose-950 flex items-center justify-center font-black text-4xl text-pink-300">
                  {rightHost.nickname.charAt(0)}
                </div>
              )}
              <div className="absolute w-28 h-28 rounded-full bg-pink-500/15 pointer-events-none" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-black/60 pointer-events-none" />
            </div>

            {isMiniOrPip ? (
              <div className="absolute bottom-1 inset-x-1 z-10 pointer-events-none flex items-center justify-between gap-1 bg-black/60 rounded px-1 py-0.5">
                <span className="text-[9px] font-black text-pink-300 tabular-nums shrink-0">{rightScore}</span>
                <span className="text-[9px] font-bold text-white truncate text-right">{rightHost.nickname}</span>
              </div>
            ) : (
              <>
            {/* Top Badges: LIVE + Individual Viewers + Voice / Audio Speaking Waves */}
            <div className="absolute top-2 inset-x-2 flex items-center justify-between z-10 pointer-events-none">
              <span className="px-2 py-0.5 rounded-full bg-black/70 border border-white/10 text-[10px] font-bold text-white/90">
                👁 {formatViewerNumber(rightViewers)}
              </span>

              <div className="flex items-center gap-1.5">
                {/* Speaking audio wave indicator OR Host Mute/Unmute Opponent Speaker */}
                {isHost && opponentSide === 'right' ? (
                  <button
                    type="button"
                    onClick={handleToggleOpponentMute}
                    className={`pointer-events-auto flex items-center gap-1 px-2 py-0.5 rounded-full border text-[9px] font-black transition-all active:scale-95 ${
                      isOpponentMuted
                        ? 'bg-red-600/80 border-red-400/60 text-white'
                        : 'bg-black/70 border-emerald-400/50 text-emerald-300'
                    }`}
                    title={isOpponentMuted ? 'Unmute Opponent Speaker' : 'Mute Opponent Speaker'}
                    aria-label={isOpponentMuted ? 'Unmute Opponent Speaker' : 'Mute Opponent Speaker'}
                  >
                    {isOpponentMuted ? <SpeakerOff className="w-3 h-3" /> : <SpeakerOn className="w-3 h-3" />}
                    <span>{isOpponentMuted ? 'Muted' : 'Sound'}</span>
                  </button>
                ) : (
                  <div
                    className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-black/70 border border-emerald-400/40"
                    title="Microphone Active"
                  >
                    <span className="w-1 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="w-1 h-3 rounded-full bg-emerald-400 animate-pulse [animation-delay:150ms]" />
                    <span className="w-1 h-2 rounded-full bg-emerald-400 animate-pulse [animation-delay:300ms]" />
                  </div>
                )}

                <span className="px-2 py-0.5 rounded-full bg-red-600 text-[9px] font-black text-white flex items-center gap-1 shadow-md">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  {isRightVoiceOnly ? 'AUDIO' : 'LIVE'}
                </span>
              </div>
            </div>

            {/* Bottom Overlay: Host Info & PK Score */}
            <div className="absolute bottom-2 inset-x-2 z-10 pointer-events-none text-right">
              <div className="flex items-center justify-end gap-1.5 mb-1">
                <div className="min-w-0">
                  <p className="text-xs font-black text-white truncate leading-tight drop-shadow">
                    {rightHost.nickname}
                  </p>
                  <span className="px-1.5 py-0.2 rounded bg-pink-500/30 border border-pink-400/30 text-[8px] text-pink-200 font-extrabold uppercase">
                    RANK {rightHost.level || 85}
                  </span>
                </div>
                <div className="w-7 h-7 rounded-full overflow-hidden border-2 border-pink-400 shrink-0 shadow-md">
                  {rightHost.avatar ? (
                    <img
                      src={getMediaUrl(rightHost.avatar)}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-pink-800 flex items-center justify-center text-xs font-bold text-white">
                      {rightHost.nickname.charAt(0)}
                    </div>
                  )}
                </div>
              </div>

              {/* Score Display */}
              <div className="flex items-baseline justify-between bg-black/70 px-2 py-0.5 rounded-lg border border-pink-500/20">
                <span className="text-sm sm:text-base font-black text-pink-300 tabular-nums drop-shadow">
                  {rightScore.toLocaleString()}
                </span>
                <span className="text-[9px] uppercase tracking-wider text-pink-300 font-extrabold">
                  PK SCORE
                </span>
              </div>
            </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 3. PK SCORE LEVEL BAR (Dynamic Fill with Central Gap) */}
      {!isMiniOrPip && (
      <>
      <div className="relative z-10 px-3 py-1.5 shrink-0 bg-black/60 backdrop-blur-md border-y border-white/10 shadow-lg">
        {/* Dynamic Tug-of-War Level Gauge Progress Bar with Middle Gap */}
        <div className="relative h-4 rounded-full overflow-hidden bg-white/10 border border-white/15 p-0.5 shadow-inner">
          {/* Center Divider / Gap Marker */}
          <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-1 bg-white/20 z-10 rounded-full" />

          {/* Animated Left Side Bar (Purple/Indigo) - Fills from Left edge */}
          {leftScore > 0 && (
            <motion.div
              initial={false}
              animate={{ width: `${leftFillPct}%` }}
              transition={{ type: 'spring', stiffness: 120, damping: 20 }}
              className="absolute left-0 top-0 bottom-0 bg-gradient-to-r from-indigo-500 via-purple-500 to-fuchsia-500 rounded-full shadow-[0_0_15px_rgba(168,85,247,0.9)]"
            />
          )}

          {/* Animated Right Side Bar (Pink/Rose) - Fills from Right edge */}
          {rightScore > 0 && (
            <motion.div
              initial={false}
              animate={{ width: `${rightFillPct}%` }}
              transition={{ type: 'spring', stiffness: 120, damping: 20 }}
              className="absolute right-0 top-0 bottom-0 bg-gradient-to-l from-rose-500 via-pink-500 to-fuchsia-400 rounded-full shadow-[0_0_15px_rgba(244,63,94,0.9)]"
            />
          )}

          {/* Center Status / Score Indicators */}
          {leftScore === 0 && rightScore === 0 ? (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
              <span className="text-[9px] font-black text-white/40 uppercase tracking-widest px-2 py-0.2 rounded bg-black/40">
                0 : 0
              </span>
            </div>
          ) : (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
              <span className="text-[9px] font-black text-amber-300 uppercase tracking-wider px-2 py-0.2 rounded-full bg-black/60 border border-white/10 backdrop-blur-sm">
                {leadSide === 'tie'
                  ? 'TIED'
                  : `+${leadDiff.toLocaleString()}`}
              </span>
            </div>
          )}
        </div>

        {/* Bottom Rules / Status */}
        <div className="flex items-center justify-between mt-1 px-1 text-[11px] font-bold">
          <span className="flex items-center gap-1 text-purple-300">
            <Swords className="w-3.5 h-3.5" />
            <span className="text-white/70">Score:</span> {leftScore.toLocaleString()}
          </span>

          {/* Central Lead Status Pill */}
          <span
            className={`px-3 py-0.5 rounded-full text-[10px] font-black tracking-wider uppercase shadow-md border ${
              leadSide === 'left'
                ? 'bg-purple-600 text-white border-purple-400 shadow-purple-500/40'
                : leadSide === 'right'
                ? 'bg-pink-600 text-white border-pink-400 shadow-pink-500/40'
                : 'bg-white/10 text-white/70 border-white/20'
            }`}
          >
            {leadSide === 'left'
              ? `${leftHost.nickname} LEADS`
              : leadSide === 'right'
              ? `${rightHost.nickname} LEADS`
              : 'TIED'}
          </span>

          <span className="flex items-center gap-1 text-pink-300">
            <span className="text-white/70">Score:</span> {rightScore.toLocaleString()}
            <Flame className="w-3.5 h-3.5 text-amber-400" />
          </span>
        </div>
      </div>

      {/* 4. DEDICATED SEPARATE TWO-HOST RECEIVED GIFTS SECTION */}
      <div className="relative z-10 h-28 max-h-32 shrink-0 px-2.5 py-1 flex flex-col overflow-hidden">
        {/* Section Header */}
        <div className="flex items-center justify-between mb-1 px-1 shrink-0">
          <div className="flex items-center gap-1.5">
            <GiftIcon className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-[11px] font-black uppercase tracking-wider text-white">
              BATTLE GIFTS RECEIVED
            </span>
          </div>
          <span className="text-[10px] text-white/50 font-bold">
            Live Gift Comparison
          </span>
        </div>

        {/* Two Columns: Host A Gifts vs Host B Gifts */}
        <div className="grid grid-cols-2 gap-2 flex-1 min-h-0 overflow-hidden">
          {/* LEFT HOST RECEIVED GIFTS PANEL */}
          <div className="flex flex-col h-full rounded-2xl bg-purple-950/25 border border-purple-500/30 backdrop-blur-md p-1.5 overflow-hidden shadow-sm">
            {/* Host A Header */}
            <div className="flex items-center justify-between pb-1 mb-1 border-b border-purple-500/20 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <div className="w-4 h-4 rounded-full overflow-hidden border border-purple-400 shrink-0">
                  <img
                    src={getMediaUrl(leftHost.avatar || '')}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                </div>
                <span className="text-[10px] font-black text-purple-200 truncate">
                  {leftHost.nickname}
                </span>
              </div>
              <span className="px-1.5 py-0.2 rounded-full bg-purple-500/30 text-[9px] font-black text-purple-300 shrink-0">
                {leftGiftTotal > 0 ? `+${leftGiftTotal.toLocaleString()} 💎` : '0 💎'}
              </span>
            </div>

            {/* List of gifts received by Host A */}
            <div className="flex-1 overflow-y-auto space-y-1 pr-0.5 no-scrollbar">
              {leftGifts.length > 0 ? (
                leftGifts.map((g, idx) => (
                  <motion.div
                    key={g.id || idx}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="flex items-center justify-between p-1 rounded-lg bg-purple-900/30 border border-purple-500/20 hover:bg-purple-900/40 transition-colors"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {renderGiftIcon(g.icon)}
                      <div className="min-w-0">
                        <p className="text-[9px] font-black text-white truncate leading-none">
                          {g.name} <span className="text-purple-300">x{g.count || 1}</span>
                        </p>
                        <span className="text-[7px] text-white/50 truncate block">
                          from {g.senderName || 'Viewer'}
                        </span>
                      </div>
                    </div>
                    <span className="text-[9px] font-black text-purple-300 tabular-nums shrink-0">
                      +{(g.points || g.amount || 0).toLocaleString()}
                    </span>
                  </motion.div>
                ))
              ) : (
                <div className="h-full flex items-center justify-center text-center p-1">
                  <span className="text-[10px] text-white/30 font-medium">Waiting for gifts…</span>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT HOST RECEIVED GIFTS PANEL */}
          <div className="flex flex-col h-full rounded-2xl bg-pink-950/25 border border-pink-500/30 backdrop-blur-md p-1.5 overflow-hidden shadow-sm">
            {/* Host B Header */}
            <div className="flex items-center justify-between pb-1 mb-1 border-b border-pink-500/20 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <div className="w-4 h-4 rounded-full overflow-hidden border border-pink-400 shrink-0">
                  <img
                    src={getMediaUrl(rightHost.avatar || '')}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                </div>
                <span className="text-[10px] font-black text-pink-200 truncate">
                  {rightHost.nickname}
                </span>
              </div>
              <span className="px-1.5 py-0.2 rounded-full bg-pink-500/30 text-[9px] font-black text-pink-300 shrink-0">
                {rightGiftTotal > 0 ? `+${rightGiftTotal.toLocaleString()} 💎` : '0 💎'}
              </span>
            </div>

            {/* List of gifts received by Host B */}
            <div className="flex-1 overflow-y-auto space-y-1 pr-0.5 no-scrollbar">
              {rightGifts.length > 0 ? (
                rightGifts.map((g, idx) => (
                  <motion.div
                    key={g.id || idx}
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="flex items-center justify-between p-1 rounded-lg bg-pink-900/30 border border-pink-500/20 hover:bg-pink-900/40 transition-colors"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {renderGiftIcon(g.icon)}
                      <div className="min-w-0">
                        <p className="text-[9px] font-black text-white truncate leading-none">
                          {g.name} <span className="text-pink-300">x{g.count || 1}</span>
                        </p>
                        <span className="text-[7px] text-white/50 truncate block">
                          from {g.senderName || 'Viewer'}
                        </span>
                      </div>
                    </div>
                    <span className="text-[9px] font-black text-pink-300 tabular-nums shrink-0">
                      +{(g.points || g.amount || 0).toLocaleString()}
                    </span>
                  </motion.div>
                ))
              ) : (
                <div className="h-full flex items-center justify-center text-center p-1">
                  <span className="text-[10px] text-white/30 font-medium">Waiting for gifts…</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 5. SHARED CHAT PANEL: All / Room / Chat */}
      <div className="relative z-10 flex-1 min-h-[70px] flex items-end px-2.5 pb-1">
        <RoomChatPanel
          socket={socket}
          roomType="pk"
          roomId={currentStreamId || streamIdA || ''}
          messages={messages}
          onOpenGiftTab={() =>
            onSendGift(selectedSide === 'left' ? leftHost.userId : rightHost.userId, selectedSide)
          }
          onMinimizeBeforeNavigate={onMinimize}
        />
      </div>

      {/* 6. BOTTOM ACTION BAR: Supporting Selector + Send Gift + Chat Input + Live Tools Access + Likes */}
      <div className="relative z-20 px-3 py-2 bg-[#0d0818] border-t border-purple-500/20 shrink-0">
        {/* Supporting Host Selector */}
        <div className="flex items-center justify-between px-1 mb-1.5">
          <span className="text-[11px] font-bold text-white/60">Supporting:</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedSide('left')}
              className={`px-3 py-0.5 rounded-full text-xs font-black transition-all ${
                selectedSide === 'left'
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-600/50 border border-purple-400'
                  : 'bg-white/10 text-white/60 hover:bg-white/15'
              }`}
            >
              {leftHost.nickname}
            </button>
            <span className="text-white/30 text-xs">/</span>
            <button
              type="button"
              onClick={() => setSelectedSide('right')}
              className={`px-3 py-0.5 rounded-full text-xs font-black transition-all ${
                selectedSide === 'right'
                  ? 'bg-pink-600 text-white shadow-md shadow-pink-600/50 border border-pink-400'
                  : 'bg-white/10 text-white/60 hover:bg-white/15'
              }`}
            >
              {rightHost.nickname}
            </button>
          </div>
        </div>

        {/* Input & Action Strip */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Send Gift Button */}
          <button
            type="button"
            onClick={() => {
              const target = selectedSide === 'left' ? leftHost.userId : rightHost.userId;
              onSendGift(target, selectedSide);
            }}
            className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 active:scale-95 transition-all flex items-center justify-center text-white shadow-lg shadow-pink-500/30 shrink-0"
            title={`Send Gift to ${selectedSide === 'left' ? leftHost.nickname : rightHost.nickname}`}
          >
            <GiftIcon className="w-5 h-5 animate-bounce" />
          </button>

          {/* Chat Form */}
          <form onSubmit={handleSendChat} className="flex-1 flex items-center gap-1.5 min-w-0">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={`Send message to ${
                selectedSide === 'left' ? leftHost.nickname : rightHost.nickname
              }’s team…`}
              className="w-full h-10 px-3.5 rounded-2xl bg-white/5 border border-white/10 focus:border-purple-500 focus:outline-none text-xs text-white placeholder-white/40"
            />
            <button
              type="submit"
              disabled={!textInput.trim()}
              className="w-10 h-10 rounded-2xl bg-purple-600/40 hover:bg-purple-600 text-purple-200 hover:text-white disabled:opacity-30 transition-all flex items-center justify-center shrink-0"
            >
              <SendIcon className="w-4 h-4" />
            </button>
          </form>

          {/* Quick Host Beauty & AR Stickers Button */}
          {isHost && onOpenBeauty && (
            <button
              type="button"
              onClick={onOpenBeauty}
              className={`relative w-10 h-10 rounded-2xl active:scale-95 transition-all flex items-center justify-center text-white border shrink-0 ${
                hasActiveBeauty
                  ? 'bg-gradient-to-tr from-pink-500 to-purple-600 border-pink-300/60 shadow-md shadow-pink-500/40'
                  : 'bg-white/10 hover:bg-white/15 border-white/15'
              }`}
              title="Face Beauty & AR Stickers"
            >
              <Wand2 className="w-4 h-4" />
              {hasActiveBeauty && (
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border border-[#080511]" />
              )}
            </button>
          )}

          {/* Host Live Tools Access Button (Opens full tools sheet: Mic, Flip cam, Beauty, Audio, etc.) */}
          {isHost && (
            <button
              type="button"
              onClick={onOpenTools}
              className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-700 to-indigo-600 hover:from-purple-600 hover:to-indigo-500 active:scale-95 transition-all flex items-center justify-center text-white border border-purple-400/40 shadow-md shadow-purple-600/30 shrink-0"
              title="Host Live Tools (Mic, Camera, Beauty, Settings)"
            >
              <Sliders className="w-4 h-4" />
            </button>
          )}

          {/* Audience Request Mic / Co-host Button (like normal live) */}
          {!isHost && onRequestMic && (
            <button
              type="button"
              onClick={() => {
                if (isSpeaker) {
                  onToggleMic?.();
                } else if (!micRequestPending) {
                  onRequestMic();
                }
              }}
              className={`w-10 h-10 rounded-2xl active:scale-95 transition-all flex flex-col items-center justify-center shrink-0 border ${
                isSpeaker
                  ? micOn
                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300 shadow-md shadow-emerald-500/30'
                    : 'bg-red-500/25 border-red-400 text-red-300'
                  : micRequestPending
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                  : 'bg-gradient-to-tr from-pink-600/40 to-purple-600/40 border-pink-400/40 text-pink-200 hover:text-white'
              }`}
              title={
                isSpeaker
                  ? micOn ? 'Speaking on Mic (Tap to mute)' : 'Muted (Tap to unmute)'
                  : micRequestPending ? 'Mic Request Pending' : 'Request to Speak on Mic'
              }
            >
              {isSpeaker ? (
                micOn ? <Mic className="w-4 h-4 animate-pulse" /> : <MicOff className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
              <span className="text-[7px] font-black uppercase tracking-tighter leading-none mt-0.5">
                {isSpeaker ? (micOn ? 'ON' : 'OFF') : micRequestPending ? 'WAIT' : 'MIC'}
              </span>
            </button>
          )}

          {/* Like / Heart Button (Tapping sends +100 PK score to selected host once per battle) */}
          <button
            type="button"
            onClick={handleHeartClick}
            className={`w-10 h-10 rounded-2xl active:scale-90 transition-all flex flex-col items-center justify-center shrink-0 border ${
              hasGivenPkLove
                ? 'bg-rose-500/25 border-rose-400 text-rose-300 shadow-md shadow-rose-500/30'
                : 'bg-white/5 hover:bg-white/10 text-rose-400 border-white/5'
            }`}
            title={hasGivenPkLove ? 'Love Points Sent (+100 PK)' : 'Tap to send +100 PK Love Points!'}
          >
            <Heart className={`w-4 h-4 fill-current ${hasGivenPkLove ? 'animate-bounce' : ''}`} />
            <span className="text-[8px] font-bold text-white/70 leading-none">
              {hasGivenPkLove ? '+100' : (likeCount > 999 ? `${(likeCount / 1000).toFixed(1)}k` : likeCount)}
            </span>
          </button>

          {/* Share */}
          {onShare && (
            <button
              type="button"
              onClick={onShare}
              className="w-10 h-10 rounded-2xl bg-white/5 hover:bg-white/10 active:scale-90 transition-all flex items-center justify-center text-white/70 shrink-0 border border-white/5"
              title="Share PK Stream"
            >
              <ShareIcon className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
      </>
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
