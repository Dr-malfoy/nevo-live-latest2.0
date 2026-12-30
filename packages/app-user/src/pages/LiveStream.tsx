import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { streamsApi, giftsApi } from '../api';
import { pkApi } from '../api/pk.api';
import { gamesApi } from '../api/economy.api';
import { transferApi } from '../api/transfer.api';
import { useSocketStore, useAuthStore, useUIStore, useLivePlayerStore } from '../stores';
import { motion, AnimatePresence } from 'framer-motion';
import { GiftBottomSheet } from '../components/stream';
import type { GiftRecipientInfo } from '../components/stream';
import { ReportModal } from '../components/report/ReportModal';
import { LiveRoom, UserProfileModal, StreamEndedRecap } from '../components/live';
import type { RoomMessage, RoomNotification, TopGifterItem, LiveSpeakerItem, MicRequester, GiftBurst } from '../components/live';
import { useFloatingGifts, FloatingGifts } from '../components/party/FloatingGifts';
import { useAgora } from '../hooks/useAgora';
import { useFollow } from '../hooks/useFollow';
import { useVideoFilters } from '../hooks/useVideoFilters';
import { registerLiveSession, endLiveSession } from '../services/liveSession';
import { getMediaUrl } from '../lib/media';
import type { LiveStream, Gift as GiftType } from '../types';

const AGORA_APP_ID = import.meta.env.VITE_AGORA_APP_ID || '920b9d6ba006455f84f6a7106ea67a98';
const NETWORK_GRACE_MS = 30_000; // 30s grace window before auto-ending on network loss
const HEARTBEAT_INTERVAL_MS = 15_000;

const getCleanHostId = (stream: any, host: any, currentUser?: any, isHostUser?: boolean): string => {
  if (isHostUser && currentUser?._id) return String(currentUser._id);
  if (host?._id) return String(host._id);
  if (host?.id) return String(host.id);
  if (stream?.hostId) {
    if (typeof stream.hostId === 'object') {
      return String(stream.hostId._id || stream.hostId.id || '');
    }
    return String(stream.hostId);
  }
  if (stream?.host) {
    if (typeof stream.host === 'object') {
      return String(stream.host._id || stream.host.id || '');
    }
    return String(stream.host);
  }
  return '';
};

const getCleanHostNickname = (stream: any, host: any, currentUser?: any, isHostUser?: boolean): string => {
  return String(
    (isHostUser && (currentUser?.nickname || currentUser?.name)) ||
    host?.nickname ||
    host?.name ||
    stream?.hostId?.nickname ||
    stream?.hostId?.name ||
    stream?.host?.nickname ||
    stream?.host?.name ||
    ''
  ).trim().toLowerCase();
};

export interface LiveStreamPageProps {
  streamIdProp?: string;
  isMinimized?: boolean;
  onMaximize?: () => void;
  onMinimize?: () => void;
  onClose?: () => void;
}

