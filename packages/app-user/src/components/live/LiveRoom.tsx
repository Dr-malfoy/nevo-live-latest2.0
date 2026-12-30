import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useMotionValue } from 'framer-motion';
import { PiCameraSlashFill as CameraOff, PiCheckBold as Check, PiArrowsOutBold, PiXBold as X, PiSwordBold as Swords } from 'react-icons/pi';
import { TopToolbar } from './TopToolbar';
import { CommentOverlay } from './CommentOverlay';
import { BottomToolbar } from './BottomToolbar';
import { GiftOverlay } from './GiftOverlay';
import { ReactionOverlay, useReactions } from './ReactionOverlay';
import { FloatingHearts, useFloatingHearts } from './FloatingHearts';
import { NotificationOverlay } from './NotificationOverlay';
import { AudienceList, type Viewer } from './AudienceList';
import { LiveSkeleton } from './LiveSkeleton';
import { HostCameraPreview } from './HostCameraPreview';
import { FilterPicker } from './FilterPicker';
import { LiveToolsSheet } from './LiveToolsSheet';
import { PKToolsSheet } from './pk/PKToolsSheet';
import { TopGifterSeats } from './TopGifterSeats';
import { MicRequestBanner } from './MicRequestBanner';
import { LiveDataModal } from './LiveDataModal';
import { LiveRoomMessengerModal } from './LiveRoomMessengerModal';
import { BeautyModal } from './BeautyModal';
import { PKModal } from './PKModal';
import { PKRankModal } from './PKRankModal';
import { PKBattleView } from './PKBattleView';
import { RoomInviteSheet } from '../room-overlay/RoomInviteSheet';
import { CoSpeakerInviteModal } from './CoSpeakerInviteModal';
import { GiftGalleryModal } from './GiftGalleryModal';
import { AudienceRewardModal } from './AudienceRewardModal';
import { ShareModal } from './ShareModal';
import { useUIStore, useLivePlayerStore, useSocketStore, useBeautyStore } from '../../stores';
import { useNavigate, useLocation } from 'react-router-dom';
import { SharedRoomOverlay } from '../room-overlay/SharedRoomOverlay';
import { MakeAWishModal } from '../room-overlay/MakeAWishModal';
import { useRoomSwipeScroll } from '../../hooks/useRoomSwipeScroll';
import type { LiveRoomProps } from './types';

/** Isolated memoized video container so 1s timers, chat, gifts, and PK scores never re-reconcile #agora-video-area */
const LocalVideoArea = React.memo(({ filter, hidden }: { filter?: string; hidden?: boolean }) => (
  <div
    id="agora-video-area"
    className="absolute inset-0 w-full h-full z-0 overflow-hidden flex items-center justify-center bg-[#090a16]"
    style={{
      ...(filter ? { filter } : {}),
      ...(hidden ? { visibility: 'hidden', pointerEvents: 'none' } : {}),
    }}
  />
));