export const LiveStreamPage = ({
  streamIdProp,
  isMinimized: isMinimizedProp,
  onMaximize: onMaximizeProp,
  onMinimize: onMinimizeProp,
  onClose: onCloseProp,
}: LiveStreamPageProps = {}) => {
  const { id: paramId } = useParams<{ id: string }>();
  const id = streamIdProp || paramId;
  const navigate = useNavigate();
  const location = useLocation();
  const { isMinimized: storeMinimized, setMinimized, closeStream } = useLivePlayerStore();
  const isMinimized = isMinimizedProp ?? storeMinimized;
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const userRef = useRef(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const { socket, joinRoom, leaveRoom } = useSocketStore();
  const { showToast } = useUIStore();
  const [stream, setStream] = useState<LiveStream | null>(null);
  const [token, setToken] = useState('');
  const [channel, setChannel] = useState('');
  const [agoraUid, setAgoraUid] = useState<number | undefined>(undefined);
  const [showGift, setShowGift] = useState(false);
  const [giftInitialTab, setGiftInitialTab] = useState<string | undefined>(undefined);
  const [giftPreselectId, setGiftPreselectId] = useState<string | undefined>(undefined);
  const [chatMessages, setChatMessages] = useState<RoomMessage[]>([]);
  const [joining, setJoining] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [serverIsHost, setServerIsHost] = useState(false);
  const [notifications, setNotifications] = useState<RoomNotification[]>([]);
  const [likeCount, setLikeCount] = useState(0);
  const [giftBurst, setGiftBurst] = useState<GiftBurst | null>(null);
  const [topGifters, setTopGifters] = useState<TopGifterItem[]>([]);
  const [speakers, setSpeakers] = useState<LiveSpeakerItem[]>([]);
  const [isSpeaker, setIsSpeaker] = useState(false);
  const [micRequestPending, setMicRequestPending] = useState(false);
  const [pendingMicRequester, setPendingMicRequester] = useState<MicRequester | null>(null);
  const [cameraApproved, setCameraApproved] = useState(false);
  const [cameraRequestPending, setCameraRequestPending] = useState(false);
  const [pendingCameraRequester, setPendingCameraRequester] = useState<MicRequester | null>(null);
  const [pendingMicInvite, setPendingMicInvite] = useState<{ streamId: string; hostId: string; hostNickname: string; hostAvatar?: string; streamTitle?: string } | null>(null);
  const [levelEntry, setLevelEntry] = useState<{ id: string; nickname: string; avatar?: string; level: number } | null>(null);
  const [customGiftReceiverId, setCustomGiftReceiverId] = useState<string | null>(null);
  const [profileModalUserId, setProfileModalUserId] = useState<string | null>(null);
  const [pkBattle, setPkBattle] = useState<any>(null);
  const [pendingPkInvite, setPendingPkInvite] = useState<any>(null);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [streamEndedRecap, setStreamEndedRecap] = useState<{
    duration: string;
    viewers: number;
    likes: number;
    hostName: string;
    hostAvatar?: string;
    image?: string;
    streamTitle?: string;
    isHost: boolean;
  } | null>(null);
  const streamRef = useRef<Stream | null>(null);
  const hostRef = useRef<any>(null);
  const totalViewersRef = useRef(1);
  const peakViewersRef = useRef(1);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [reconnectCountdown, setReconnectCountdown] = useState(30);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval>>();
  const burstTimer = useRef<ReturnType<typeof setTimeout>>();
  const { items: floatingGiftItems, triggerGifts } = useFloatingGifts();
  const sendingGiftRef = useRef(false);
  const isHostRef = useRef(false);
  const endedRef = useRef(false);
  const tokenRef = useRef('');
  const hasLikedRef = useRef(false);
  // Set when the user navigates to a profile (host card / viewer) — the unmount
  // cleanup must still tear down the session, but must NOT navigate again (that
  // would override the profile route the user just opened).
  const navigatingAwayRef = useRef(false);
  const recentJoinsRef = useRef<Map<string, number>>(new Map());
  const [isClosing, setIsClosing] = useState(false);
  const isClosingRef = useRef(false);

  const {
    joined,
    cameraOn,
    micOn,
    remoteVideoVersion,
    localVideoVersion,
    error,
    joinChannel,
    playLocalVideo,
    refreshVideoTracks,
    toggleCamera,
    toggleMic,
    switchCamera,
    setMirror,
    leaveChannel,
    getLocalStream,
    applyBeautyOptions,
    facingMode,
  } = useAgora();

  const micOnRef = useRef(micOn);
  useEffect(() => {
    micOnRef.current = micOn;
  }, [micOn]);

  const cameraOnRef = useRef(cameraOn);
  useEffect(() => {
    cameraOnRef.current = cameraOn;
  }, [cameraOn]);

  const agoraUidRef = useRef<number | undefined>(agoraUid);
  useEffect(() => {
    agoraUidRef.current = agoraUid;
  }, [agoraUid]);

  // Null-safe: hostId can be null (orphaned user ref), a string, or a populated object.
  const rawStreamHost = stream && stream.hostId && typeof stream.hostId !== 'string'
    ? stream.hostId
    : (stream as any)?.host && typeof (stream as any).host !== 'string'
      ? (stream as any).host
      : null;

  const rawStreamHostId = rawStreamHost?._id || rawStreamHost?.id || (typeof stream?.hostId === 'string' ? stream.hostId : null) || (typeof (stream as any)?.host === 'string' ? (stream as any).host : null);

  // Prefer the server-reported isHost (from joinStream); fall back to client-side derivation.
  const isHost = Boolean(
    serverIsHost ||
    (user?._id && rawStreamHostId && String(user._id) === String(rawStreamHostId))
  );
  isHostRef.current = isHost;

  // host is the populated object form; when hostId is null/string (orphaned ref),
  // fall back to the logged-in user's identity so the host card still shows a name.
  const host = rawStreamHost || (isHost && user ? {
    _id: user._id,
    uid: user.uid,
    nickname: user.nickname,
    avatar: user.avatar,
    level: user.level,
    isAgent: !!user.isAgent,
  } : null);

  useEffect(() => {
    if (host) {
      hostRef.current = host;
    }
  }, [host]);

  const [elapsed, setElapsed] = useState(0);
  const elapsedRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval>>();
  const heartbeatRef = useRef<ReturnType<typeof setInterval>>();
  const networkTimerRef = useRef<ReturnType<typeof setTimeout>>();

  const formatElapsed = (s: number) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
      : `${m}:${String(sec).padStart(2, '0')}`;
  };

  const formatRecapDuration = (s: number) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    }
    return `0:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  // Start native live audio mode & foreground service to keep mic and speaker running even if screen turns off
  useEffect(() => {
    try {
      const bridge = (window as any).NevoNativeBridge;
      const title = stream?.title || host?.nickname || 'Live Stream';
      if (typeof bridge?.startLiveAudioWithTitle === 'function') {
        bridge.startLiveAudioWithTitle(title);
      } else if (typeof bridge?.startLiveAudio === 'function') {
        bridge.startLiveAudio();
      }
    } catch {}
    return () => {
      try {
        const bridge = (window as any).NevoNativeBridge;
        if (typeof bridge?.stopLiveAudio === 'function') {
          bridge.stopLiveAudio();
        }
      } catch {}
    };
  }, [stream?.title, host?.nickname]);

  // Prevent unexpected idle screen timeout while actively streaming or watching live
  useEffect(() => {
    let wakeLock: any = null;
    const requestWakeLock = async () => {
      try {
        if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
          wakeLock = await (navigator as any).wakeLock.request('screen');
        }
      } catch {}
    };
    requestWakeLock();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (wakeLock) {
        try {
          wakeLock.release();
        } catch {}
      }
    };
  }, []);

  useEffect(() => {
    streamRef.current = stream;
    if (stream?.hostId && typeof stream.hostId !== 'string') {
      hostRef.current = stream.hostId;
    } else if ((stream as any)?.host && typeof (stream as any).host !== 'string') {
      hostRef.current = (stream as any).host;
    }
  }, [stream]);

  // Start/stop elapsed timer when joining/leaving
  useEffect(() => {
    if (joined) {
      elapsedRef.current = 0;
      setElapsed(0);
      timerRef.current = setInterval(() => {
        elapsedRef.current += 1;
        setElapsed(elapsedRef.current);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [joined]);

  // ── CENTRALIZED CLEANUP ────────────────────────────────────────────
  // Every exit path (End, Back, unmount, network timeout) funnels through
  // endLiveSession(), which is idempotent. We register the session context
  // once the stream + host role are known.
  const fireEnd = useCallback(() => {
    if (endedRef.current) return;
    endedRef.current = true;
    if (networkTimerRef.current) {
      clearTimeout(networkTimerRef.current);
      networkTimerRef.current = undefined;
    }
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = undefined;
    }
    setIsReconnecting(false);
    endLiveSession();
  }, []);

  useEffect(() => {
    if (!id) return;
    // (Re)register whenever the identity of the session is settled
    registerLiveSession({
      streamId: id,
      isHost: isHostRef.current,
      leaveChannel,
      socket,
      navigate: () => {
        // Navigating to a profile already happened — don't override it.
        if (navigatingAwayRef.current) return;
        // If stream ended and recap is displayed, keep user on recap until they tap "Go Back Home"
        if (endedRef.current) return;
        if (isHostRef.current) navigate('/streamer-center', { replace: true });
        else navigate(-1);
      },
    });
  }, [id, isHost, socket, leaveChannel, navigate]);

  // Host heartbeat — keeps the session fresh server-side while live
  useEffect(() => {
    if (!isHost || !id) return;
    // Send immediate heartbeat on mount/identity settlement
    streamsApi.heartbeat(id).catch(() => {});

    heartbeatRef.current = setInterval(() => {
      streamsApi.heartbeat(id).catch(() => {
        // Heartbeat failure is non-fatal — the next tick will retry
      });
    }, HEARTBEAT_INTERVAL_MS);
    return () => {
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
    };
  }, [isHost, id]);

  // Live Activity & Task Progress Tracking (watches live / streams live)
  useEffect(() => {
    if (!joined || !id) return;
    // Track every 30 seconds (0.5 minute increment or 1 minute every 60s)
    const metricName = isHost ? 'live_stream_minutes' : 'live_watch_minutes';
    const interval = setInterval(() => {
      gamesApi.recordProgress(metricName, 1).catch(() => {});
    }, 60_000);

    return () => clearInterval(interval);
  }, [joined, isHost, id]);

  // Network grace: 30s grace with reconnect countdown before auto-ending
  const handleNetworkLost = useCallback(() => {
    if (endedRef.current || isClosingRef.current || streamEndedRecap || streamRef.current?.status === 'ended') {
      return;
    }
    if (networkTimerRef.current) return;

    setIsReconnecting(true);
    setReconnectCountdown(30);

    let remaining = 30;
    if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
    countdownTimerRef.current = setInterval(() => {
      remaining -= 1;
      setReconnectCountdown(Math.max(0, remaining));
      if (remaining <= 0) {
        if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
      }
    }, 1000);

    networkTimerRef.current = setTimeout(() => {
      setIsReconnecting(false);
      if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
      if (!endedRef.current && !isClosingRef.current && !streamEndedRecap && streamRef.current?.status !== 'ended') {
        fireEnd();
      }
    }, NETWORK_GRACE_MS);
  }, [fireEnd, streamEndedRecap]);

  const handleNetworkRecover = useCallback(() => {
    if (networkTimerRef.current) {
      clearTimeout(networkTimerRef.current);
      networkTimerRef.current = undefined;
    }
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = undefined;
    }
    setIsReconnecting(false);
    if (!endedRef.current && !streamEndedRecap) {
      showToast('Connection restored!', 'success');

      // Re-verify socket and channel health
      if (socket && id) {
        socket.emit('stream:join', { streamId: id });
      }
    }
  }, [socket, id, showToast, streamEndedRecap]);

  // Window offline/online event detection
  useEffect(() => {
    if (!joined || endedRef.current || streamEndedRecap) return;

    const onOffline = () => {
      if (endedRef.current || streamEndedRecap) return;
      handleNetworkLost();
    };

    const onOnline = () => {
      if (endedRef.current || streamEndedRecap) return;
      handleNetworkRecover();
    };

    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);

    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [joined, streamEndedRecap, handleNetworkLost, handleNetworkRecover]);

  // Load stream first, then join Agora — ordering ensures isHost is correct before the join effect fires
  useEffect(() => {
    if (!id) return;

    streamsApi.getStream(id).then(({ data }) => {
      if (data.success && data.data) {
        setStream(data.data);
        const hostId = data.data.host?._id || data.data.hostId;
        const myId = userRef.current?._id;
        const amIHost = Boolean((myId && hostId && String(myId) === String(hostId)) || serverIsHost || isHostRef.current);

        if (typeof data.data.viewerCount === 'number') {
          peakViewersRef.current = Math.max(peakViewersRef.current, data.data.viewerCount);
          totalViewersRef.current = Math.max(totalViewersRef.current, data.data.viewerCount);
        }

        // If the stream was ended and current viewer is not the host, display the recap directly
        if (data.data.status === 'ended' && !amIHost) {
          endedRef.current = true;
          const hostData = data.data.host || data.data.hostId;
          const rawCover = data.data.cover && data.data.cover.trim() !== '' ? data.data.cover : '';
          const rawAvatar = hostData?.avatar;
          const titlePicture = rawCover ? getMediaUrl(rawCover) : '';
          const profilePicture = rawAvatar ? getMediaUrl(rawAvatar) : '';

          setStreamEndedRecap({
            duration: 'Ended',
            viewers: Math.max(data.data.totalViewers || 0, data.data.viewerCount || 0, 1),
            likes: data.data.likeCount || 0,
            hostName: hostData?.nickname || 'Streamer',
            hostAvatar: profilePicture || undefined,
            image: titlePicture || undefined,
            streamTitle: data.data.title,
            isHost: false,
          });
          return;
        }

        // Now that we know the stream (and thus isHost), fetch the token
        return streamsApi.joinStream(id);
      }
    }).then((res: any) => {
      if (!res) return;
      const { data } = res;
      if (data?.success && data?.data) {
        setToken(data.data.token);
        tokenRef.current = data.data.token;
        setChannel(data.data.channel);
        setServerIsHost(!!data.data.isHost);
        if (typeof data.data.uid === 'number') setAgoraUid(data.data.uid);
        if (typeof data.data.viewerCount === 'number') {
          peakViewersRef.current = Math.max(peakViewersRef.current, data.data.viewerCount);
          totalViewersRef.current = Math.max(totalViewersRef.current, data.data.viewerCount);
          setStream((prev) => (prev ? { ...prev, viewerCount: data.data.viewerCount } : prev));
        }
      }
    }).catch((err) => {
      console.warn('Failed to load stream:', err?.response?.data?.error || err?.message);
      const errMsg = String(err?.response?.data?.error || err?.message || '');
      const isEnded = errMsg.toLowerCase().includes('ended') || err?.response?.status === 400;

      if (isEnded) {
        endedRef.current = true;
        const titlePicture = stream?.cover || stream?.thumbnail;
        const profilePicture = host?.avatar || userRef.current?.avatar;
        const resolvedImage = titlePicture ? getMediaUrl(titlePicture) : (profilePicture ? getMediaUrl(profilePicture) : undefined);
        setStreamEndedRecap({
          duration: 'Ended',
          viewers: Math.max(totalViewersRef.current, peakViewersRef.current, 1),
          likes: likeCount,
          hostName: host?.nickname || 'Streamer',
          hostAvatar: resolvedImage,
          image: resolvedImage,
          isHost: false,
        });
      } else {
        showToast(err.response?.data?.error || 'Failed to load stream', 'error');
      }
    });

    return () => {
      // Clean up timers & Agora tracks on unmount
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      if (timerRef.current) clearInterval(timerRef.current);
      if (networkTimerRef.current) clearTimeout(networkTimerRef.current);
      if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
      // Only fire end cleanup if not host, or if host explicitly confirmed ending stream
      if (tokenRef.current && (!isHostRef.current || endedRef.current)) {
        fireEnd();
      } else {
        leaveChannel().catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Join Agora channel once we have token
  useEffect(() => {
    if (!token || !channel || joining) return;
    setJoining(true);
    joinChannel({
      appId: AGORA_APP_ID,
      channel,
      token,
      uid: agoraUid,
      role: isHost ? 'host' : 'audience',
      videoEnabled: stream?.type !== 'voice',
      onNetworkLost: handleNetworkLost,
      onNetworkRecover: handleNetworkRecover,
      socket,
      streamId: id,
    }).catch((err) => {
      console.warn('[LiveStream] Agora join error (running in fallback mode):', err?.message || err);
      if (err?.message?.includes('permission')) {
        showToast('Camera or microphone permission denied', 'error');
      }
    }).finally(() => setJoining(false));
  }, [token, channel, isHost, stream?.type, agoraUid, socket, id]);

  // Play local video once joined as host (video rooms only)
  useEffect(() => {
    if (joined && isHost && stream?.type !== 'voice') {
      console.log('[CAM-DEBUG] LiveStream scheduling initial playLocalVideo:', { ts: Date.now() });
      const t = setTimeout(() => playLocalVideo('agora-video-area'), 200);
      return () => {
        console.log('[CAM-DEBUG] LiveStream playLocalVideo effect cleanup:', { ts: Date.now() });
        clearTimeout(t);
      };
    }
  }, [joined, isHost, stream?.type, playLocalVideo]);

  // If user joined via Messenger "Accept & Join PK", hydrate active PK battle immediately
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const pkBattleId = params.get('pkBattleId');
    if (!pkBattleId || !id || pkBattle) return;
    let cancelled = false;
    pkApi.joinPlayerPk(pkBattleId, id)
      .then((res) => {
        if (cancelled) return;
        if (res?.pkBattle) {
          setPkBattle(res.pkBattle);
        }
      })
      .catch(() => {
        pkApi.getLivePkSnapshot(pkBattleId)
          .then((snap) => {
            if (!cancelled && snap && snap.status !== 'ended') {
              setPkBattle(snap);
            }
          })
          .catch(() => {});
      });
    return () => {
      cancelled = true;
    };
  }, [location.search, id, pkBattle]);

  // If friend accepted a live call invite from outside the room (?autoJoinMic=true or sessionStorage),
  // request backend auto-join so seat capacity is checked and they go on mic immediately.
  useEffect(() => {
    if (!joined || !id || isHost || !socket) return;
    try {
      const urlAutoJoin = new URLSearchParams(window.location.search).get('autoJoinMic') === 'true';
      const pendingStreamId = sessionStorage.getItem('nevo:autoJoinMicStream');
      if (urlAutoJoin || (pendingStreamId && pendingStreamId === id)) {
        if (pendingStreamId === id) sessionStorage.removeItem('nevo:autoJoinMicStream');
        socket.emit('stream:mic:auto-join', { streamId: id, agoraUid: agoraUidRef.current });
      }
    } catch {}
  }, [joined, id, isHost, socket]);

  // When window transitions between minimized and full-screen, or speakers/remote video updates, refresh video tracks
  const prevMinimizedRef = useRef(isMinimized);
  useEffect(() => {
    if (prevMinimizedRef.current === isMinimized) return;
    prevMinimizedRef.current = isMinimized;
    if (joined) {
      console.log('[CAM-DEBUG] LiveStream minimize transition refreshVideoTracks:', { ts: Date.now(), isMinimized });
      const t1 = setTimeout(() => refreshVideoTracks('agora-video-area'), 50);
      const t2 = setTimeout(() => refreshVideoTracks('agora-video-area'), 300);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
  }, [joined, isMinimized, refreshVideoTracks]);

  // Keep square co-speaker video tiles mounted/refreshed when speakers list or video tracks change
  useEffect(() => {
    if (!joined) return;
    const t1 = setTimeout(() => {
      refreshVideoTracks('agora-video-area');
      if (!isHost && isSpeaker && cameraOn && user?._id) {
        playLocalVideo(`speaker-video-local-${user._id}`);
      }
    }, 100);
    const t2 = setTimeout(() => {
      refreshVideoTracks('agora-video-area');
      if (!isHost && isSpeaker && cameraOn && user?._id) {
        playLocalVideo(`speaker-video-local-${user._id}`);
      }
    }, 450);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [joined, speakers, cameraOn, remoteVideoVersion, isHost, isSpeaker, user?._id, refreshVideoTracks, playLocalVideo]);

  // Socket setup
  useEffect(() => {
    if (!socket || !id) return;
    joinRoom(`stream:${id}`, { streamId: id });

    const onChat = (msg: any) => {
      // Self messages are already appended optimistically — skip the socket echo
      if (userRef.current && msg?.userId === userRef.current._id) return;
      // Sanitize at the boundary so a malformed payload can never crash render
      setChatMessages((prev) => [
        ...prev,
        {
          userId: msg?.userId ?? '',
          nickname: msg?.nickname || 'Guest',
          avatar: msg?.avatar || '',
          level: msg?.level || 1,
          wealthLevel: msg?.wealthLevel || msg?.level || 1,
          liveLevel: msg?.liveLevel || msg?.level || 1,
          message: String(msg?.message ?? '').slice(0, 500),
          mentions: Array.isArray(msg?.mentions) ? msg.mentions : undefined,
        },
      ]);
    };
    const onGift = (msg: any) => {
      const myId = userRef.current?._id ? String(userRef.current._id) : '';
      const myNick = (userRef.current?.nickname || '').trim().toLowerCase();
      const msgUserId = msg?.userId ? String(msg.userId) : '';
      const msgNick = (msg?.nickname || '').trim().toLowerCase();
      const isSelf = Boolean(
        (myId && msgUserId && myId === msgUserId) ||
        (myNick && msgNick && myNick === msgNick)
      );
      const giftCount = msg?.count || 1;
      const giftObj = msg?.gift;
      const giftMsgId = msg?.id || `gift-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      // Update real-time stream analytics (giftCount & 70% valuation)
      const giftUnitPrice =
        Number(giftObj?.priceDiamonds) ||
        Number(giftObj?.diamondPrice) ||
        Number(giftObj?.priceCoins) ||
        0;
      const earned70 = Math.round(giftUnitPrice * giftCount * 0.7);
      setStream((prev) =>
        prev
          ? {
              ...prev,
              giftCount: Number((prev as any).giftCount || 0) + giftCount,
              earningsCoins: Number((prev as any).earningsCoins || 0) + earned70,
            }
          : prev
      );

      const streamHostId = getCleanHostId(streamRef.current, hostRef.current, userRef.current, isHostRef.current);
      const hostNick = getCleanHostNickname(streamRef.current, hostRef.current, userRef.current, isHostRef.current);
      const isFromHost = Boolean(
        msg?.isFromHost ||
        (streamHostId && msgUserId && msgUserId === streamHostId) ||
        (hostNick && msgNick && (msgNick === hostNick || msgNick.includes(hostNick) || hostNick.includes(msgNick))) ||
        (isHostRef.current && isSelf)
      );
      const isRecipient = Boolean(
        myId && (
          (msg?.receiverId && String(msg.receiverId) === myId) ||
          (!msg?.receiverId && isHostRef.current)
        )
      );

      // "host kono joind user k gift korle ta live a float hbe na just j user k dewa hbe tar oikhane float korbe"
      // If host gifts a joined user, NEVER add it to room chat messages for live audience / comment overlay!
      const isHostToUserGift = Boolean(isFromHost && msg?.receiverId);

      // Append to chat ONLY if NOT self and NOT a host-to-user gift
      if (!isSelf && !isHostToUserGift) {
        const entry: RoomMessage = {
          ...msg,
          id: giftMsgId,
          isGift: true,
          nickname: msg?.nickname || 'Guest',
          level: msg?.level || 1,
          wealthLevel: msg?.wealthLevel || msg?.level || 1,
          liveLevel: msg?.liveLevel || msg?.level || 1,
          message: `Sent ${giftCount > 1 ? `${giftCount}x ` : ''}${giftObj?.name || 'a gift'}!`,
        };
        setChatMessages((prev) => {
          // Deduplicate if identical gift from same user arrived within 3s
          const isDup = prev.some(
            (m) =>
              m.id === giftMsgId ||
              (m.userId && String(m.userId) === msgUserId && m.isGift && m.message === entry.message)
          );
          if (isDup) return prev;
          return [...prev, entry];
        });
        // Auto-remove gift notification after 5 seconds
        setTimeout(() => {
          setChatMessages((prev) => prev.filter((m) => m.id !== giftMsgId));
        }, 5000);
      }

      // Trigger the pop-up animation and floating gifts
      if (giftObj) {
        if (!isSelf) {
          if (!isHostToUserGift || isRecipient) {
            setGiftBurst({
              id: `${Date.now()}-${Math.random()}`,
              gift: giftObj,
              count: giftCount,
              nickname: msg.nickname || 'Someone',
              receiverId: msg.receiverId,
              receiverName: msg.receiverName,
              userId: msg.userId,
              isFromHost,
            });
            if (burstTimer.current) clearTimeout(burstTimer.current);
            burstTimer.current = setTimeout(() => setGiftBurst(null), 5000);
          }

          // "host kono joind user k gift korle ta live a float hbe na just j user k dewa hbe tar oikhane float korbe"
          if (isHostToUserGift) {
            if (isRecipient) {
              triggerGifts(giftObj.icon || giftObj.animation || '🎁', giftObj.name || 'Gift', Math.min(giftCount, 6));
            }
          } else {
            triggerGifts(giftObj.icon || giftObj.animation || '🎁', giftObj.name || 'Gift', Math.min(giftCount, 6));
          }
        }
      }

      // Show top gift notification banner card (auto-dismiss 5s)
      // If host gifted a user, show only for recipient!
      if (!isHostToUserGift || isRecipient) {
        const senderName = isSelf ? 'You' : (msg?.nickname || 'Someone');
        const notifText = isSelf
          ? `You sent ${giftCount > 1 ? `${giftCount}x ` : ''}${giftObj?.name || 'a gift'}!`
          : isRecipient
            ? (isFromHost
                ? `Host gifted you ${giftCount > 1 ? `${giftCount}x ` : ''}${giftObj?.name || 'a gift'}!`
                : `${senderName} sent you ${giftCount > 1 ? `${giftCount}x ` : ''}${giftObj?.name || 'a gift'}!`)
            : `${senderName} sent ${giftCount > 1 ? `${giftCount}x ` : ''}${giftObj?.name || 'a gift'}!`;

        const notifId = `${Date.now()}-${Math.random()}`;
        setNotifications((prev) => [
          ...prev.slice(-4),
          {
            id: notifId,
            kind: 'gift',
            text: notifText,
            avatar: msg?.avatar,
          },
        ]);
        setTimeout(() => {
          setNotifications((prev) => prev.filter((n) => n.id !== notifId));
        }, 5000);
      }
    };
    const onEnded = () => {
      endedRef.current = true;
      if (networkTimerRef.current) {
        clearTimeout(networkTimerRef.current);
        networkTimerRef.current = undefined;
      }
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = undefined;
      }
      setIsReconnecting(false);
      try {
        if (timerRef.current) clearInterval(timerRef.current);
        leaveChannel();
      } catch {}

      // If user is currently in floating minimized mini-player, close cleanly
      if (isMinimized) {
        closeStream();
        onCloseProp?.();
        return;
      }

      setMinimized(false);

      const currentStream = streamRef.current || stream;
      const currentHost = hostRef.current || host || (currentStream?.hostId as any) || (currentStream as any)?.host;

      // If live has a custom cover picture, use it. Otherwise, use host's profile avatar.
      const rawCover = currentStream?.cover && currentStream.cover.trim() !== '' ? currentStream.cover : '';
      const rawAvatar = currentHost?.avatar || userRef.current?.avatar;
      const titlePicture = rawCover ? getMediaUrl(rawCover) : '';
      const profilePicture = rawAvatar ? getMediaUrl(rawAvatar) : '';

      const recap = {
        duration: formatRecapDuration(elapsedRef.current),
        viewers: Math.max(totalViewersRef.current, peakViewersRef.current, currentStream?.viewerCount || 0, 1),
        likes: likeCount,
        hostName: currentHost?.nickname || 'Streamer',
        hostAvatar: profilePicture || undefined,
        image: titlePicture || undefined,
        streamTitle: currentStream?.title,
        isHost: false,
      };

      setStreamEndedRecap(recap);
    };
    const onLike = (data?: any) => {
      // 1 user gives love repeatedly -> counted only 1 time per user
      if (typeof data?.totalLikes === 'number') {
        setLikeCount(data.totalLikes);
      } else if (data?.isCounted !== false) {
        setLikeCount((c) => c + 1);
      }

      // Only show top popup notification on the first counted like
      if (data?.isCounted !== false) {
        const currentUser = userRef.current;
        const isSelf = Boolean(
          currentUser && (
            (data?.userId && (currentUser._id === data.userId || (currentUser as any).id === data.userId)) ||
            (data?.nickname && currentUser.nickname === data.nickname)
          )
        );

        const senderName = isSelf ? 'You' : (data?.nickname || 'Someone');
        const avatar = data?.avatar || (isSelf ? currentUser?.avatar : undefined);

        const notifId = `like-${Date.now()}-${Math.random()}`;
        setNotifications((prev) => [
          ...prev.slice(-3),
          {
            id: notifId,
            kind: 'like',
            text: `${senderName} sent love ❤️`,
            avatar,
            durationMs: 3500,
          },
        ]);
        setTimeout(() => {
          setNotifications((prev) => prev.filter((n) => n.id !== notifId));
        }, 3500);
      }
    };

    const onLikeCount = (data?: any) => {
      if (typeof data?.count === 'number') {
        setLikeCount(data.count);
      }
    };
    const onGiftNotif = (notif: any) => {
      // In-room toast when direct personal notification arrives
      if (notif?.type === 'gift') {
        const msg = notif.message || 'You received a gift!';
        setNotifications((prev) => {
          // Avoid duplicate banner if onGift already displayed it
          const exists = prev.some((p) => p.text.includes(msg) || msg.includes(p.text));
          if (exists) return prev;
          const notifId = `${Date.now()}-${Math.random()}`;
          setTimeout(() => {
            setNotifications((curr) => curr.filter((n) => n.id !== notifId));
          }, 5000);
          return [
            ...prev.slice(-4),
            { id: notifId, kind: 'gift', text: msg, avatar: notif.data?.senderAvatar },
          ];
        });
      }
    };

    const onViewerJoined = (msg: any) => {
      const joinKey = String(msg?.userId || msg?.nickname || '');
      const now = Date.now();
      const lastJoin = recentJoinsRef.current.get(joinKey) || 0;
      if (now - lastJoin < 3500) {
        // Prevent duplicate join message within 3.5 seconds
        return;
      }
      recentJoinsRef.current.set(joinKey, now);

      totalViewersRef.current += 1;
      const entryLevel = Math.max(Number(msg?.level || 0), Number(msg?.wealthLevel || 0), Number(msg?.liveLevel || 0));
      if (msg?.nickname && (entryLevel >= 10 || msg?.isVip || msg?.noble?.type)) {
        const entryId = `entry-${joinKey}-${now}`;
        setLevelEntry({
          id: entryId,
          nickname: msg.nickname,
          avatar: msg.avatar,
          level: Math.max(entryLevel, 10),
        });
        setTimeout(() => {
          setLevelEntry((curr) => (curr?.id === entryId ? null : curr));
        }, 4000);
      }
      if (msg?.nickname) {
        const joinId = `join-${joinKey}-${now}-${Math.random()}`;
        setChatMessages((prev) => [
          ...prev,
          {
            id: joinId,
            userId: msg.userId || '',
            nickname: msg.nickname,
            avatar: msg.avatar || '',
            level: msg.level || 1,
            wealthLevel: msg.wealthLevel || msg.level || 1,
            liveLevel: msg.liveLevel || msg.level || 1,
            message: '',
            kind: 'join',
          } as RoomMessage,
        ]);

        // Auto remove joining message after 3 seconds
        setTimeout(() => {
          setChatMessages((prev) => prev.filter((m) => m.id !== joinId));
        }, 3000);
      }
      if (typeof msg?.viewerCount === 'number') {
        peakViewersRef.current = Math.max(peakViewersRef.current, msg.viewerCount);
        setStream((prev) => (prev ? { ...prev, viewerCount: Math.max(0, msg.viewerCount) } : prev));
      } else {
        const nextCount = (stream?.viewerCount || 0) + 1;
        peakViewersRef.current = Math.max(peakViewersRef.current, nextCount);
        setStream((prev) => (prev ? { ...prev, viewerCount: nextCount } : prev));
      }
    };
    const onViewerLeft = (msg: any) => {
      setStream((prev) => {
        if (!prev) return prev;
        const nextCount =
          typeof msg?.viewerCount === 'number'
            ? Math.max(0, msg.viewerCount)
            : Math.max(0, (prev.viewerCount || 0) - 1);
        const nextLeft =
          typeof msg?.usersLeft === 'number'
            ? Math.max(0, msg.usersLeft)
            : Number((prev as any).usersLeft || 0) + 1;
        return { ...prev, viewerCount: nextCount, usersLeft: nextLeft };
      });
    };
    const onViewerCount = (msg: any) => {
      if (typeof msg?.count === 'number') {
        peakViewersRef.current = Math.max(peakViewersRef.current, msg.count);
        totalViewersRef.current = Math.max(totalViewersRef.current, msg.count);
        setStream((prev) =>
          prev
            ? {
                ...prev,
                viewerCount: Math.max(0, msg.count),
                ...(typeof msg?.usersLeft === 'number'
                  ? { usersLeft: Math.max(0, msg.usersLeft) }
                  : {}),
              }
            : prev
        );
      }
    };

    const onTopGifters = (data: any) => {
      if (data?.topGifters && Array.isArray(data.topGifters)) {
        const streamHostId = getCleanHostId(streamRef.current, hostRef.current, userRef.current, isHostRef.current);
        const hostNick = (getCleanHostNickname(streamRef.current, hostRef.current, userRef.current, isHostRef.current) || '').trim().toLowerCase();
        const myId = userRef.current?._id ? String(userRef.current._id) : '';
        const myNick = (userRef.current?.nickname || '').trim().toLowerCase();

        const filtered = data.topGifters.filter(
          (g: any) => {
            const gId = String(g.userId || '');
            const gNick = (g.nickname || '').trim().toLowerCase();
            if (streamHostId && gId === streamHostId) return false;
            if (hostNick && (gNick === hostNick || gNick.includes(hostNick) || hostNick.includes(gNick))) return false;
            if (isHostRef.current) {
              if (myId && gId === myId) return false;
              if (myNick && (gNick === myNick || gNick.includes(myNick) || myNick.includes(gNick))) return false;
            }
            return true;
          }
        );
        setTopGifters(filtered.map((g: any) => ({ ...g, totalGifts: Math.round((g.totalGifts || 0) * 0.7) })));
      }
    };
    const onSpeakersUpdate = (data: any) => {
      if (data?.speakers && Array.isArray(data.speakers)) {
        const streamHostId = getCleanHostId(streamRef.current, hostRef.current, userRef.current, isHostRef.current);
        const hostNick = (getCleanHostNickname(streamRef.current, hostRef.current, userRef.current, isHostRef.current) || '').trim().toLowerCase();
        const myId = userRef.current?._id ? String(userRef.current._id) : '';
        const myNick = (userRef.current?.nickname || '').trim().toLowerCase();
        const filtered = data.speakers.filter(
          (s: any) => {
            const sId = String(s.userId || '');
            const sNick = (s.nickname || '').trim().toLowerCase();
            if (streamHostId && sId === streamHostId) return false;
            if (hostNick && (sNick === hostNick || sNick.includes(hostNick) || hostNick.includes(sNick))) return false;
            if (isHostRef.current) {
              if (myId && sId === myId) return false;
              if (myNick && (sNick === myNick || sNick.includes(myNick) || myNick.includes(sNick))) return false;
            }
            return true;
          }
        );
        setSpeakers(filtered);
        const meAsSpeaker = filtered.find((s: any) => String(s.userId) === myId);
        if (meAsSpeaker) {
          setIsSpeaker(true);
          setMicRequestPending(false);
          setCameraApproved(Boolean(meAsSpeaker.cameraApproved));
          if (!meAsSpeaker.cameraApproved && cameraOnRef.current && !isHostRef.current) {
            toggleCamera(false).catch(() => {});
          }
          // Only mute if the host explicitly muted this speaker in room controls
          if (meAsSpeaker.isMuted && micOnRef.current) {
            toggleMic(false).catch(() => {});
          }
        } else if (!isHostRef.current) {
          setIsSpeaker(false);
          setCameraApproved(false);
          setCameraRequestPending(false);
          if (micOnRef.current) {
            toggleMic(false).catch(() => {});
          }
          if (cameraOnRef.current) {
            toggleCamera(false).catch(() => {});
          }
        }
      }
    };
    const onMicRequested = (data: any) => {
      if (isHostRef.current && data?.requester) {
        setPendingMicRequester(data.requester);
      }
    };
    const onMicResponse = (data: any) => {
      const myId = String(userRef.current?._id || (userRef.current as any)?.id || '');
      const targetUserId = data?.requesterUserId || data?.requesterId;
      // If scoped to a specific user, ensure it is meant for this user
      if (targetUserId && myId && String(targetUserId) !== myId) {
        return;
      }
      setMicRequestPending(false);
      if (data?.approved || data?.accepted) {
        setIsSpeaker(true);
        showToast(data.message || 'The host accepted your speak request!', 'success');
        toggleMic(true).catch((err) => {
          console.warn('[LiveStream] toggleMic error on accept:', err);
        });
      } else {
        setIsSpeaker(false);
        showToast(data.message || 'The host declined your speak request.', 'info');
      }
    };
    const onMicKicked = (data: any) => {
      setIsSpeaker(false);
      setCameraApproved(false);
      setCameraRequestPending(false);
      toggleMic(false).catch(() => {});
      toggleCamera(false).catch(() => {});
      showToast(data.message || 'You left the microphone.', 'info');
    };
    const onCameraRequested = (data: any) => {
      if (isHostRef.current && data?.requester) {
        setPendingCameraRequester(data.requester);
      }
    };
    const onCameraResponse = (data: any) => {
      const myId = String(userRef.current?._id || (userRef.current as any)?.id || '');
      const targetUserId = data?.requesterUserId || data?.requesterId;
      if (targetUserId && myId && String(targetUserId) !== myId) {
        return;
      }
      setCameraRequestPending(false);
      if (data?.approved || data?.accepted) {
        setCameraApproved(true);
        showToast(data.message || 'The host approved your camera request!', 'success');
        const seatId = myId ? `speaker-video-local-${myId}` : undefined;
        toggleCamera(true, seatId).then((ok) => {
          if (socket && id && ok) {
            socket.emit('stream:camera:toggle', {
              streamId: id,
              cameraOn: true,
              agoraUid: agoraUidRef.current,
            });
          }
        }).catch(() => {});
      } else {
        setCameraApproved(false);
        showToast(data.message || 'The host declined your camera request.', 'info');
      }
    };
    const onForceCameraToggle = (data: any) => {
      const myId = String(userRef.current?._id || (userRef.current as any)?.id || '');
      if (data?.targetUserId && myId && String(data.targetUserId) !== myId) {
        return;
      }
      if (!data?.cameraOn) {
        toggleCamera(false).catch(() => {});
        showToast('The host turned off your camera.', 'info');
      }
    };
    const onForceMute = (data: any) => {
      const myId = String(userRef.current?._id || (userRef.current as any)?.id || '');
      if (data?.targetUserId && myId && String(data.targetUserId) !== myId) {
        return;
      }
      if (data?.isMuted) {
        toggleMic(false).catch(() => {});
        showToast('The host muted your microphone.', 'info');
      } else {
        toggleMic(true).catch(() => {});
        showToast('The host unmuted your microphone.', 'success');
      }
    };

    const onGlobalLevelUp = (payload: any) => {
      const notifId = payload.id || `lvlup-${Date.now()}-${Math.random()}`;
      setNotifications((prev) => [
        ...prev.slice(-3),
        {
          id: notifId,
          kind: 'reward',
          text: payload.text || `${payload.nickname} reached Level ${payload.level}!`,
          avatar: payload.avatar,
          durationMs: 7000,
        },
      ]);
      setTimeout(() => {
        setNotifications((prev) => prev.filter((n) => n.id !== notifId));
      }, 7000);
    };

    socket.on('stream:chat-received', onChat);
    socket.on('stream:gift-received', onGift);
    socket.on('global_level_up', onGlobalLevelUp);
    socket.on('stream:ended', onEnded);
    socket.on('stream:like-received', onLike);
    socket.on('stream:like-count', onLikeCount);
    socket.on('notification:new', onGiftNotif);
    socket.on('stream:viewer-joined', onViewerJoined);
    socket.on('stream:viewer-left', onViewerLeft);
    socket.on('stream:viewer-count', onViewerCount);

    const onReward = (payload: any) => {
      const senderName = payload.senderName || 'Host';
      const receiverName = payload.receiverName || 'Audience';
      const amount = Number(payload.amount) || 0;

      // 1. Top banner notification: Gifted from host to [UserName]
      const notifId = `reward-${Date.now()}-${Math.random()}`;
      setNotifications((prev) => [
        ...prev.slice(-3),
        {
          id: notifId,
          kind: 'reward',
          text: `Gifted from host to ${receiverName}`,
          avatar: payload.senderAvatar,
          durationMs: 6000,
        },
      ]);
      setTimeout(() => {
        setNotifications((prev) => prev.filter((n) => n.id !== notifId));
      }, 6000);

      // 2. Center floating window: only float for the recipient user who received it!
      const isRecipient = Boolean(
        userRef.current && (
          (payload.receiverId && String(userRef.current._id) === String(payload.receiverId)) ||
          (payload.receiverName && userRef.current.nickname === payload.receiverName)
        )
      );
      if (isRecipient) {
        triggerGifts('💎', `Host gift to ${receiverName}`, 6);
      }

      // 3. Animated 3D colorful pop-up modal with glowing diamond & sound chime (audience only, not host)
      if (!isHostRef.current) {
        setGiftBurst({
          id: `burst-reward-${Date.now()}-${Math.random()}`,
          nickname: senderName,
          receiverName: receiverName,
          receiverId: payload.receiverId,
          userId: payload.senderId,
          isFromHost: true,
          count: amount,
          currency: 'diamond',
          gift: {
            _id: 'diamond-reward',
            name: `${amount.toLocaleString()} Diamonds Reward`,
            icon: '💎',
            priceDiamonds: amount,
          } as any,
        });

        if (burstTimer.current) clearTimeout(burstTimer.current);
        burstTimer.current = setTimeout(() => setGiftBurst(null), 5500);
      }

      // Append celebratory message to chat
      const rewardMsgId = `reward-${Date.now()}-${Math.random()}`;
      setChatMessages((prev) => [
        ...prev,
        {
          id: rewardMsgId,
          userId: payload.senderId || '',
          nickname: senderName,
          avatar: payload.senderAvatar || '',
          level: 1,
          wealthLevel: 1,
          liveLevel: 1,
          message: `🎁 Gifted ${amount.toLocaleString()} diamonds to ${receiverName}!`,
          isGift: true,
        } as RoomMessage,
      ]);
      // Auto-remove reward notification after 5 seconds
      setTimeout(() => {
        setChatMessages((prev) => prev.filter((m) => m.id !== rewardMsgId));
      }, 5000);
    };
    socket.on('stream:reward-received', onReward);
    const onSocketDisconnect = (reason: string) => {
      if (reason === 'io client disconnect') return;
      handleNetworkLost();
    };
    const onSocketConnect = () => {
      handleNetworkRecover();
    };

    socket.on('disconnect', onSocketDisconnect);
    socket.on('connect', onSocketConnect);
    socket.on('stream:top-gifters', onTopGifters);
    socket.on('stream:speakers-update', onSpeakersUpdate);
    socket.on('stream:mic:requested', onMicRequested);
    socket.on('stream:mic:response', onMicResponse);
    const onMicInvited = (data: any) => {
      if (data && data.streamId === id && !isHostRef.current) {
        setPendingMicInvite(data);
      }
    };
    const onMicInviteSent = (data: any) => {
      if (data && data.streamId === id) {
        showToast('Call invitation sent!', 'success');
      }
    };
    const onMicInviteDeclined = (data: any) => {
      if (data && data.streamId === id && isHostRef.current) {
        showToast(`${data.nickname || 'User'} declined your call invite.`, 'info');
      }
    };

    socket.on('stream:mic:kicked', onMicKicked);
    socket.on('stream:mic:force-mute', onForceMute);
    socket.on('stream:camera:requested', onCameraRequested);
    socket.on('stream:camera:response', onCameraResponse);
    socket.on('stream:camera:force-toggle', onForceCameraToggle);
    socket.on('stream:mic:invited', onMicInvited);
    socket.on('live:mic_invite', onMicInvited);
    socket.on('stream:mic:invite-sent', onMicInviteSent);
    socket.on('stream:mic:invite-declined', onMicInviteDeclined);

    // PK Battle socket events
    const onPkInvite = (data: any) => {
      setPendingPkInvite(data);
    };

    const onPkStart = (data: any) => {
      setPendingPkInvite(null);
      setPkBattle(data);
      showToast('PK Battle Started! ⚔️', 'success');
    };

    const onPkScore = (data: any) => {
      setPkBattle((prev: any) => {
        if (!prev) return prev;
        const newScoreA = Math.max(prev.scoreA || 0, Number(data.scoreA) || 0);
        const newScoreB = Math.max(prev.scoreB || 0, Number(data.scoreB) || 0);
        return {
          ...prev,
          scoreA: newScoreA,
          scoreB: newScoreB,
          hostA: { ...prev.hostA, score: newScoreA },
          hostB: { ...prev.hostB, score: newScoreB },
          recentGifts: [...(prev.recentGifts || []), data.recentGift].filter(Boolean).slice(-8),
        };
      });
    };

    const onPkEnd = (data: any) => {
      const isForfeit = Boolean(data.forfeit);
      const winnerName = data.winnerNickname || (data.winnerSide === 'A' ? 'Host A' : data.winnerSide === 'B' ? 'Host B' : 'Draw');
      if (isForfeit) {
        showToast(
          `${data.forfeitedNickname || 'Opponent'} left the PK battle! ${winnerName} won (+300 bonus points)! 🏆`,
          'info'
        );
      } else {
        showToast(
          data.winnerSide === 'tie' || data.winnerSide === 'draw'
            ? 'PK Battle Ended: It’s a tie!'
            : `PK Battle Ended: ${winnerName} won! 🏆`,
          'info'
        );
      }
      setPkBattle((prev: any) =>
        prev
          ? {
              ...prev,
              isFinished: true,
              winner: data.winnerSide,
              winnerNickname: winnerName,
              forfeit: isForfeit,
              forfeitedBy: data.forfeitedBy,
              forfeitedNickname: data.forfeitedNickname,
              scoreA: typeof data.scoreA === 'number' ? data.scoreA : prev.scoreA,
              scoreB: typeof data.scoreB === 'number' ? data.scoreB : prev.scoreB,
              bonusPoints: data.bonusPoints || (isForfeit ? 300 : 0),
            }
          : null
      );
    };

    const onPkLobbyUpdated = (data: any) => {
      if (!data?.battleId) return;
      setPkBattle((prev: any) => {
        if (!prev || String(prev.battleId) !== String(data.battleId)) return prev;
        return {
          ...prev,
          pkMode: data.pkMode || prev.pkMode,
          maxParticipants: data.maxParticipants || prev.maxParticipants,
          filledSlots: data.filledSlots ?? prev.filledSlots,
          totalSlots: data.totalSlots ?? prev.totalSlots,
          participants: Array.isArray(data.participants) ? data.participants : prev.participants,
          pendingInvitees: Array.isArray(data.pendingInvitees) ? data.pendingInvitees : prev.pendingInvitees,
        };
      });
    };

    socket.on('pk:live:invite', onPkInvite);
    socket.on('pk:live:start', onPkStart);
    socket.on('pk:lobby_updated', onPkLobbyUpdated);
    socket.on('pk:live:score', onPkScore);
    socket.on('pk:live:end', onPkEnd);

    return () => {
      leaveRoom(`stream:${id}`);
      socket.off('disconnect', onSocketDisconnect);
      socket.off('connect', onSocketConnect);
      socket.off('stream:chat-received', onChat);
      socket.off('stream:gift-received', onGift);
      socket.off('global_level_up', onGlobalLevelUp);
      socket.off('stream:ended', onEnded);
      socket.off('stream:like-received', onLike);
      socket.off('stream:like-count', onLikeCount);
      socket.off('notification:new', onGiftNotif);
      socket.off('stream:viewer-joined', onViewerJoined);
      socket.off('stream:viewer-left', onViewerLeft);
      socket.off('stream:viewer-count', onViewerCount);
      socket.off('stream:reward-received', onReward);
      socket.off('stream:top-gifters', onTopGifters);
      socket.off('stream:speakers-update', onSpeakersUpdate);
      socket.off('stream:mic:requested', onMicRequested);
      socket.off('stream:mic:response', onMicResponse);
      socket.off('stream:mic:kicked', onMicKicked);
      socket.off('stream:mic:force-mute', onForceMute);
      socket.off('stream:camera:requested', onCameraRequested);
      socket.off('stream:camera:response', onCameraResponse);
      socket.off('stream:camera:force-toggle', onForceCameraToggle);
      socket.off('stream:mic:invited', onMicInvited);
      socket.off('live:mic_invite', onMicInvited);
      socket.off('stream:mic:invite-sent', onMicInviteSent);
      socket.off('stream:mic:invite-declined', onMicInviteDeclined);
      socket.off('pk:live:invite', onPkInvite);
      socket.off('pk:live:start', onPkStart);
      socket.off('pk:lobby_updated', onPkLobbyUpdated);
      socket.off('pk:live:score', onPkScore);
      socket.off('pk:live:end', onPkEnd);
    };
  }, [socket, id]);

  const handleLike = useCallback(() => {
    const currentUser = userRef.current;
    if (socket && id) {
      socket.emit('stream:like', {
        streamId: id,
        nickname: currentUser?.nickname,
        avatar: currentUser?.avatar,
      });
    }
    if (!hasLikedRef.current) {
      hasLikedRef.current = true;
      gamesApi.recordProgress('likes', 1).catch(() => {});
    }
  }, [socket, id]);

  const handleChat = useCallback((message: string, mentions?: string[]) => {
    if (!socket || !id) return;
    socket.emit('stream:chat', { streamId: id, message, mentions });
    gamesApi.recordProgress('chat_sent', 1).catch(() => {});
    // Optimistic local echo so the sender sees their own message immediately
    const currentUser = userRef.current;
    if (currentUser) {
      setChatMessages((prev) => [
        ...prev,
        {
          userId: currentUser._id,
          nickname: currentUser.nickname,
          avatar: currentUser.avatar,
          message,
          mentions,
          createdAt: new Date().toISOString(),
        } as any,
      ]);
    }
  }, [socket, id]);

  const handleRequestMic = useCallback(() => {
    if (!socket || !id) return;
    setMicRequestPending(true);
    socket.emit('stream:mic:request', { streamId: id, agoraUid: agoraUidRef.current });
    showToast('Mic request sent to the host', 'info');
  }, [socket, id, showToast]);

  const handleAcceptMicRequest = useCallback((requester: MicRequester) => {
    if (!socket || !id) return;
    socket.emit('stream:mic:respond', {
      streamId: id,
      requesterUserId: requester.userId,
      requesterId: requester.userId,
      approved: true,
      approve: true,
    });
    setPendingMicRequester(null);
    showToast(`Accepted mic request from ${requester.nickname}`, 'success');
  }, [socket, id, showToast]);

  const handleDeclineMicRequest = useCallback((requester: MicRequester) => {
    if (!socket || !id) return;
    socket.emit('stream:mic:respond', {
      streamId: id,
      requesterUserId: requester.userId,
      requesterId: requester.userId,
      approved: false,
      approve: false,
    });
    setPendingMicRequester(null);
    showToast(`Declined mic request from ${requester.nickname}`, 'info');
  }, [socket, id, showToast]);

  const handleMuteSpeaker = useCallback((targetUserId: string, targetMuted: boolean) => {
    if (!socket || !id) return;
    if (userRef.current && targetUserId === userRef.current._id) {
      toggleMic(!targetMuted).catch(() => {});
    }
    socket.emit('stream:mic:toggle', { streamId: id, targetUserId, isMuted: targetMuted });
    showToast(targetMuted ? 'Microphone muted' : 'Microphone unmuted', 'info');
  }, [socket, id, toggleMic, showToast]);

  const handleKickSpeaker = useCallback((targetUserId: string) => {
    if (!socket || !id || !isHostRef.current) return;
    socket.emit('stream:mic:kick', { streamId: id, targetUserId });
    showToast('Removed speaker from microphone', 'info');
  }, [socket, id, showToast]);

  const handleToggleMic = useCallback(async () => {
    const nextState = !micOn;
    const ok = await toggleMic(nextState);
    if (socket && id && (isSpeaker || isHost)) {
      socket.emit('stream:mic:toggle', { streamId: id, isMuted: !nextState });
    }
    showToast(nextState ? 'Microphone unmuted' : 'Microphone muted', 'info');
  }, [micOn, toggleMic, socket, id, isSpeaker, isHost, showToast]);

  const handleRequestCamera = useCallback(() => {
    if (!socket || !id || !isSpeaker || isHost) return;
    setCameraRequestPending(true);
    socket.emit('stream:camera:request', { streamId: id, agoraUid: agoraUidRef.current });
    showToast('Camera request sent to the host', 'info');
  }, [socket, id, isSpeaker, isHost, showToast]);

  const handleAcceptCameraRequest = useCallback((requester: MicRequester) => {
    if (!socket || !id) return;
    socket.emit('stream:camera:respond', {
      streamId: id,
      requesterUserId: requester.userId,
      requesterId: requester.userId,
      approved: true,
      approve: true,
    });
    setPendingCameraRequester(null);
    showToast(`Approved camera request from ${requester.nickname}`, 'success');
  }, [socket, id, showToast]);

  const handleDeclineCameraRequest = useCallback((requester: MicRequester) => {
    if (!socket || !id) return;
    socket.emit('stream:camera:respond', {
      streamId: id,
      requesterUserId: requester.userId,
      requesterId: requester.userId,
      approved: false,
      approve: false,
    });
    setPendingCameraRequester(null);
    showToast(`Declined camera request from ${requester.nickname}`, 'info');
  }, [socket, id, showToast]);

  const handleToggleCamera = useCallback(async () => {
    const nextState = !cameraOn;
    const myId = userRef.current?._id ? String(userRef.current._id) : '';
    if (!isHost) {
      if (!isSpeaker) return;
      if (nextState && !cameraApproved) {
        handleRequestCamera();
        return;
      }
      const seatId = myId ? `speaker-video-local-${myId}` : undefined;
      const ok = await toggleCamera(nextState, seatId);
      if (socket && id) {
        socket.emit('stream:camera:toggle', {
          streamId: id,
          cameraOn: nextState ? ok : false,
          agoraUid: agoraUidRef.current,
        });
      }
      showToast(nextState ? 'Camera turned on' : 'Camera turned off', 'info');
      return;
    }
    await toggleCamera(nextState, 'agora-video-area');
  }, [cameraOn, isHost, isSpeaker, cameraApproved, handleRequestCamera, toggleCamera, socket, id, showToast]);

  const handleToggleSpeakerCamera = useCallback((targetUserId: string, targetCameraOn: boolean) => {
    if (!socket || !id || !isHostRef.current) return;
    socket.emit('stream:camera:toggle', { streamId: id, targetUserId, cameraOn: targetCameraOn });
    showToast(targetCameraOn ? 'Speaker camera enabled' : 'Turned off speaker camera', 'info');
  }, [socket, id, showToast]);

  const handleOpenGiftToUser = useCallback((targetUserId: string) => {
    setCustomGiftReceiverId(targetUserId);
    setShowGift(true);
  }, []);

  const handleSendGift = async (
    gift: GiftType,
    quantity: number,
    meta?: { idempotencyKey?: string; comboCount?: number; roomType?: 'live' | 'party' | 'pk' | 'other'; roomId?: string; pkBattleId?: string }
  ) => {
    const receiverId = customGiftReceiverId || giftReceiverId;
    if (!receiverId) {
      showToast('Recipient unavailable', 'error');
      return;
    }
    if (user && receiverId === user._id) {
      showToast('You cannot send a gift to yourself', 'error');
      return;
    }
    const costDiamonds = (gift.priceDiamonds || 0) * quantity;
    const currentDiamonds = userRef.current?.diamonds ?? 0;
    if (currentDiamonds < costDiamonds) {
      showToast('Insufficient diamonds', 'error');
      return;
    }

    // Optimistic balance deduction (0ms perceived delay)
    updateUser({ diamonds: Math.max(0, currentDiamonds - costDiamonds) });

    const currentUser = userRef.current;
    const streamHostId = getCleanHostId(streamRef.current, hostRef.current, currentUser, isHostRef.current);
    const hostNick = (getCleanHostNickname(streamRef.current, hostRef.current, currentUser, isHostRef.current) || '').trim().toLowerCase();
    const myId = currentUser?._id ? String(currentUser._id) : '';
    const myNick = (currentUser?.nickname || '').trim().toLowerCase();
    const isHostSender = Boolean(
      isHostRef.current ||
      (streamHostId && myId && streamHostId === myId) ||
      (hostNick && myNick && (hostNick === myNick || hostNick.includes(myNick) || myNick.includes(hostNick)))
    );
    const isHostToUserGift = Boolean(isHostSender && receiverId);

    if (socket && id) {
      socket.emit('stream:gift', {
        streamId: id,
        gift,
        count: quantity,
        receiverId,
        isFromHost: isHostSender,
        senderId: currentUser?._id,
        senderNickname: currentUser?.nickname,
        clientGiftId: meta?.idempotencyKey,
      });
    }
    gamesApi.recordProgress('gift_sent', quantity).catch(() => {});

    // Optimistic local gift message for the sender ONLY if NOT a host-to-user gift
    if (currentUser && !isHostToUserGift) {
      const selfGiftId = `gift-self-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setChatMessages((prev) => [
        ...prev,
        {
          id: selfGiftId,
          userId: currentUser._id,
          nickname: currentUser.nickname,
          avatar: currentUser.avatar,
          message: `Sent ${quantity > 1 ? `${quantity}x ` : ''}${gift.name}!`,
          isGift: true,
          gift,
          count: quantity,
        },
      ]);
      setTimeout(() => {
        setChatMessages((prev) => prev.filter((m) => m.id !== selfGiftId));
      }, 5000);
    }

    // Trigger pop-up animation and floating gifts for the sender ONLY if NOT the Host
    if (!isHostSender) {
      setGiftBurst({
        id: `${Date.now()}-${Math.random()}`,
        gift,
        count: quantity,
        nickname: currentUser?.nickname || 'You',
        receiverId,
        userId: currentUser?._id,
        isFromHost: isHostSender,
      });
      if (burstTimer.current) clearTimeout(burstTimer.current);
      burstTimer.current = setTimeout(() => setGiftBurst(null), 5000);

      triggerGifts(gift.icon || (gift as any).animation || '🎁', gift.name, Math.min(quantity, 6));
    }

    // Persist and sync authoritative balance in the background
    return giftsApi
      .send(receiverId, gift._id, quantity, 'live', {
        idempotencyKey: meta?.idempotencyKey,
        comboCount: meta?.comboCount,
        roomType: pkBattle ? 'pk' : 'live',
        roomId: id,
        pkBattleId: pkBattle?.battleId,
      })
      .then(({ data }) => {
        if (data.success) {
          const d = data.data || {};
          const patch: Record<string, any> = {};
          if (d.senderCoins != null) {
            patch.coins = d.senderCoins;
            patch.diamonds = d.senderDiamonds ?? userRef.current?.diamonds;
          } else if (d.senderBalance != null) {
            patch.coins = d.senderBalance;
          }
          if (d.senderWealthLevel != null) patch.wealthLevel = d.senderWealthLevel;
          if (d.senderWealthExp != null) patch.wealthExp = d.senderWealthExp;
          if (d.senderLevel != null) patch.level = d.senderLevel;
          if (Object.keys(patch).length > 0) {
            updateUser(patch);
          }
          return d;
        }
        return undefined;
      })
      .catch((err: any) => {
        const latestDiamonds = userRef.current?.diamonds ?? 0;
        updateUser({ diamonds: latestDiamonds + costDiamonds });
        showToast(err?.response?.data?.error || 'Failed to send gift', 'error');
      });
  };

  // End/Leave request handlers (show confirmation dialogs)

  const confirmLeaveStream = useCallback(() => {
    setShowLeaveConfirm(false);
    isClosingRef.current = true;
    setIsClosing(true);
    navigatingAwayRef.current = true;
    endedRef.current = true;
    if (networkTimerRef.current) {
      clearTimeout(networkTimerRef.current);
      networkTimerRef.current = undefined;
    }
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = undefined;
    }
    setIsReconnecting(false);
    setStreamEndedRecap(null);
    closeStream();
    onCloseProp?.();
    if (id) fireEnd();
    navigate('/', { replace: true });
  }, [id, fireEnd, navigate, closeStream, onCloseProp]);

  const confirmEndStream = useCallback(async () => {
    setShowEndConfirm(false);
    endedRef.current = true;
    if (networkTimerRef.current) {
      clearTimeout(networkTimerRef.current);
      networkTimerRef.current = undefined;
    }
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = undefined;
    }
    setIsReconnecting(false);

    const currentStream = streamRef.current || stream;
    const currentHost = hostRef.current || host || user;

    const rawCover = currentStream?.cover && currentStream.cover.trim() !== '' ? currentStream.cover : '';
    const rawAvatar = currentHost?.avatar || user?.avatar;
    const titlePicture = rawCover ? getMediaUrl(rawCover) : '';
    const profilePicture = rawAvatar ? getMediaUrl(rawAvatar) : '';

    const recap = {
      duration: formatRecapDuration(elapsedRef.current),
      viewers: Math.max(totalViewersRef.current, peakViewersRef.current, currentStream?.viewerCount || 0, 1),
      likes: likeCount,
      hostName: currentHost?.nickname || user?.nickname || 'Streamer',
      hostAvatar: profilePicture || undefined,
      image: titlePicture || undefined,
      streamTitle: currentStream?.title,
      isHost: true,
    };

    // If host was minimized, close player immediately
    if (isMinimized) {
      isClosingRef.current = true;
      setIsClosing(true);
      closeStream();
      onCloseProp?.();
    } else {
      setMinimized(false);
      // Set recap IMMEDIATELY so no connecting / skeleton screen flashes!
      setStreamEndedRecap(recap);
    }

    // Clean up Agora and session safely in background
    try {
      if (timerRef.current) clearInterval(timerRef.current);
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      await leaveChannel();
    } catch (e) {
      console.warn('[LiveStream] leaveChannel error:', e);
    }

    try {
      if (id) {
        await streamsApi.endStream(id);
      }
    } catch (e) {
      console.warn('[LiveStream] endStream API error:', e);
    }

    try {
      if (socket && id) {
        socket.emit('stream:ended', { streamId: id });
        socket.emit('stream:leave', { streamId: id });
      }
    } catch (e) {
      console.warn('[LiveStream] socket end error:', e);
    }
  }, [id, leaveChannel, socket, likeCount, stream, host, user, isMinimized, setMinimized, closeStream, onCloseProp]);

  const requestEndStream = useCallback(() => {
    if (isMinimized) {
      confirmEndStream();
      return;
    }
    setShowEndConfirm(true);
  }, [isMinimized, confirmEndStream]);

  const requestLeaveStream = useCallback(() => {
    if (isMinimized) {
      confirmLeaveStream();
      return;
    }
    setShowLeaveConfirm(true);
  }, [isMinimized, confirmLeaveStream]);

  const handleMinimize = useCallback(() => {
    if (onMinimizeProp) {
      onMinimizeProp();
    } else {
      setMinimized(true);
      if (window.history.state && window.history.state.idx > 0) {
        navigate(-1);
      } else {
        navigate('/', { replace: true });
      }
    }
  }, [onMinimizeProp, setMinimized, navigate]);

  const handleMaximize = useCallback(() => {
    window.scrollTo(0, 0);
    document.body.scrollTop = 0;
    document.documentElement.scrollTop = 0;
    if (onMaximizeProp) {
      onMaximizeProp();
    } else {
      setMinimized(false);
      if (id) navigate(`/live/${id}`);
    }
  }, [onMaximizeProp, setMinimized, id, navigate]);

  // Lock body overflow when full-screen live stream is active to prevent scroll offsets
  useEffect(() => {
    if (!isMinimized) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [isMinimized]);

  // Robust receiver id for gifts: populated hostId → raw string hostId → host fallback.
  const giftReceiverId =
    (typeof stream?.hostId === 'object' && stream.hostId ? stream.hostId._id : null) ||
    (typeof stream?.hostId === 'string' ? stream.hostId : null) ||
    host?._id ||
    '';

  const activeGiftReceiverId = customGiftReceiverId || giftReceiverId;
  const giftRecipient: GiftRecipientInfo | undefined = (() => {
    const targetId = activeGiftReceiverId ? String(activeGiftReceiverId) : '';
    if (pkBattle && targetId) {
      const hostAId = String(pkBattle.hostA?.userId || pkBattle.hostA?._id || '');
      const hostBId = String(pkBattle.hostB?.userId || pkBattle.hostB?._id || '');
      if (hostAId && hostAId === targetId) {
        return {
          nickname: pkBattle.hostA?.nickname || host?.nickname || 'Host',
          avatar: pkBattle.hostA?.avatar || host?.avatar,
          isHost: true,
        };
      }
      if (hostBId && hostBId === targetId) {
        return {
          nickname: pkBattle.hostB?.nickname || 'Opponent',
          avatar: pkBattle.hostB?.avatar,
          isHost: true,
        };
      }
    }
    if (targetId) {
      const matchedSpeaker = speakers.find((s) => String(s.userId) === targetId);
      if (matchedSpeaker) {
        return {
          nickname: matchedSpeaker.nickname,
          avatar: matchedSpeaker.avatar,
          isHost: targetId === String(giftReceiverId),
        };
      }
      const matchedGifter = topGifters.find((g) => String(g.userId) === targetId);
      if (matchedGifter) {
        return {
          nickname: matchedGifter.nickname,
          avatar: matchedGifter.avatar,
          isHost: targetId === String(giftReceiverId),
        };
      }
    }
    if (host) {
      return {
        nickname: host.nickname,
        avatar: host.avatar,
        isHost: true,
      };
    }
    return undefined;
  })();

  // Follow state — explicit server-synced (never a blind local toggle).
  const hostTargetId = giftReceiverId || null;
  const { following: isFollowing, busy: followBusy, toggle: handleFollowToggle } = useFollow({
    targetUserId: hostTargetId,
  });

  // Host camera enhancements — filters (local preview)
  const { activeFilter, applyFilter } = useVideoFilters();
  const [showFilters, setShowFilters] = useState(false);

  const handleSelectFilter = (id: string) => {
    applyFilter(id);
    setShowFilters(false);
  };

  if (streamEndedRecap) {
    return (
      <StreamEndedRecap
        duration={streamEndedRecap.duration}
        viewers={streamEndedRecap.viewers}
        likes={streamEndedRecap.likes}
        hostName={streamEndedRecap.hostName}
        hostAvatar={streamEndedRecap.hostAvatar}
        image={streamEndedRecap.image}
        streamTitle={streamEndedRecap.streamTitle}
        isHost={streamEndedRecap.isHost}
        onGoHome={() => {
          setIsClosing(true);
          closeStream();
          onCloseProp?.();
          navigate('/', { replace: true });
        }}
      />
    );
  }

  const handleAcceptPkInvite = async (battleId: string) => {
    try {
      socket?.emit('pk:live:invite:respond', { battleId, accept: true });
      setPendingPkInvite(null);
    } catch {
      showToast('Failed to accept PK', 'error');
    }
  };

  const handleDeclinePkInvite = async (battleId: string) => {
    try {
      socket?.emit('pk:live:invite:respond', { battleId, accept: false });
      setPendingPkInvite(null);
    } catch {
      showToast('Failed to decline PK', 'error');
    }
  };

  const handleEndPkBattle = async (battleId: string) => {
    try {
      socket?.emit('pk:live:battle:end', { battleId });
    } catch {}
  };

  const handleQuitPkBattle = (battleId?: string) => {
    const bId = battleId || pkBattle?.battleId;
    if (bId && !pkBattle?.isFinished && isHost) {
      socket?.emit('pk:live:battle:leave', { battleId: bId });
    }
    setPkBattle(null);
  };

  const handleSendPkGift = (targetHostId: string, side: 'left' | 'right') => {
    setCustomGiftReceiverId(targetHostId);
    setShowGift(true);
  };

  const handleRewardAudienceUser = async (targetUserId: string, amount: number, note?: string, targetUserName?: string) => {
    try {
      const points = Math.floor(Number(amount));
      if (!points || points <= 0) {
        throw new Error('Please enter a valid diamond amount');
      }

      if ((userRef.current?.diamonds || 0) < points) {
        throw new Error('Insufficient diamond balance');
      }

      let success = false;
      let newBalance: number | undefined;

      // 1. Try real-time stream socket reward for instant live broadcast and atomic diamond credit
      if (socket && socket.connected && id) {
        try {
          const res: any = await new Promise((resolve) => {
            const timer = setTimeout(() => resolve(null), 3500);
            socket.emit('stream:reward', { streamId: id, receiverId: targetUserId, amount: points, note }, (ack: any) => {
              clearTimeout(timer);
              resolve(ack);
            });
          });
          if (res && res.success) {
            success = true;
            newBalance = res.balance;
          } else if (res && res.error) {
            throw new Error(res.error);
          }
        } catch (sockErr: any) {
          if (sockErr?.message) throw sockErr;
        }
      }

      // 2. Fallback to direct HTTP transfer API endpoint
      if (!success) {
        const res = await transferApi.transfer(targetUserId, points, 'diamond');
        if (res.data?.success) {
          success = true;
          newBalance = res.data.data.balance;
          const recName = targetUserName || 'Audience';
          const notifId = `reward-${Date.now()}-${Math.random()}`;
          setNotifications((prev) => [
            ...prev.slice(-3),
            {
              id: notifId,
              kind: 'reward',
              text: `Gifted from host to ${recName}`,
              avatar: userRef.current?.avatar,
              durationMs: 6000,
            },
          ]);
          // Host gift pop-up should only appear on the audience/recipient side, not on the host's own window

          if (socket && socket.connected && id) {
            socket.emit('stream:chat', {
              streamId: id,
              message: `🎁 Host rewarded ${points.toLocaleString()} diamonds to ${recName}!`,
            });
          }
        } else {
          throw new Error(res.data?.error?.message || 'Failed to reward diamonds');
        }
      }

      if (typeof newBalance === 'number') {
        updateUser({ diamonds: newBalance });
      } else if (userRef.current?.diamonds !== undefined) {
        updateUser({ diamonds: Math.max(0, userRef.current.diamonds - points) });
      }

      showToast(`Rewarded ${points.toLocaleString()} diamonds to viewer!`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to reward user', 'error');
      throw err;
    }
  };

  // Prevent rendering LiveRoom / skeleton when closing or navigating away
  if (isClosing || navigatingAwayRef.current || (endedRef.current && !streamEndedRecap)) {
    return null;
  }

  return (
    <div className={isMinimized ? 'contents' : 'fixed inset-0 w-full h-full bg-black text-white overflow-hidden'}>
      <LiveRoom
        stream={stream}
        streamTitle={stream?.title}
        host={host}
        balance={user ? { coins: user.coins, diamonds: user.diamonds } : undefined}
        user={user}
        isHost={isHost}
        joined={joined}
        videoEnabled={stream?.type !== 'voice'}
        cameraOn={cameraOn}
        micOn={micOn}
        error={error}
        isReconnecting={isReconnecting}
        reconnectCountdown={reconnectCountdown}
        ended={endedRef.current || Boolean(streamEndedRecap) || stream?.status === 'ended'}
        isClosing={isClosing || isClosingRef.current}
        isMinimized={isMinimized}
        onMaximize={handleMaximize}
        onMinimize={handleMinimize}
        elapsed={formatElapsed(elapsed)}
        isFollowing={isFollowing}
        followBusy={followBusy}
        messages={chatMessages}
        notifications={notifications}
        onDismissNotification={(notifId) => setNotifications((prev) => prev.filter((n) => n.id !== notifId))}
        giftBurst={giftBurst}
        onLeave={requestLeaveStream}
        onEnd={requestEndStream}
        onToggleCamera={handleToggleCamera}
        onToggleMic={handleToggleMic}
        onSwitchCamera={switchCamera}
        onFollowToggle={handleFollowToggle}
        onChatSend={handleChat}
        onOpenGift={() => {
          setCustomGiftReceiverId(null);
          setGiftInitialTab(undefined);
          setGiftPreselectId(undefined);
          setShowGift(true);
        }}
        onOpenGiftWithPreselect={(tabSlug, preselectGiftId) => {
          setCustomGiftReceiverId(null);
          setGiftInitialTab(tabSlug);
          setGiftPreselectId(preselectGiftId);
          setShowGift(true);
        }}
        onReport={() => setShowReport(true)}
        onHostClick={(h) => {
          if (h?._id) {
            setProfileModalUserId(h._id);
          }
        }}
        likeCount={likeCount}
        onLike={handleLike}
        topGifters={topGifters.filter((g) => {
          const hId = getCleanHostId(stream, host, user, isHost);
          const hNick = (getCleanHostNickname(stream, host, user, isHost) || '').trim().toLowerCase();
          const gId = String(g.userId || '');
          const gNick = (g.nickname || '').trim().toLowerCase();
          if (hId && gId === hId) return false;
          if (hNick && (gNick === hNick || gNick.includes(hNick) || hNick.includes(gNick))) return false;
          if (isHost) {
            if (user?._id && gId === String(user._id)) return false;
            if (user?.nickname && (gNick === user.nickname.trim().toLowerCase() || gNick.includes(user.nickname.trim().toLowerCase()) || user.nickname.trim().toLowerCase().includes(gNick))) return false;
          }
          return true;
        })}
        speakers={speakers.filter((s) => {
          const hId = getCleanHostId(stream, host, user, isHost);
          const hNick = (getCleanHostNickname(stream, host, user, isHost) || '').trim().toLowerCase();
          const sId = String(s.userId || '');
          const sNick = (s.nickname || '').trim().toLowerCase();
          if (hId && sId === hId) return false;
          if (hNick && (sNick === hNick || sNick.includes(hNick) || hNick.includes(sNick))) return false;
          if (isHost) {
            if (user?._id && sId === String(user._id)) return false;
            if (user?.nickname && (sNick === user.nickname.trim().toLowerCase() || sNick.includes(user.nickname.trim().toLowerCase()) || user.nickname.trim().toLowerCase().includes(sNick))) return false;
          }
          return true;
        })}
        isSpeaker={isHost || isSpeaker}
        micRequestPending={micRequestPending}
        onRequestMic={handleRequestMic}
        onMuteSpeaker={handleMuteSpeaker}
        onKickSpeaker={handleKickSpeaker}
        onInviteSpeaker={isHost ? (targetUserId: string) => {
          if (socket && id && targetUserId) {
            socket.emit('stream:mic:invite', { streamId: id, targetUserId });
          }
        } : undefined}
        pendingMicInvite={pendingMicInvite}
        levelEntry={levelEntry}
        onAcceptMicInvite={() => {
          if (socket && pendingMicInvite) {
            socket.emit('stream:mic:invite-respond', {
              streamId: pendingMicInvite.streamId,
              accepted: true,
              agoraUid: agoraUidRef.current,
            });
            setPendingMicInvite(null);
          }
        }}
        onDeclineMicInvite={() => {
          if (socket && pendingMicInvite) {
            socket.emit('stream:mic:invite-respond', { streamId: pendingMicInvite.streamId, accepted: false });
            setPendingMicInvite(null);
          }
        }}
        pendingMicRequester={pendingMicRequester}
        onAcceptMicRequest={handleAcceptMicRequest}
        onDeclineMicRequest={handleDeclineMicRequest}
        cameraApproved={cameraApproved}
        cameraRequestPending={cameraRequestPending}
        onRequestCamera={handleRequestCamera}
        pendingCameraRequester={pendingCameraRequester}
        onAcceptCameraRequest={handleAcceptCameraRequest}
        onDeclineCameraRequest={handleDeclineCameraRequest}
        onToggleSpeakerCamera={handleToggleSpeakerCamera}
        onOpenGiftToUser={handleOpenGiftToUser}
        filterCss={activeFilter.css !== 'none' ? activeFilter.css : undefined}
        activeFilterId={activeFilter.id}
        onSelectFilter={handleSelectFilter}
        onApplyBeautyEffect={applyBeautyOptions}
        facingMode={facingMode}
        onSetMirror={setMirror}
        showFilters={showFilters}
        onToggleFilters={() => setShowFilters((v) => !v)}
        pkBattle={pkBattle}
        pendingPkInvite={pendingPkInvite}
        onAcceptPkInvite={handleAcceptPkInvite}
        onDeclinePkInvite={handleDeclinePkInvite}
        onEndPkBattle={handleEndPkBattle}
        onQuitPkBattle={handleQuitPkBattle}
        onSendPkGift={handleSendPkGift}
        onRewardAudienceUser={handleRewardAudienceUser}
        socket={socket}
        currentStreamId={id}
        localMediaStream={localVideoVersion >= 0 ? getLocalStream?.() : null}
      />

      {/* In-Room User Profile Modal (Keeps live stream running) */}
      <UserProfileModal
        userId={profileModalUserId}
        isOpen={!!profileModalUserId}
        onClose={() => setProfileModalUserId(null)}
        onOpenGiftToUser={(targetId) => {
          setCustomGiftReceiverId(targetId);
          setShowGift(true);
        }}
        currentUserId={user?._id}
      />

      {/* Host End Stream Confirmation Modal */}
      <AnimatePresence>
        {showEndConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center px-4 pointer-events-auto select-none">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/70 backdrop-blur-sm"
              onClick={() => setShowEndConfirm(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              transition={{ type: 'spring', damping: 22, stiffness: 350 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-sm bg-[#161726]/95 border border-white/15 rounded-3xl p-6 shadow-2xl z-10 text-white flex flex-col gap-4 backdrop-blur-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h3 className="text-base font-bold text-white">End Live Stream?</h3>
                <button
                  onClick={() => setShowEndConfirm(false)}
                  className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 transition-colors flex items-center justify-center text-white/70"
                  aria-label="Close"
                >
                  <span className="text-sm font-bold">✕</span>
                </button>
              </div>
              <p className="text-sm text-white/80 leading-relaxed">
                Are you sure you want to permanently close this live stream? All viewers and speakers will be disconnected.
              </p>
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEndConfirm(false)}
                  className="flex-1 py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-white/80 transition-colors active:scale-95"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmEndStream}
                  className="flex-1 py-2.5 rounded-2xl bg-gradient-to-r from-red-500 via-rose-600 to-red-600 hover:from-red-600 hover:to-rose-700 text-sm font-bold text-white shadow-lg shadow-red-500/30 transition-all active:scale-95"
                >
                  Permanently Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Viewer Leave Confirmation Modal */}
      <AnimatePresence>
        {showLeaveConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center px-4 pointer-events-auto select-none">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/70 backdrop-blur-sm"
              onClick={() => setShowLeaveConfirm(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              transition={{ type: 'spring', damping: 22, stiffness: 350 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-sm bg-[#161726]/95 border border-white/15 rounded-3xl p-6 shadow-2xl z-10 text-white flex flex-col gap-4 backdrop-blur-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h3 className="text-base font-bold text-white">Leave Live Stream?</h3>
                <button
                  onClick={() => setShowLeaveConfirm(false)}
                  className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 transition-colors flex items-center justify-center text-white/70"
                  aria-label="Close"
                >
                  <span className="text-sm font-bold">✕</span>
                </button>
              </div>
              <p className="text-sm text-white/80 leading-relaxed">
                Are you sure you want to leave this live room?
              </p>
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLeaveConfirm(false)}
                  className="flex-1 py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-sm font-semibold text-white/80 transition-colors active:scale-95"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmLeaveStream}
                  className="flex-1 py-2.5 rounded-2xl bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-600 hover:to-rose-600 text-sm font-bold text-white shadow-lg shadow-pink-500/30 transition-all active:scale-95"
                >
                  Leave
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Gift Bottom Sheet */}
      <GiftBottomSheet
        isOpen={showGift}
        onClose={() => {
          setShowGift(false);
          setCustomGiftReceiverId(null);
        }}
        receiverId={activeGiftReceiverId}
        recipient={giftRecipient}
        roomType={pkBattle ? 'pk' : 'live'}
        roomId={id}
        pkBattleId={pkBattle?.battleId}
        initialTab={giftInitialTab}
        preselectGiftId={giftPreselectId}
        onSend={handleSendGift}
      />

      {/* Report Modal */}
      {showReport && id && (
        <ReportModal targetType="stream" targetId={id} onClose={() => setShowReport(false)} />
      )}

      {/* Floating gift animations across the screen */}
      <FloatingGifts items={floatingGiftItems} />
    </div>
  );
};