export const LiveRoom = ({
  stream,
  streamTitle,
  host,
  balance,
  user,
  isHost,
  joined,
  videoEnabled,
  cameraOn,
  micOn,
  error,
  isReconnecting,
  reconnectCountdown,
  ended = false,
  isClosing = false,
  isMinimized = false,
  onMaximize,
  onMinimize,
  elapsed,
  isFollowing,
  followBusy,
  messages,
  notifications,
  onDismissNotification,
  giftBurst,
  onLeave,
  onEnd,
  onToggleCamera,
  onToggleMic,
  onSwitchCamera,
  onFollowToggle,
  onChatSend,
  onOpenGift,
  onOpenGiftWithPreselect,
  onReport,
  onHostClick,
  likeCount,
  onLike,
  topGifters = [],
  speakers = [],
  isSpeaker = false,
  micRequestPending = false,
  onRequestMic,
  onMuteSpeaker,
  onKickSpeaker,
  onInviteSpeaker,
  pendingMicInvite = null,
  onAcceptMicInvite,
  onDeclineMicInvite,
  levelEntry = null,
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
  onOpenGiftToUser,
  filterCss,
  activeFilterId,
  onSelectFilter,
  onApplyBeautyEffect,
  showFilters,
  onToggleFilters,
  pkBattle,
  pendingPkInvite,
  onAcceptPkInvite,
  onDeclinePkInvite,
  onEndPkBattle,
  onQuitPkBattle,
  onSendPkGift,
  onRewardAudienceUser,
  socket,
  currentStreamId,
  localMediaStream,
  facingMode = 'user',
  onSetMirror,
}: LiveRoomProps) => {
  const [showAudience, setShowAudience] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [coSpeakerInviteOpen, setCoSpeakerInviteOpen] = useState(false);
  const [shared, setShared] = useState(false);
  const { hearts, burst } = useFloatingHearts();
  const { items: reactions, trigger: triggerReaction } = useReactions();

  const isInPip = useLivePlayerStore((s) => s.isInPip);

  // Mini player drag coordinates — strictly reset to (0, 0) upon returning to full screen or entering PiP
  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);
  const didDragRef = useRef(false);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 400,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      setViewportSize({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!isMinimized || isInPip) {
      dragX.set(0);
      dragY.set(0);
      window.scrollTo(0, 0);
      document.body.scrollTop = 0;
      document.documentElement.scrollTop = 0;
    }
  }, [isMinimized, isInPip, dragX, dragY]);

  // Tools & Modals State
  const [showLiveData, setShowLiveData] = useState(false);
  const [showMessenger, setShowMessenger] = useState(false);
  const [showBeauty, setShowBeauty] = useState(false);
  const [showPKModal, setShowPKModal] = useState(false);
  const [showPKRank, setShowPKRank] = useState(false);
  const [showRewards, setShowRewards] = useState(false);
  const [showGiftGallery, setShowGiftGallery] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showWishModal, setShowWishModal] = useState(false);
  const storeSocket = useSocketStore((s) => s.socket);
  const activeSocket = socket || storeSocket;
  const anySheetOpen = toolsOpen || showAudience || showBeauty || showLiveData || showMessenger || showPKModal || showPKRank || showGiftGallery || showRewards || showShareModal || showWishModal;
  const { swipeHandlers } = useRoomSwipeScroll({
    roomType: 'live',
    currentId: stream?._id || '',
    disabled: isHost || isMinimized || isInPip || Boolean(pkBattle) || anySheetOpen,
  });
  const mappedTopGifters = useMemo(
    () =>
      (topGifters || []).map((g: any) => ({
        userId: g.userId,
        nickname: g.nickname,
        avatar: g.avatar,
        totalDiamonds: g.totalDiamonds ?? g.totalCoins ?? g.amount ?? 0,
      })),
    [topGifters]
  );

  // Automatically close matchmaking modal when PK Battle begins
  useEffect(() => {
    if (pkBattle) {
      setShowPKModal(false);
      setToolsOpen(false);
    }
  }, [pkBattle]);

  // Beauty, Mirror, Noise Reduction State
  const showToast = useUIStore((s) => s.showToast);
  const navigate = useNavigate();
  const location = useLocation();
  const isGameRoute = /^\/(?:games?(?:\/|$)|aviator(?:\/|$)|teenpatti(?:\/|$)|roulette(?:\/|$)|lucky-spin(?:\/|$))/i.test(
    location.pathname
  );
  const {
    smoothness,
    whitening,
    activeSticker,
    engineMode,
    setSmoothness,
    setWhitening,
    setActiveSticker,
    resetBeauty,
  } = useBeautyStore();
  const [mirrorOn, setMirrorOn] = useState(true);
  const [noiseReductionOn, setNoiseReductionOn] = useState(true);
  const [cameraFitMode, setCameraFitMode] = useState<'cover' | 'contain'>('cover');

  const handleToggleCameraFit = useCallback(() => {
    setCameraFitMode((m) => {
      const next = m === 'cover' ? 'contain' : 'cover';
      showToast(next === 'cover' ? 'Camera Size: Full Screen' : 'Camera Size: Letterbox', 'info');
      return next;
    });
  }, [showToast]);

  const isSideA = pkBattle
    ? (
        (pkBattle.hostA?.userId && user?._id && String(pkBattle.hostA.userId) === String(user._id)) ||
        (currentStreamId && pkBattle.streamIdA && String(currentStreamId) === String(pkBattle.streamIdA)) ||
        (pkBattle.streamIdA && stream?._id && String(pkBattle.streamIdA) === String(stream._id))
      )
    : true;

  // Directly sets transform: scaleX(-1) on video elements to ensure instant, reliable mirroring on Android WebView & browsers
  const applyVideoMirror = useCallback((mirror: boolean) => {
    const videoArea = document.getElementById('agora-video-area');
    if (videoArea) {
      if (mirror) {
        videoArea.classList.add('mirror-active');
      } else {
        videoArea.classList.remove('mirror-active');
      }
      const elements = videoArea.querySelectorAll('video');
      elements.forEach((el: any) => {
        const val = mirror ? 'scaleX(-1)' : 'none';
        if (el.style.transform !== val) {
          el.style.setProperty('transform', val, 'important');
          el.style.setProperty('-webkit-transform', val, 'important');
        }
      });
    }

    // Mirror local container in PK Battle if active
    ['pk-video-left', 'pk-video-right'].forEach((id) => {
      const isLocalSide = (id === 'pk-video-left' && isSideA) || (id === 'pk-video-right' && !isSideA);
      const el = document.getElementById(id);
      if (el) {
        const elements = el.querySelectorAll('video');
        elements.forEach((v: any) => {
          const val = isLocalSide && mirror ? 'scaleX(-1)' : 'none';
          if (v.style.transform !== val) {
            v.style.setProperty('transform', val, 'important');
            v.style.setProperty('-webkit-transform', val, 'important');
          }
        });
      }
    });
  }, [isSideA]);

  const handleToggleMirror = useCallback(() => {
    setMirrorOn((m) => {
      const next = !m;
      onSetMirror?.(next);
      const shouldMirror = isHost && next;
      applyVideoMirror(shouldMirror);
      showToast(next ? 'Camera mirror enabled' : 'Camera mirror disabled', 'info');
      return next;
    });
  }, [showToast, onSetMirror, isHost, applyVideoMirror]);

  const isSwitchingCameraRef = useRef(false);
  const handleSwitchCamera = useCallback(async () => {
    if (isSwitchingCameraRef.current) return;
    isSwitchingCameraRef.current = true;
    try {
      await onSwitchCamera?.();
    } finally {
      setTimeout(() => {
        isSwitchingCameraRef.current = false;
      }, 400);
    }
  }, [onSwitchCamera]);

  useEffect(() => {
    const shouldMirror = isHost && mirrorOn;
    onSetMirror?.(mirrorOn);
    applyVideoMirror(shouldMirror);
  }, [mirrorOn, isHost, isSideA, onSetMirror, applyVideoMirror]);

  useEffect(() => {
    console.log('[CAM-DEBUG] LiveRoom mounted:', { ts: Date.now(), isHost, streamId: stream?._id });
    return () => {
      console.log('[CAM-DEBUG] LiveRoom unmounted:', { ts: Date.now(), isHost, streamId: stream?._id });
    };
  }, []);

  // Observer to ensure newly attached video elements (e.g. after camera switch) inherit mirror state immediately
  useEffect(() => {
    const videoArea = document.getElementById('agora-video-area');
    if (!videoArea) return;
    const observer = new MutationObserver(() => {
      const shouldMirror = isHost && mirrorOn;
      applyVideoMirror(shouldMirror);
    });
    observer.observe(videoArea, { childList: true });
    return () => observer.disconnect();
  }, [isHost, mirrorOn, applyVideoMirror]);

  // Sync persistent face-only beauty & AR stickers to Agora pipeline (persists across Live <-> PK)
  useEffect(() => {
    if (isHost && joined && cameraOn) {
      onApplyBeautyEffect?.(smoothness, whitening, activeSticker);
    }
  }, [isHost, joined, cameraOn, smoothness, whitening, activeSticker, onApplyBeautyEffect]);

  // Beauty effect handlers: delegates face-only skin-smoothing, whitening & AR stickers to DeepAR/Skin-AI pipeline
  const handleSmoothnessChange = useCallback(
    (val: number) => {
      const normalized = val > 1 ? val / 100 : val;
      setSmoothness(normalized);
      onApplyBeautyEffect?.(normalized, whitening, activeSticker);
    },
    [whitening, activeSticker, setSmoothness, onApplyBeautyEffect]
  );

  const handleWhiteningChange = useCallback(
    (val: number) => {
      const normalized = val > 1 ? val / 100 : val;
      setWhitening(normalized);
      onApplyBeautyEffect?.(smoothness, normalized, activeSticker);
    },
    [smoothness, activeSticker, setWhitening, onApplyBeautyEffect]
  );

  const handleResetBeauty = useCallback(() => {
    resetBeauty();
    onApplyBeautyEffect?.(0, 0, 'none');
  }, [resetBeauty, onApplyBeautyEffect]);

  // Remote color preset state synchronized via socket (beauty is stream-side face-only via Agora)
  const [remoteFilterCss, setRemoteFilterCss] = useState('');

  // Host broadcasts their color preset filter to the room in real-time
  useEffect(() => {
    if (isHost && socket && stream?._id) {
      socket.emit('stream:filter:update', {
        streamId: stream._id,
        filterCss: filterCss || '',
      });
    }
  }, [isHost, socket, stream?._id, filterCss]);

  // Viewers listen to the host's color preset filter
  useEffect(() => {
    if (!isHost && socket) {
      const handleRemoteFilter = (data: {
        streamId?: string;
        filterCss?: string;
      }) => {
        if (!data) return;
        if (typeof data.filterCss === 'string') setRemoteFilterCss(data.filterCss);
      };

      socket.on('stream:filter:update', handleRemoteFilter);
      return () => {
        socket.off('stream:filter:update', handleRemoteFilter);
      };
    }
  }, [isHost, socket]);

  const activePresetCss = isHost ? filterCss : remoteFilterCss;

  // Color presets only — face beauty & AR stickers are rendered directly into the Agora video stream (zero background change)
  const combinedFilterCss = useMemo(() => {
    return activePresetCss || undefined;
  }, [activePresetCss]);

  // Apply color preset filter directly to local video area and host's own PK side (never opponent's side)
  useEffect(() => {
    const filterValue = combinedFilterCss || 'none';
    const myPkContainerId = isSideA ? 'pk-video-left' : 'pk-video-right';
    const applyToElements = () => {
      const videoArea = document.getElementById('agora-video-area');
      if (videoArea) {
        videoArea.style.setProperty('--live-filter', filterValue);
        videoArea.style.filter = filterValue;
        const elements = videoArea.querySelectorAll('video, .agora_video_player');
        elements.forEach((el: any) => {
          el.style.setProperty('filter', filterValue, 'important');
          el.style.setProperty('-webkit-filter', filterValue, 'important');
        });
      }

      const myPkEl = document.getElementById(myPkContainerId);
      if (myPkEl) {
        myPkEl.style.setProperty('--live-filter', filterValue);
        const vids = myPkEl.querySelectorAll('video, .agora_video_player');
        vids.forEach((v: any) => {
          v.style.setProperty('filter', filterValue, 'important');
          v.style.setProperty('-webkit-filter', filterValue, 'important');
        });
      }
    };

    applyToElements();
    const t1 = setTimeout(applyToElements, 100);
    const t2 = setTimeout(applyToElements, 300);
    const t3 = setTimeout(applyToElements, 700);

    const videoArea = document.getElementById('agora-video-area');
    let observer: MutationObserver | null = null;
    if (videoArea && typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(() => applyToElements());
      observer.observe(videoArea, { childList: true, subtree: true });
    }

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      observer?.disconnect();
    };
  }, [combinedFilterCss, isSideA]);

  const isPkActive = Boolean(pkBattle);
  // Audience coming from PK into any game page: hide the floating mini window completely while keeping background PK audio running
  const isAudioOnlyMiniOnGames = Boolean(!isHost && isPkActive && isMinimized && !isInPip && isGameRoute);

  // Prevent #agora-video-area from decoding/compositing a competing copy of the host camera while PKBattleView is active (full or minimized)
  useEffect(() => {
    if (!isHost || !isPkActive) return;
    const videoArea = document.getElementById('agora-video-area');
    if (!videoArea) return;
    const pauseBgVideos = () => {
      videoArea.querySelectorAll('video').forEach((v) => {
        try {
          if (!v.paused) v.pause();
        } catch {}
      });
    };
    pauseBgVideos();
    return () => {
      videoArea.querySelectorAll('video').forEach((v) => {
        try {
          v.play().catch(() => {});
        } catch {}
      });
    };
  }, [isHost, isPkActive]);

  // Derive viewer list from chat participants (plus host + self).
  const viewers = useMemo<Viewer[]>(() => {
    const map = new Map<string, Viewer>();
    if (host) {
      map.set(host._id, {
        userId: host._id,
        nickname: host.nickname,
        avatar: host.avatar,
        level: host.level || 1,
        wealthLevel: (host as any)?.wealthLevel || host.level || 1,
        liveLevel: (host as any)?.liveLevel || host.level || 1,
        isVip: (host as any)?.isVip,
      });
    }
    if (user) {
      map.set(user._id, {
        userId: user._id,
        nickname: user.nickname,
        avatar: user.avatar,
        level: (user as any)?.level || 1,
        wealthLevel: (user as any)?.wealthLevel || (user as any)?.level || 1,
        liveLevel: (user as any)?.liveLevel || (user as any)?.level || 1,
        isVip: (user as any)?.isVip,
      });
    }
    for (const m of messages) {
      if (m.userId) {
        const existing = map.get(m.userId);
        map.set(m.userId, {
          userId: m.userId,
          nickname: m.nickname,
          avatar: m.avatar,
          level: (m as any)?.level || existing?.level || 1,
          wealthLevel: (m as any)?.wealthLevel || existing?.wealthLevel || (m as any)?.level || 1,
          liveLevel: (m as any)?.liveLevel || existing?.liveLevel || (m as any)?.level || 1,
          isVip: (m as any)?.isVip || existing?.isVip,
        });
      }
    }
    return [...map.values()];
  }, [host, user, messages]);

  const handleLike = () => {
    onLike();
    burst(5);
    triggerReaction('❤️');
  };

  const handleReact = (emoji: string) => {
    triggerReaction(emoji);
    if (emoji === '🔥') burst(3);
  };

  const handleShare = async () => {
    setShowShareModal(true);
  };

  // Live session statistics
  const liveStats = useMemo(() => {
    const giftMsgs = messages.filter((m) => m.isGift);
    const msgGifts = giftMsgs.reduce((acc, m) => acc + (m.count || 1), 0);
    const grossValuation = giftMsgs.reduce(
      (acc, m) =>
        acc +
        ((Number((m.gift as any)?.priceDiamonds) ||
          Number((m.gift as any)?.diamondPrice) ||
          Number((m.gift as any)?.priceCoins) ||
          0) *
          (m.count || 1)),
      0
    );
    const totalGifts = Math.max(Number((stream as any)?.giftCount || 0), msgGifts);
    const valuation = Math.max(
      Number((stream as any)?.earningsCoins || 0),
      Math.round(grossValuation * 0.7)
    );
    const uniqueUsers = new Set(messages.map((m) => m.userId).filter(Boolean));
    const totalJoined = Math.max(
      Number((stream as any)?.totalViewers || 0),
      uniqueUsers.size,
      viewers.length,
      stream?.viewerCount || 0,
      1
    );
    const totalLeft = Number((stream as any)?.usersLeft || 0);

    return {
      totalJoined,
      totalLeft,
      totalGifts,
      valuation,
      peakViewers: Math.max(stream?.viewerCount || 0, viewers.length, 1),
    };
  }, [
    messages,
    viewers.length,
    stream?.viewerCount,
    (stream as any)?.giftCount,
    (stream as any)?.earningsCoins,
    (stream as any)?.usersLeft,
    (stream as any)?.totalViewers,
  ]);

  // Top 3 gifts received in this live session (for Gift Gallery)
  const sessionTopGifts = useMemo(() => {
    const giftMap = new Map<string, {
      id: string;
      name: string;
      icon: string;
      count: number;
      totalDiamonds: number;
      topSender?: { userId: string; nickname: string; avatar?: string };
    }>();

    for (const m of messages) {
      if (!m.isGift || !m.gift) continue;
      const gId = m.gift._id || m.gift.name || 'unknown';
      const count = m.count || 1;
      const diamonds = Math.round((m.gift.diamondPrice || 10) * count * 0.7);
      const existing = giftMap.get(gId);
      if (existing) {
        existing.count += count;
        existing.totalDiamonds += diamonds;
        if (m.userId && m.nickname) {
          existing.topSender = {
            userId: m.userId,
            nickname: m.nickname,
            avatar: m.avatar,
          };
        }
      } else {
        giftMap.set(gId, {
          id: gId,
          name: m.gift.name || 'Gift',
          icon: m.gift.icon || m.gift.animation || '🎁',
          count,
          totalDiamonds: diamonds,
          topSender: m.userId
            ? {
                userId: m.userId,
                nickname: m.nickname,
                avatar: m.avatar,
              }
            : undefined,
        });
      }
    }

    return [...giftMap.values()]
      .sort((a, b) => b.totalDiamonds - a.totalDiamonds)
      .slice(0, 3);
  }, [messages]);

  return (
    <motion.div
      drag={isMinimized && !isInPip && !isAudioOnlyMiniOnGames}
      dragMomentum={false}
      dragElastic={0.05}
      dragConstraints={{
        left: -Math.max(100, viewportSize.width - (isPkActive ? 264 : 144) - 22),
        right: 6,
        top: -Math.max(120, viewportSize.height - (isPkActive ? 164 : 224) - 96),
        bottom: 64,
      }}
      onDragStart={() => {
        didDragRef.current = true;
      }}
      onDragEnd={() => {
        setTimeout(() => {
          didDragRef.current = false;
        }, 160);
      }}
      style={isInPip || isAudioOnlyMiniOnGames ? { x: 0, y: 0 } : (isMinimized ? { x: dragX, y: dragY } : { x: 0, y: 0 })}
      animate={isInPip || !isMinimized ? { x: 0, y: 0 } : undefined}
      transition={{ duration: 0 }}
      onClick={
        isMinimized && !isInPip && !isAudioOnlyMiniOnGames
          ? () => {
              if (!didDragRef.current) onMaximize?.();
            }
          : undefined
      }
      aria-hidden={isAudioOnlyMiniOnGames || undefined}
      {...swipeHandlers}
      className={
        isInPip
          ? "fixed inset-0 w-full h-full overflow-hidden bg-black z-50 select-none"
          : (isAudioOnlyMiniOnGames
              ? "fixed bottom-0 right-0 w-px h-px opacity-0 pointer-events-none overflow-hidden -z-10 select-none"
              : (isMinimized
                  ? (isPkActive
                      ? "fixed bottom-20 right-3.5 w-[264px] h-[164px] z-50 rounded-2xl overflow-hidden shadow-[0_12px_36px_rgba(0,0,0,0.85)] border-2 border-purple-400/50 bg-[#0B0B0F] cursor-pointer select-none touch-none"
                      : "fixed bottom-20 right-3.5 w-36 h-56 z-50 rounded-2xl overflow-hidden shadow-[0_12px_36px_rgba(0,0,0,0.85)] border-2 border-white/25 bg-[#0B0B0F] cursor-pointer select-none touch-none")
                  : "fixed inset-0 w-full h-full overflow-hidden bg-brand-bg z-40"))
      }
      role="region"
      aria-label="Live stream"
    >
      {/* Background ambient cover/avatar poster behind video */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        {stream?.cover || host?.avatar ? (
          <img
            src={stream?.cover || host?.avatar}
            alt=""
            className={`w-full h-full object-cover ${
              isMinimized ? 'blur-sm opacity-50' : 'scale-110 blur-2xl opacity-40'
            }`}
          />
        ) : (
          <div className="w-full h-full bg-[#181824]" />
        )}
      </div>

      {/* Agora / WebRTC video renders here — SINGLE MEMOIZED DOM NODE, NEVER UNMOUNTS */}
      <LocalVideoArea
        filter={combinedFilterCss || filterCss || undefined}
        hidden={isPkActive}
      />

      {/* Ambient gradient wash over the video (full screen only) */}
      {!isMinimized && (
        <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/50 pointer-events-none z-[1]" />
      )}

      {/* Voice room placeholder — audio-only rooms */}
      {joined && !videoEnabled && (
        <div className="absolute inset-0 z-[1] flex items-center justify-center pointer-events-none">
          {isMinimized ? (
            <div className="flex flex-col items-center gap-1.5">
              <div className="w-12 h-12 rounded-full border-2 border-white/30 overflow-hidden shadow-lg">
                <img src={host?.avatar} alt="" className="w-full h-full object-cover" />
              </div>
              <div className="flex items-center gap-1">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="w-1 h-3 rounded-full bg-brand-primary animate-pulse"
                    style={{ animationDelay: `${i * 150}ms` }}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4">
              <div className="relative flex items-end gap-1 h-12">
                {[0, 1, 2, 3].map((i) => (
                  <motion.span
                    key={i}
                    animate={{ height: ['40%', '100%', '40%'] }}
                    transition={{ duration: 1, repeat: Infinity, delay: i * 0.15, ease: 'easeInOut' }}
                    className="w-1.5 rounded-full bg-gradient-to-t from-brand-primary to-brand-secondary"
                  />
                ))}
              </div>
              <p className="text-white/70 text-sm font-medium">Voice room — mic is live</p>
            </div>
          )}
        </div>
      )}

      {/* Floating Mini Window Controls Overlay (shown ONLY when minimized in-app, NOT in Android PiP, and NOT during PK) */}
      {isMinimized && !isInPip && !pkBattle && (
        <div className="absolute inset-0 z-20 bg-gradient-to-b from-black/65 via-transparent to-black/85 flex flex-col justify-between p-2 pointer-events-none">
          {/* Top row */}
          <div className="flex items-center justify-between pointer-events-auto">
            <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-red-600 shadow-[0_0_8px_rgba(220,38,38,0.6)]">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
              <span className="text-[9px] font-black text-white tracking-widest uppercase">LIVE</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onMaximize?.();
                }}
                aria-label="Maximize stream"
                className="w-6 h-6 rounded-full bg-black/60 hover:bg-white/20 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
              >
                <PiArrowsOutBold className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (isHost) onEnd();
                  else onLeave();
                }}
                aria-label="Close stream"
                className="w-6 h-6 rounded-full bg-black/60 hover:bg-red-500/80 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Bottom row */}
          <div className="pointer-events-none">
            <p className="text-[11px] font-bold text-white drop-shadow truncate">
              {host?.nickname || stream?.title || 'Live'}
            </p>
          </div>
        </div>
      )}

      {/* Minimal LIVE badge when in Android system PiP */}
      {isInPip && (
        <div className="absolute top-2 left-2 z-20 flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600 shadow-md pointer-events-none">
          <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
          <span className="text-[9px] font-black text-white tracking-widest uppercase">LIVE</span>
        </div>
      )}

      {/* Full-screen UI elements (shown ONLY when NOT minimized and NOT in Android PiP) */}
      {!isMinimized && !isInPip && (
        <>
          {/* Camera-Off Circular Profile Picture Fallback for Host (video rooms only) */}
          <AnimatePresence>
            {joined && isHost && videoEnabled && !cameraOn && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-10 flex items-center justify-center bg-gradient-to-br from-[#19102e] via-[#100b1e] to-[#080511] overflow-hidden"
              >
                {(host?.avatar || user?.avatar) && (
                  <img
                    src={host?.avatar || user?.avatar}
                    alt=""
                    className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-30 scale-125 pointer-events-none"
                  />
                )}
                <div className="relative z-10 flex flex-col items-center gap-3 px-4 text-center">
                  <motion.div
                    initial={{ scale: 0.85 }}
                    animate={{ scale: 1 }}
                    className="w-28 h-28 rounded-full overflow-hidden border-2 border-purple-400/70 bg-purple-950 shadow-[0_0_35px_rgba(168,85,247,0.35)] flex items-center justify-center"
                  >
                    {host?.avatar || user?.avatar ? (
                      <img
                        src={host?.avatar || user?.avatar}
                        alt={host?.nickname || user?.nickname || 'Host'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-3xl font-black text-purple-200">
                        {(host?.nickname || user?.nickname || 'H').charAt(0).toUpperCase()}
                      </span>
                    )}
                  </motion.div>
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-sm font-extrabold text-white drop-shadow">
                      {host?.nickname || user?.nickname || 'Host'}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${micOn ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300' : 'bg-rose-500/20 border-rose-400/40 text-rose-300'}`}>
                      {micOn ? 'Mic On · Camera Off' : 'Mic Off · Camera Off'}
                    </span>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

      {/* Connecting state (only when not ended) */}
      {!joined && stream?.status !== 'ended' && !ended && !isClosing && <LiveSkeleton />}

      {/* Reconnecting Overlay / Banner with Countdown */}
      <AnimatePresence>
        {isReconnecting && !ended && !isClosing && stream?.status !== 'ended' && (
          <div className="absolute top-20 inset-x-0 z-50 flex justify-center px-4 pointer-events-none select-none">
            <motion.div
              initial={{ opacity: 0, y: -15, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -15, scale: 0.95 }}
              className="flex items-center gap-3 px-4 sm:px-5 py-2.5 rounded-2xl bg-[#1c142c]/90 border border-amber-500/40 backdrop-blur-xl shadow-[0_8px_30px_rgba(0,0,0,0.6)] text-amber-200"
            >
              <div className="w-4 h-4 border-2 border-amber-400 border-t-transparent rounded-full animate-spin flex-shrink-0" />
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  <span className="text-xs sm:text-sm font-bold text-amber-100">
                    Reconnecting Live…
                  </span>
                  {typeof reconnectCountdown === 'number' && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-400/30 text-amber-300 text-[11px] font-black tracking-wide">
                      {reconnectCountdown}s
                    </span>
                  )}
                </div>
                <span className="text-[10px] sm:text-[11px] text-amber-200/70">
                  {isHost ? 'Network lost — keeping your room alive…' : 'Reconnecting to host…'}
                </span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* RTC connection error pill (general error when not actively reconnecting with countdown) */}
      {error && !isReconnecting && !ended && !isClosing && stream?.status !== 'ended' && (
        <div className="absolute top-20 inset-x-0 z-40 flex justify-center px-6 pointer-events-none">
          <p className="text-sm text-red-300 bg-red-500/15 border border-red-500/30 rounded-full px-4 py-1.5 backdrop-blur-md">{error}</p>
        </div>
      )}

      {/* Notifications / reactions / hearts / gifts */}
      <NotificationOverlay notifications={notifications} onDismiss={onDismissNotification} durationMs={5000} />

      {/* High-Level User Special Entry Animation */}
      <AnimatePresence>
        {levelEntry && (
          <motion.div
            key={levelEntry.id}
            initial={{ opacity: 0, x: -120, scale: 0.9 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 120, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 260, damping: 22 }}
            className="absolute top-28 left-3 z-40 pointer-events-none select-none flex items-center gap-2.5 px-3.5 py-2 rounded-full bg-gradient-to-r from-amber-500/90 via-yellow-500/85 to-orange-500/90 border border-yellow-200/70 shadow-[0_0_25px_rgba(245,158,11,0.75)] backdrop-blur-md"
          >
            {levelEntry.avatar ? (
              <img src={levelEntry.avatar} alt="" className="w-8 h-8 rounded-full object-cover border-2 border-white shadow" />
            ) : (
              <div className="w-8 h-8 rounded-full bg-white/20 border-2 border-white flex items-center justify-center text-xs font-black text-white">
                {levelEntry.nickname?.charAt(0) || 'V'}
              </div>
            )}
            <div className="flex items-center gap-1.5 pr-1">
              <span className="px-1.5 py-0.5 rounded-md bg-black/50 text-yellow-300 text-[10px] font-black tracking-wide">
                Lv.{levelEntry.level}
              </span>
              <span className="text-xs font-extrabold text-white drop-shadow truncate max-w-[140px]">
                {levelEntry.nickname}
              </span>
              <span className="text-[11px] font-bold text-yellow-100">
                ✨ entered!
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <ReactionOverlay items={reactions} />
      <FloatingHearts hearts={hearts} />
      <GiftOverlay burst={giftBurst} currentUserId={user?._id} />

      {/* Host camera state pill (video rooms only) */}
      {joined && isHost && videoEnabled && <HostCameraPreview cameraOn={cameraOn} />}

      {!isMinimized && !isPkActive && (
        <SharedRoomOverlay
          roomType="live"
          roomId={stream?._id || ''}
          host={{
            _id: host?._id || '',
            uid: host?.uid,
            nickname: host?.nickname || stream?.title || 'Host',
            avatar: host?.avatar,
          }}
          isHost={isHost}
          isFollowing={isFollowing}
          socket={activeSocket}
          messages={messages}
          viewerCount={Math.max(0, stream?.viewerCount ?? 0)}
          topGifters={mappedTopGifters}
          liveStartedAt={stream?.startedAt}
          onToggleFollow={onFollowToggle}
          onClose={isHost ? onEnd : onLeave}
          onMinimize={onMinimize}
          onUserClick={(u) => {
            if (onHostClick && u?._id) onHostClick(u as any);
          }}
          onOpenGift={(tabSlug, preselectGiftId) => {
            if (onOpenGiftWithPreselect) {
              onOpenGiftWithPreselect(tabSlug, preselectGiftId);
            } else {
              onOpenGift();
            }
          }}
          onOpenViewers={() => setShowAudience(true)}
          onOpenWishModal={() => setShowWishModal(true)}
          bottomSlot={
            <BottomToolbar
              isHost={isHost}
              videoEnabled={videoEnabled}
              cameraOn={cameraOn}
              micOn={micOn}
              isSpeaker={isSpeaker}
              micRequestPending={micRequestPending}
              onRequestMic={onRequestMic}
              cameraApproved={cameraApproved}
              cameraRequestPending={cameraRequestPending}
              onRequestCamera={onRequestCamera}
              isFollowing={isFollowing}
              likeCount={likeCount}
              onLike={handleLike}
              onReact={handleReact}
              elapsed={elapsed}
              onOpenGift={onOpenGift}
              onShare={handleShare}
        onInvite={() => setInviteOpen(true)}
              onToggleCamera={onToggleCamera}
              onToggleMic={onToggleMic}
              onSwitchCamera={handleSwitchCamera}
              onToggleFilters={onToggleFilters}
              onLeave={onLeave}
              onEnd={onEnd}
              onChatSend={onChatSend}
              socket={activeSocket}
              roomType="live"
              roomId={stream?._id}
              mentionUsers={[
                ...(host?._id ? [{ _id: String(host._id), nickname: host.nickname || "Host", avatar: host.avatar }] : []),
                ...(speakers || []).map((s) => ({ _id: String(s.userId), nickname: s.nickname || "Speaker", avatar: s.avatar })),
                ...(mappedTopGifters || []).map((g) => ({ _id: String(g.userId), nickname: g.nickname || "Gifter", avatar: g.avatar })),
              ]}
              onOpenMenu={() => setToolsOpen(true)}
              onOpenPK={isHost ? () => setShowPKModal(true) : undefined}
              onOpenGames={() => {
                useLivePlayerStore.getState().setMinimized(true);
                navigate('/game/teen-patti-gold');
              }}
            />
          }
        />
      )}

      {/* Host Mic Request Popup Banner */}
      {isHost && pendingMicRequester && onAcceptMicRequest && onDeclineMicRequest && (
        <MicRequestBanner
          mode="mic"
          requester={pendingMicRequester}
          onAccept={onAcceptMicRequest}
          onDecline={onDeclineMicRequest}
        />
      )}

      {/* Host Camera Request Popup Banner */}
      {isHost && pendingCameraRequester && onAcceptCameraRequest && onDeclineCameraRequest && (
        <MicRequestBanner
          mode="camera"
          className={pendingMicRequester ? 'top-36' : ''}
          requester={pendingCameraRequester}
          onAccept={onAcceptCameraRequest}
          onDecline={onDeclineCameraRequest}
        />
      )}

      {/* Audience Call Invite Popup Banner (Host invited viewer/friend to call) */}
      <AnimatePresence>
        {!isHost && pendingMicInvite && onAcceptMicInvite && onDeclineMicInvite && (
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -24, scale: 0.95 }}
            className="absolute top-20 inset-x-4 z-[95] bg-[#1a1333]/95 backdrop-blur-xl border border-pink-500/40 rounded-2xl p-3.5 shadow-2xl flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {pendingMicInvite.hostAvatar ? (
                <img src={pendingMicInvite.hostAvatar} alt="" className="w-10 h-10 rounded-full object-cover border border-pink-400 shrink-0" />
              ) : (
                <div className="w-10 h-10 rounded-full bg-pink-500/20 border border-pink-400 flex items-center justify-center text-sm font-bold text-pink-200 shrink-0">
                  {pendingMicInvite.hostNickname?.charAt(0) || 'H'}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-white truncate">
                  {pendingMicInvite.hostNickname} invited you to the call!
                </p>
                <p className="text-[11px] text-white/60 truncate">
                  Tap Accept to turn on your mic & join
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onDeclineMicInvite}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-colors"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={onAcceptMicInvite}
                className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 text-xs font-black text-white shadow-lg active:scale-95 transition-all"
              >
                Accept
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top 5 Gifter Showcase & Co-speaker Seats (5 Vertical Slots on the Right) */}
      {(() => {
        const cleanHostId = host?._id
          ? String(host._id)
          : (typeof stream?.hostId === 'object' && stream.hostId
              ? String((stream.hostId as any)._id)
              : (typeof stream?.hostId === 'string' ? stream.hostId : '')) || (isHost && user?._id ? String(user._id) : '');
        const cleanHostNick = (
          host?.nickname ||
          host?.name ||
          (typeof stream?.hostId === 'object' ? (stream.hostId as any)?.nickname || (stream.hostId as any)?.name : '') ||
          (isHost && user?.nickname ? user.nickname : '') ||
          ''
        ).trim().toLowerCase();
        const isHostEntity = (uid?: string, nick?: string) => {
          const cUid = uid ? String(uid) : '';
          const cNick = (nick || '').trim().toLowerCase();
          if (cleanHostId && cUid && cUid === cleanHostId) return true;
          if (isHost && user?._id && cUid && cUid === String(user._id)) return true;
          if (cleanHostNick && cNick && (cNick === cleanHostNick || cNick.includes(cleanHostNick) || cleanHostNick.includes(cNick))) return true;
          return false;
        };

        return (
          <TopGifterSeats
            topGifters={topGifters.filter((g) => !isHostEntity(g.userId, g.nickname))}
            speakers={speakers.filter((s) => !isHostEntity(s.userId, s.nickname))}
            currentUserId={user?._id ? String(user._id) : undefined}
            hostId={cleanHostId}
            hostNickname={cleanHostNick}
            isHost={isHost}
            isSpeaker={isSpeaker}
            micRequestPending={micRequestPending}
            onRequestMic={onRequestMic}
            cameraOn={cameraOn}
            cameraApproved={cameraApproved}
            cameraRequestPending={cameraRequestPending}
            onRequestCamera={onRequestCamera}
            onToggleCamera={onToggleCamera}
            onToggleSpeakerCamera={onToggleSpeakerCamera}
            giftBurst={giftBurst}
            onViewProfile={(uid) => {
              if (onHostClick) onHostClick({ _id: uid, nickname: '', avatar: '' } as any);
            }}
            onOpenGiftToUser={onOpenGiftToUser || onOpenGift}
            onMuteSpeaker={onMuteSpeaker}
            onKickSpeaker={onKickSpeaker}
          />
        );
      })()}

      {/* CommentOverlay & BottomToolbar moved into SharedRoomOverlay above */}

      {/* Camera enhancement pickers (host only) */}
      {isHost && (
        <FilterPicker open={showFilters} activeId={activeFilterId || 'natural'} onSelect={onSelectFilter || (() => {})} onClose={onToggleFilters || (() => {})} />
      )}

      {/* Live tools and features menu sheet */}
      <CoSpeakerInviteModal
        isOpen={coSpeakerInviteOpen}
        onClose={() => setCoSpeakerInviteOpen(false)}
        streamId={stream?._id || ''}
        streamTitle={streamTitle || stream?.title || 'Live Room'}
        hostId={host?._id || ''}
        hostName={host?.nickname || 'Host'}
        coverImage={stream?.cover || host?.avatar}
        viewers={viewers}
        speakers={speakers}
        onInviteAudience={(targetUserId) => onInviteSpeaker?.(targetUserId)}
      />
      <RoomInviteSheet
        isOpen={inviteOpen}
        onClose={() => setInviteOpen(false)}
        payload={{
          roomType: pkBattle ? 'pk' : 'live',
          roomId: stream?._id || '',
          title: stream?.title || (pkBattle ? 'PK Battle' : 'Live Stream'),
          coverImage: stream?.cover || host?.avatar,
          hostName: host?.nickname || 'Host',
          joinUrl: `/live/${stream?._id || ''}`,
          ...(pkBattle
            ? {
                inviteType: 'audience' as const,
                pkId: pkBattle.battleId,
                pkMode: pkBattle.pkMode || 'single',
              }
            : {}),
        }}
      />

      {pkBattle ? (
        <PKToolsSheet
          isOpen={toolsOpen}
          onClose={() => setToolsOpen(false)}
          isHost={isHost}
          videoEnabled={videoEnabled}
          cameraOn={cameraOn}
          micOn={micOn}
          isSpeaker={isSpeaker}
          micRequestPending={micRequestPending}
          onRequestMic={onRequestMic}
          speakers={speakers}
          pendingMicRequester={pendingMicRequester}
          onAcceptMicRequest={onAcceptMicRequest}
          onDeclineMicRequest={onDeclineMicRequest}
          cameraApproved={cameraApproved}
          cameraRequestPending={cameraRequestPending}
          onRequestCamera={onRequestCamera}
          pendingCameraRequester={pendingCameraRequester}
          onAcceptCameraRequest={onAcceptCameraRequest}
          onDeclineCameraRequest={onDeclineCameraRequest}
          onToggleSpeakerCamera={onToggleSpeakerCamera}
          onMuteSpeaker={onMuteSpeaker}
          onKickSpeaker={onKickSpeaker}
          onOpenInviteCall={() => setCoSpeakerInviteOpen(true)}
          onToggleCamera={onToggleCamera}
          onToggleMic={onToggleMic}
          onSwitchCamera={handleSwitchCamera}
          onToggleFilters={onToggleFilters}
          onOpenGift={onOpenGift}
          onShare={handleShare}
          onInvite={() => setInviteOpen(true)}
          onReport={onReport}
          onOpenLiveData={() => setShowLiveData(true)}
          onOpenMessenger={() => setShowMessenger(true)}
          onOpenBeauty={() => setShowBeauty(true)}
          onToggleMirror={handleToggleMirror}
          mirrorOn={mirrorOn}
          cameraFitMode={cameraFitMode}
          onToggleCameraFit={handleToggleCameraFit}
          onToggleNoiseReduction={() => setNoiseReductionOn((n) => !n)}
          noiseReductionOn={noiseReductionOn}
          onOpenPK={() => setShowPKModal(true)}
          onOpenPKRank={() => setShowPKRank(true)}
          onOpenRewards={() => setShowRewards(true)}
          onOpenGiftGallery={() => setShowGiftGallery(true)}
          onOpenGames={() => {
            setToolsOpen(false);
            useLivePlayerStore.getState().setMinimized(true);
            navigate('/games');
          }}
          onOpenMakeAWish={isHost ? () => setShowWishModal(true) : undefined}
          onEndPK={isHost && pkBattle?.battleId ? () => onEndPkBattle?.(pkBattle.battleId) : undefined}
        />
      ) : (
        <LiveToolsSheet
          isOpen={toolsOpen}
          onClose={() => setToolsOpen(false)}
          isHost={isHost}
          videoEnabled={videoEnabled}
          cameraOn={cameraOn}
          micOn={micOn}
          isSpeaker={isSpeaker}
          micRequestPending={micRequestPending}
          onRequestMic={onRequestMic}
          speakers={speakers}
          pendingMicRequester={pendingMicRequester}
          onAcceptMicRequest={onAcceptMicRequest}
          onDeclineMicRequest={onDeclineMicRequest}
          cameraApproved={cameraApproved}
          cameraRequestPending={cameraRequestPending}
          onRequestCamera={onRequestCamera}
          pendingCameraRequester={pendingCameraRequester}
          onAcceptCameraRequest={onAcceptCameraRequest}
          onDeclineCameraRequest={onDeclineCameraRequest}
          onToggleSpeakerCamera={onToggleSpeakerCamera}
          onMuteSpeaker={onMuteSpeaker}
          onKickSpeaker={onKickSpeaker}
          onOpenInviteCall={() => setCoSpeakerInviteOpen(true)}
          onToggleCamera={onToggleCamera}
          onToggleMic={onToggleMic}
          onSwitchCamera={handleSwitchCamera}
          onToggleFilters={onToggleFilters}
          onOpenGift={onOpenGift}
          onShare={handleShare}
          onInvite={() => setInviteOpen(true)}
          onReport={onReport}
          onOpenLiveData={() => setShowLiveData(true)}
          onOpenMessenger={() => setShowMessenger(true)}
          onOpenBeauty={() => setShowBeauty(true)}
          onToggleMirror={handleToggleMirror}
          mirrorOn={mirrorOn}
          cameraFitMode={cameraFitMode}
          onToggleCameraFit={handleToggleCameraFit}
          onToggleNoiseReduction={() => setNoiseReductionOn((n) => !n)}
          noiseReductionOn={noiseReductionOn}
          onOpenPK={() => setShowPKModal(true)}
          onOpenPKRank={() => setShowPKRank(true)}
          onOpenRewards={() => setShowRewards(true)}
          onOpenGiftGallery={() => setShowGiftGallery(true)}
          onOpenGames={() => {
            setToolsOpen(false);
            useLivePlayerStore.getState().setMinimized(true);
            navigate('/games');
          }}
          onOpenMakeAWish={isHost ? () => setShowWishModal(true) : undefined}
        />
      )}

      {isHost && stream?._id && (
        <MakeAWishModal
          isOpen={showWishModal}
          onClose={() => setShowWishModal(false)}
          roomType="live"
          roomId={stream._id}
          currentWish={null}
          onUpdated={() => {}}
        />
      )}

      {/* Live Data Analytics Modal */}
      <LiveDataModal
        isOpen={showLiveData}
        open={showLiveData}
        onClose={() => setShowLiveData(false)}
        stats={{
          totalJoined: liveStats.totalJoined,
          usersJoined: liveStats.totalJoined,
          totalLeft: liveStats.totalLeft,
          usersLeft: liveStats.totalLeft,
          totalGifts: liveStats.totalGifts,
          giftsCount: liveStats.totalGifts,
          valuation: liveStats.valuation,
          valuationDiamonds: liveStats.valuation,
          liveTime: elapsed,
          likeCount: likeCount,
          totalLikes: likeCount,
          peakViewers: liveStats.peakViewers,
        }}
        streamTitle={streamTitle || stream?.title}
      />

      {/* Live Room Audience Messenger Modal */}
      <LiveRoomMessengerModal
        isOpen={showMessenger}
        open={showMessenger}
        onClose={() => setShowMessenger(false)}
        viewers={viewers}
        streamTitle={streamTitle || stream?.title}
      />

      {/* Beauty & Filters Controls Modal */}
      <BeautyModal
        isOpen={showBeauty}
        open={showBeauty}
        onClose={() => setShowBeauty(false)}
        smoothness={Math.round(smoothness * 100)}
        onSmoothnessChange={handleSmoothnessChange}
        whitening={Math.round(whitening * 100)}
        onWhiteningChange={handleWhiteningChange}
        activeSticker={activeSticker}
        onStickerChange={setActiveSticker}
        engineMode={engineMode}
        mirrorOn={mirrorOn}
        isMirrored={mirrorOn}
        onToggleMirror={handleToggleMirror}
        noiseReductionOn={noiseReductionOn}
        noiseReduction={noiseReductionOn}
        onToggleNoiseReduction={() => setNoiseReductionOn((n) => !n)}
        onReset={handleResetBeauty}
      />

      {/* PK Matchmaking Modal */}
      <PKModal
        isOpen={showPKModal}
        onClose={() => setShowPKModal(false)}
        streamId={stream?._id || ''}
        pkBattle={pkBattle}
        socket={socket}
      />

      {/* Daily PK Ranking Leaderboard Modal */}
      <PKRankModal
        isOpen={showPKRank}
        onClose={() => setShowPKRank(false)}
        currentUserId={user?._id}
      />

      {/* Gift Gallery Top 3 Modal */}
      <GiftGalleryModal
        isOpen={showGiftGallery}
        onClose={() => setShowGiftGallery(false)}
        topGifts={sessionTopGifts}
      />

      {/* Audience Reward Modal */}
      <AudienceRewardModal
        isOpen={showRewards}
        onClose={() => setShowRewards(false)}
        viewers={viewers.filter((v) => v.userId !== user?._id)}
        balance={balance?.diamonds || 0}
        onRewardUser={async (targetId, amount, note, targetName) => {
          if (onRewardAudienceUser) {
            await onRewardAudienceUser(targetId, amount, note, targetName);
          }
        }}
      />

      {/* Share Modal */}
      <ShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        streamTitle={streamTitle || stream?.title}
        hostName={host?.nickname}
        friends={viewers.filter((v) => v.userId !== user?._id).map((v) => ({
          userId: v.userId,
          nickname: v.nickname,
          avatar: v.avatar,
        }))}
      />

      {/* Incoming PK Invitation Banner */}
      <AnimatePresence>
        {pendingPkInvite && (
          <motion.div
            initial={{ opacity: 0, y: -40, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -40, scale: 0.95 }}
            className="fixed top-16 inset-x-4 z-[80] max-w-md mx-auto p-4 rounded-3xl bg-gradient-to-r from-purple-900/95 via-indigo-900/95 to-pink-900/95 border-2 border-purple-400 shadow-2xl backdrop-blur-xl flex items-center justify-between gap-3 text-white"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-full border-2 border-purple-300 overflow-hidden bg-purple-950 shrink-0">
                {pendingPkInvite.inviter?.avatar ? (
                  <img
                    src={pendingPkInvite.inviter.avatar}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center font-bold text-sm">
                    {pendingPkInvite.inviter?.nickname?.charAt(0) || 'H'}
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-black uppercase tracking-wider text-pink-300 flex items-center gap-1">
                  <Swords className="w-3.5 h-3.5" /> PK Challenge!
                </span>
                <h5 className="text-sm font-extrabold text-white truncate">
                  {pendingPkInvite.inviter?.nickname || 'A Host'}
                </h5>
                <p className="text-[11px] text-white/70">
                  Duration: {pendingPkInvite.durationMinutes || 3} min
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onDeclinePkInvite?.(pendingPkInvite.battleId)}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-colors"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={() => onAcceptPkInvite?.(pendingPkInvite.battleId)}
                className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-400 hover:to-pink-400 text-xs font-black text-white shadow-lg shadow-purple-500/40 active:scale-95 transition-all"
              >
                Accept
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AudienceList
        open={showAudience}
        streamId={stream?._id}
        viewers={viewers}
        isHost={isHost}
        currentUserId={user?._id}
        speakers={speakers}
        onInviteSpeaker={onInviteSpeaker}
        onClose={() => setShowAudience(false)}
        onViewerClick={(v) => {
          setShowAudience(false);
          if (onHostClick && v.userId) {
            onHostClick({ _id: v.userId, nickname: v.nickname, avatar: v.avatar } as any);
          }
        }}
      />

      {/* Share toast */}
      <AnimatePresence>
        {shared && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            role="status"
            className="absolute bottom-40 left-1/2 -translate-x-1/2 z-40 bg-[#181926]/95 border border-white/20 rounded-2xl shadow-xl flex items-center gap-2 px-4 py-2.5 text-white"
          >
            <Check className="w-4 h-4 text-emerald-400" />
            <span className="text-sm font-semibold">Link copied!</span>
          </motion.div>
        )}
      </AnimatePresence>
        </>
      )}

      {/* Active PK Battle View — stays mounted in BOTH full-screen and minimized/PiP mode so both video & voice never drop */}
      {pkBattle && (
        <PKBattleView
          battleId={pkBattle.battleId}
          streamIdA={pkBattle.streamIdA}
          streamIdB={pkBattle.streamIdB}
          agoraChannelA={pkBattle.agoraChannelA || pkBattle.hostA?.agoraChannel}
          agoraTokenA={pkBattle.agoraTokenA || pkBattle.hostA?.agoraToken}
          agoraChannelB={pkBattle.agoraChannelB || pkBattle.hostB?.agoraChannel}
          agoraTokenB={pkBattle.agoraTokenB || pkBattle.hostB?.agoraToken}
          pkBattle={pkBattle}
          currentStreamId={currentStreamId || stream?._id}
          socket={socket}
          localMediaStream={localMediaStream}
          initialDurationSeconds={pkBattle.durationSeconds || (pkBattle.durationMinutes ? pkBattle.durationMinutes * 60 : 180)}
          isUnlimitedTime={Boolean(pkBattle.isUnlimitedTime)}
          endsAt={pkBattle.endsAt}
          isBattleFinished={pkBattle.isFinished}
          leftHost={{
            userId: pkBattle.hostA?.userId || pkBattle.hostA?._id || host?._id || '',
            nickname: pkBattle.hostA?.nickname || host?.nickname || 'Host A',
            avatar: pkBattle.hostA?.avatar || host?.avatar,
            level: pkBattle.hostA?.level || host?.level || 1,
            score: pkBattle.hostA?.score ?? pkBattle.scoreA ?? 0,
            viewerCount: typeof stream?.viewerCount === 'number' ? stream.viewerCount : (viewers?.length || 0),
          }}
          rightHost={{
            userId: pkBattle.hostB?.userId || pkBattle.hostB?._id || '',
            nickname: pkBattle.hostB?.nickname || 'Opponent',
            avatar: pkBattle.hostB?.avatar,
            level: pkBattle.hostB?.level || 1,
            score: pkBattle.hostB?.score ?? pkBattle.scoreB ?? 0,
            viewerCount: typeof pkBattle.hostB?.viewerCount === 'number' ? pkBattle.hostB.viewerCount : 0,
          }}
          isHost={isHost}
          isMinimized={isMinimized}
          isInPip={isInPip}
          isAudioOnlyHidden={isAudioOnlyMiniOnGames}
          onMinimize={onMinimize}
          onMaximize={onMaximize}
          onCloseMini={() => {
            if (isHost) onEnd();
            else onLeave();
          }}
          onLeaveStream={onLeave}
          currentUserId={user?._id}
          viewers={viewers}
          onUserClick={(viewer) => onHostClick?.(viewer as any)}
          onOpenViewers={() => setShowAudience(true)}
          roomUid={host?.uid}
          messages={messages}
          onSendMessage={onChatSend}
          onSendGift={(targetHostId, side) => {
            if (onSendPkGift) {
              onSendPkGift(targetHostId, side);
            } else {
              onOpenGift();
            }
          }}
          onEndPK={() => onEndPkBattle?.(pkBattle.battleId)}
          onQuitPK={() => onQuitPkBattle?.(pkBattle.battleId)}
          onLike={onLike}
          likeCount={likeCount}
          recentGifts={pkBattle.recentGifts || []}
          wish={pkBattle.wish || null}
          topGifters={pkBattle.topGifters || []}
          coGuests={pkBattle.coGuests || []}
          cameraOn={cameraOn}
          micOn={micOn}
          videoEnabled={videoEnabled}
          onToggleCamera={onToggleCamera}
          onToggleMic={onToggleMic}
          onSwitchCamera={handleSwitchCamera}
          speakers={speakers}
          isSpeaker={isSpeaker}
          micRequestPending={micRequestPending}
          onRequestMic={onRequestMic}
          onMuteSpeaker={onMuteSpeaker}
          onKickSpeaker={onKickSpeaker}
          pendingMicRequester={pendingMicRequester}
          onAcceptMicRequest={onAcceptMicRequest}
          onDeclineMicRequest={onDeclineMicRequest}
          onOpenTools={() => setToolsOpen(true)}
          onOpenBeauty={() => setShowBeauty(true)}
          onOpenFilters={onToggleFilters}
          onOpenLiveData={() => setShowLiveData(true)}
          onOpenMessenger={() => setShowMessenger(true)}
          onOpenPKRank={() => setShowPKRank(true)}
          onOpenGift={onOpenGift}
          onShare={() => setShowShareModal(true)}
          onOpenInvite={() => setInviteOpen(true)}
          onOpenGames={() => {
            useLivePlayerStore.getState().setMinimized(true);
            navigate('/games');
          }}
          onOpenInviteCall={() => setCoSpeakerInviteOpen(true)}
          isMirrored={mirrorOn}
        />
      )}
    </motion.div>
  );
};
