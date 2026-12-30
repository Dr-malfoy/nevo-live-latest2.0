import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  PiGiftFill as Gift,
  PiHeartFill as Heart,
  PiStarFill as Star,
  PiUsersFill as Users,
  PiXBold as X,
  PiMicrophoneFill,
  PiMicrophoneSlashFill,
  PiVideoCameraFill,
  PiVideoCameraSlashFill,
  PiCameraRotateBold,
  PiChatCircleDotsFill,
  PiSquaresFourFill,
  PiGameControllerFill,
  PiLockKeyFill as LockIcon,
  PiCaretDownBold as MinimizeIcon,
  PiArrowsOutSimpleBold as MaximizeIcon,
  PiMagicWandFill,
} from 'react-icons/pi';
import { partyApi, type PartyRoomDetail, type RoomSeat } from '../api/party.api';
import { giftsApi } from '../api/gifts.api';
import { optional } from '../api/pending';
import { useAuthStore, useSocketStore, useUIStore, usePartyPlayerStore, useBeautyStore } from '../stores';
import { startNativeParty, stopNativeParty } from '../services/nativeParty';
import { SeatBoard, type PartyLayoutType } from '../components/party/SeatBoard';
import { SeatRequestBanner, type SeatRequester } from '../components/party/SeatRequestBanner';
import { SeatedUserOptionsSheet, type SeatedUserTarget } from '../components/party/SeatedUserOptionsSheet';
import { EmptySeatActionSheet } from '../components/party/EmptySeatActionSheet';
import { RoomViewersSheet, type RoomViewerItem } from '../components/party/RoomViewersSheet';
import { PartyPkSeatOverflow, type PartyPkSeatMember } from '../components/party/PartyPkSeatOverflow';
import { SeatInviteBanner, type SeatInvitePayload } from '../components/party/SeatInviteBanner';
import { PartyFloatingWidget } from '../components/party/PartyFloatingWidget';
import { HostToolsSheet } from '../components/party/HostToolsSheet';
import { PKModal } from '../components/live/PKModal';
import { PKBattleView } from '../components/live/PKBattleView';
import { useFloatingGifts, FloatingGifts } from '../components/party/FloatingGifts';
import { SharedRoomOverlay } from '../components/room-overlay/SharedRoomOverlay';
import { MakeAWishModal } from '../components/room-overlay/MakeAWishModal';
import { RoomInviteSheet } from '../components/room-overlay/RoomInviteSheet';
import { useRoomSwipeScroll } from '../hooks/useRoomSwipeScroll';
import { Loading } from '../components/ui';
import { GenderSelectionModal } from '../components/user';
import { MessageInput, GiftOverlay, NotificationOverlay } from '../components/live';
import { BeautyModal } from '../components/live/BeautyModal';
import type { RoomNotification } from '../components/live/types';
import { GiftBottomSheet } from '../components/stream';
import type { GiftBurst } from '../components/live/GiftOverlay';
import { compactNumber, initial } from '../lib/time';
import { getMediaUrl } from '../lib/media';
import { useAgora, userIdToAgoraUid } from '../hooks/useAgora';

const AGORA_APP_ID = import.meta.env.VITE_AGORA_APP_ID || '920b9d6ba006455f84f6a7106ea67a98';

type ChatFilter = 'all' | 'room' | 'chat';

interface RoomMessage {
  id: string;
  userId?: string;
  kind: 'join' | 'chat' | 'win';
  nickname: string;
  level?: number;
  text?: string;
  amount?: number;
  mentions?: string[];
}

export interface PartyRoomProps {
  partyIdProp?: string;
  isMinimized?: boolean;
  onMaximize?: () => void;
  onMinimize?: () => void;
  onClose?: () => void;
}

export const PartyRoom = ({
  partyIdProp,
  isMinimized: isMinimizedProp,
  onMaximize: onMaximizeProp,
  onMinimize: onMinimizeProp,
  onClose: onCloseProp,
}: PartyRoomProps = {}) => {
  const { id: paramId } = useParams<{ id: string }>();
  const id = partyIdProp || paramId;
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  const { isMinimized: storeMinimized, setMinimized, closeParty, setPartyInfo } = usePartyPlayerStore();
  const isMinimized = isMinimizedProp ?? storeMinimized;
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const socket = useSocketStore((s) => s.socket);
  const showToast = useUIStore((s) => s.showToast);
  const showToastRef = useRef(showToast);
  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);

  const [room, setRoom] = useState<PartyRoomDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [filter, setFilter] = useState<ChatFilter>('all');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [pkOpen, setPkOpen] = useState(false);
  const [giftPanelOpen, setGiftPanelOpen] = useState(false);
  const [giftBurst, setGiftBurst] = useState<GiftBurst | null>(null);
  const [notifications, setNotifications] = useState<RoomNotification[]>([]);
  const [showGenderModal, setShowGenderModal] = useState(false);
  const [pendingSeatIndex, setPendingSeatIndex] = useState<number | null>(null);
  const burstTimerRef = useRef<any>(null);
  const recentPartyJoinsRef = useRef<Map<string, number>>(new Map());
  const { items: floatingGiftItems, triggerGifts } = useFloatingGifts();

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [roomPassword, setRoomPassword] = useState('');
  const [verifyingPassword, setVerifyingPassword] = useState(false);
  const [privateRoomInfo, setPrivateRoomInfo] = useState<{ name?: string; owner?: any } | null>(null);

  const [noiseReduction, setNoiseReduction] = useState(true);
  const [roomAudioMuted, setRoomAudioMuted] = useState(false);
  const [loveCount, setLoveCount] = useState(0);
  const [lovedByMe, setLovedByMe] = useState(false);

  // Seat request state for locked seats
  const [pendingSeatRequest, setPendingSeatRequest] = useState<SeatRequester | null>(null);
  const [selectedSeatedUser, setSelectedSeatedUser] = useState<SeatedUserTarget | null>(null);
  const [emptySeatAction, setEmptySeatAction] = useState<{ seatIndex: number; isLocked: boolean } | null>(null);
  const [wishModalOpen, setWishModalOpen] = useState(false);
  const [giftInitialTab, setGiftInitialTab] = useState<string | undefined>(undefined);
  const [giftPreselectId, setGiftPreselectId] = useState<string | undefined>(undefined);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewersList, setViewersList] = useState<RoomViewerItem[]>([]);
  const [viewersLoading, setViewersLoading] = useState(false);
  const [pendingSeatInvite, setPendingSeatInvite] = useState<SeatInvitePayload | null>(null);
  const [isKickedFromBoard, setIsKickedFromBoard] = useState(false);
  const [showHostCloseConfirm, setShowHostCloseConfirm] = useState(false);
  const [roomClosedPopupMessage, setRoomClosedPopupMessage] = useState<string | null>(null);
  const [partyEndedSummary, setPartyEndedSummary] = useState<{
    duration: string;
    viewers: number;
    giftEarnings70: number;
    hostName: string;
    hostAvatar?: string;
    roomTitle?: string;
    isHost: boolean;
  } | null>(null);
  const [pkBattle, setPkBattle] = useState<any>(null);
  const [pendingPkInvite, setPendingPkInvite] = useState<any>(null);
  const [pkGiftRecipient, setPkGiftRecipient] = useState<PartyPkSeatMember | null>(null);
  const partyStartTimeRef = useRef<number>(Date.now());
  const partyTotalGiftsRef = useRef<number>(0);
  const [showChatInput, setShowChatInput] = useState(false);
  const [gamesSheetOpen, setGamesSheetOpen] = useState(false);
  const [showBeauty, setShowBeauty] = useState(false);
  const {
    smoothness: beautySmoothness,
    whitening: beautyWhitening,
    activeSticker,
    engineMode: beautyEngineMode,
    setSmoothness: setBeautySmoothness,
    setWhitening: setBeautyWhitening,
    setActiveSticker,
    resetBeauty,
  } = useBeautyStore();
  const hasActiveBeauty = beautySmoothness > 0.001 || beautyWhitening > 0.001 || activeSticker !== 'none';
  const [pendingRequestedSeatIndex, setPendingRequestedSeatIndex] = useState<number | null>(null);
  const pendingRequestedSeatIndexRef = useRef<number | null>(null);
  const seatRequestTimerRef = useRef<any>(null);
  const userRef = useRef(user);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    pendingRequestedSeatIndexRef.current = pendingRequestedSeatIndex;
  }, [pendingRequestedSeatIndex]);

  const isHost = Boolean(
    room && user && (
      String(room.ownerId?._id || (room.ownerId as any)?.id || '') === String(user._id || (user as any)?.id || '')
    )
  );

  const isHostRef = useRef(isHost);
  useEffect(() => {
    isHostRef.current = isHost;
  }, [isHost]);

  const mySeat = useMemo(() => {
    if (!user || !room?.seats) return null;
    const myId = String(user._id || (user as any)?.id || '');
    if (!myId) return null;
    return room.seats.find((s) => {
      if (!s.userId) return false;
      const sUid = typeof s.userId === 'object' && s.userId !== null
        ? String(s.userId._id || (s.userId as any)?.id || '')
        : String(s.userId);
      return sUid === myId;
    }) || null;
  }, [room?.seats, user]);

  const isSeated = isHost || Boolean(mySeat);
  const isMySeatMuted = Boolean(!isHost && mySeat?.isMuted);

  // Sync kick state from room.kickedFromBoard on load / room change
  useEffect(() => {
    const uid = String(user?._id || (user as any)?.id || '');
    if (!uid || !room || isHost) {
      setIsKickedFromBoard(false);
      return;
    }
    const kickedList = room.kickedFromBoard || [];
    setIsKickedFromBoard(kickedList.some((k) => String(k) === uid));
  }, [room, user, isHost]);

  const { swipeHandlers } = useRoomSwipeScroll({
    roomType: 'party',
    currentId: id || '',
    disabled:
      isHost ||
      isMinimized ||
      giftPanelOpen ||
      toolsOpen ||
      pkOpen ||
      gamesSheetOpen ||
      viewersOpen ||
      wishModalOpen ||
      Boolean(emptySeatAction) ||
      Boolean(selectedSeatedUser) ||
      showChatInput ||
      showBeauty,
  });

  const areSeatsLocked = useMemo(() => {
    if (!room?.seats) return false;
    const guestSeats = room.seats.filter((s) => s.index > 1);
    return guestSeats.length > 0 && guestSeats.every((s) => s.isLocked);
  }, [room?.seats]);

  const areSeatsMuted = useMemo(() => {
    if (!room?.seats) return false;
    const guestSeats = room.seats.filter((s) => s.index > 1);
    return guestSeats.length > 0 && guestSeats.every((s) => s.isMuted);
  }, [room?.seats]);

  const joinRoom = useSocketStore((s) => s.joinRoom);
  const leaveRoom = useSocketStore((s) => s.leaveRoom);

  const hasFetchedRoomRef = useRef<string | null>(null);

  const fetchRoomData = useCallback(async (pwd?: string, force = false) => {
    if (!id) return false;
    if (!force && hasFetchedRoomRef.current === id && room) {
      return true;
    }
    const effectivePwd = pwd || sessionStorage.getItem(`party_pwd_${id}`) || undefined;

    try {
      const res = await partyApi.getRoom(id, effectivePwd);
      if (res?.data?.success && res.data.data) {
        hasFetchedRoomRef.current = id;
        setRoom(res.data.data);
        setShowPasswordModal(false);
        if (effectivePwd) {
          sessionStorage.setItem(`party_pwd_${id}`, effectivePwd);
        }
        partyApi.joinRoom(id, effectivePwd).catch(() => {});
        setPartyInfo({
          partyName: res.data.data.name,
          hostNickname: res.data.data.ownerId?.nickname,
          hostAvatar: res.data.data.ownerId?.avatar,
        });
        startNativeParty(res.data.data.name || 'Party Room');
        return true;
      } else {
        showToastRef.current('Party room not found or has been closed', 'info');
        navigateRef.current('/party', { replace: true });
        return false;
      }
    } catch (err: any) {
      const status = err.response?.status;
      const details = err.response?.data?.details;
      if (status === 403 && (details?.requiresPassword || details?.isPrivate)) {
        setPrivateRoomInfo({
          name: details.roomName,
          owner: details.owner,
        });
        setShowPasswordModal(true);
        setLoading(false);
        return false;
      }

      showToastRef.current(err.response?.data?.error || 'Party room has ended or does not exist', 'info');
      navigateRef.current('/party', { replace: true });
      return false;
    } finally {
      setLoading(false);
    }
  }, [id, room]);

  useEffect(() => {
    if (!id) return;
    if (hasFetchedRoomRef.current !== id) {
      fetchRoomData();
    }
  }, [id, fetchRoomData]);

  const leavingRoomRef = useRef(false);
  const joinedAgoraChannelRef = useRef<string | null>(null);
  const {
    joinChannel,
    toggleMic,
    micOn,
    toggleCamera,
    cameraOn,
    playLocalVideo,
    refreshVideoTracks,
    switchCamera,
    applyBeautyOptions,
    error: agoraError,
    leaveChannel,
    remoteUsers,
    remoteVideoVersion,
    clientRef,
  } = useAgora();

  const myId = String(user?._id || (user as any)?.id || '');
  const myAgoraUid = useMemo(() => {
    if (room?.agoraUid) return Number(room.agoraUid);
    return myId ? userIdToAgoraUid(myId) : 0;
  }, [room?.agoraUid, myId]);

  const remoteVideoUids = useMemo(() => {
    const set = new Set<number>();
    const remotes = clientRef.current?.remoteUsers || [];
    remotes.forEach((ru) => {
      if (ru.videoTrack || ru.hasVideo) {
        const num = Number(ru.uid);
        if (Number.isFinite(num)) set.add(num);
      }
    });
    return set;
  }, [clientRef, remoteUsers, remoteVideoVersion]);

  useEffect(() => {
    if (agoraError && !leavingRoomRef.current) {
      showToastRef.current(agoraError, 'error');
    }
  }, [agoraError]);

  useEffect(() => {
    if (room?.agoraChannel && room?.agoraToken) {
      if (joinedAgoraChannelRef.current === room.agoraChannel) {
        return;
      }
      joinedAgoraChannelRef.current = room.agoraChannel;
      startNativeParty(room.name || 'Party Room');
      const hostStartsWithVideo = Boolean(isHost && room.mode === 'video');
      joinChannel({
        appId: AGORA_APP_ID,
        channel: room.agoraChannel,
        token: room.agoraToken,
        uid: myAgoraUid || undefined,
        role: isHost ? 'host' : 'audience',
        videoEnabled: hostStartsWithVideo,
        initialMicOn: isHost ? true : false,
      })
        .then(() => {
          if (hostStartsWithVideo && myId) {
            setTimeout(() => {
              playLocalVideo(`party-video-local-${myId}`);
            }, 250);
            if (socket && id) {
              socket.emit('room:video-toggle', {
                roomId: id,
                enabled: true,
                agoraUid: myAgoraUid,
              });
            }
          }
        })
        .catch(console.error);
    }
  }, [room?.agoraChannel, room?.agoraToken, room?.mode, room?.name, isHost, myAgoraUid, myId, socket, id, joinChannel, playLocalVideo]);

  // Keep local & remote seat video mounted after layout switches or restore from minimize
  useEffect(() => {
    if (isMinimized || !myId) return;
    if (cameraOn) {
      const containerId = `party-video-local-${myId}`;
      const t = setTimeout(() => {
        if (document.getElementById(containerId)) {
          refreshVideoTracks(containerId);
        }
      }, 150);
      return () => clearTimeout(t);
    } else {
      const t = setTimeout(() => {
        refreshVideoTracks('agora-video-area');
      }, 150);
      return () => clearTimeout(t);
    }
  }, [cameraOn, isMinimized, remoteVideoVersion, room?.seats, myId, refreshVideoTracks]);

  // Sync persistent face-only beauty & AR stickers to Agora track whenever camera is active in Party Room
  useEffect(() => {
    if (cameraOn) {
      applyBeautyOptions(beautySmoothness, beautyWhitening, activeSticker);
    }
  }, [cameraOn, beautySmoothness, beautyWhitening, activeSticker, applyBeautyOptions]);

  // Clean up Agora audio session only on unmount of PartyRoom
  useEffect(() => {
    return () => {
      leaveChannel();
    };
  }, [leaveChannel]);

  // Force mic & camera off if user is not host and not seated, or if their seat is muted by the host
  useEffect(() => {
    if (!room || !room.seats) return;
    if (!isHost) {
      if (!isSeated || isMySeatMuted) {
        if (micOn) {
          toggleMic(false).catch(console.error);
          if (socket && id) {
            socket.emit('room:mic-toggle', { roomId: id, enabled: false });
          }
        }
      }
      if (!isSeated && cameraOn) {
        toggleCamera(false, undefined, true).catch(console.error);
        if (socket && id) {
          socket.emit('room:video-toggle', { roomId: id, enabled: false, agoraUid: myAgoraUid });
        }
      }
    }
  }, [room, isSeated, isMySeatMuted, isHost, micOn, cameraOn, myAgoraUid, socket, id, toggleMic, toggleCamera]);

  // Use remoteUsers to reflect active voice speakers in UI if needed
  useEffect(() => {
    console.log('Active remote users in voice chat:', remoteUsers);
  }, [remoteUsers]);
  useEffect(() => {
    if (!socket || !id) return;

    joinRoom(`room:${id}`, { roomId: id });

    const push = (msg: RoomMessage) =>
      setMessages((prev) => [...prev.slice(-40), msg]);

    const onJoin = (p: any) => {
      const joinKey = String(p?.userId || p?.user?.userId || p?.nickname || p?.user?.nickname || '');
      const now = Date.now();
      const lastJoinTime = recentPartyJoinsRef.current.get(joinKey) || 0;
      if (now - lastJoinTime < 3500) return;
      recentPartyJoinsRef.current.set(joinKey, now);

      const joinId = `join-${joinKey}-${now}-${Math.random()}`;
      push({
        id: joinId,
        kind: 'join',
        nickname: p?.nickname || p?.user?.nickname || 'Someone',
        level: p?.level || p?.user?.level,
        userId: p?.userId || p?.user?.userId,
      });

      // Auto remove joining message after 3 seconds
      setTimeout(() => {
        setMessages((prev) => prev.filter((m) => m.id !== joinId));
      }, 3000);
    };
    const onMessage = (p: any) => {
      if (p?.userId && user && p.userId === user._id) return;
      push({
        id: `${Date.now()}-${Math.random()}`,
        userId: p?.userId ? String(p.userId) : undefined,
        kind: 'chat',
        nickname: p?.nickname ?? 'Someone',
        level: p?.level || 1,
        text: p?.message,
        mentions: Array.isArray(p?.mentions) ? p.mentions : undefined,
      });
    };
    const onWin = (p: any) =>
      push({ id: `${Date.now()}-w`, kind: 'win', nickname: p?.nickname ?? 'Someone', amount: p?.amount });
    const onSeat = (p: any) => {
      if (p?.roomId !== id || !p?.seats) return;
      setRoom((prev) => (prev ? { ...prev, seats: p.seats } : prev));

      if (pendingRequestedSeatIndexRef.current) {
        const reqSeat = p.seats.find((s: any) => s.index === pendingRequestedSeatIndexRef.current);
        if (reqSeat?.userId) {
          setPendingRequestedSeatIndex(null);
        }
      }

      const myId = String(user?._id || (user as any)?.id || '');
      const hostId = String(room?.ownerId?._id || (room?.ownerId as any)?.id || '');
      if (myId && myId !== hostId) {
        const foundSeat = p.seats.find((s: any) => {
          if (!s?.userId) return false;
          const uid = typeof s.userId === 'object' && s.userId !== null
            ? String(s.userId._id || s.userId.id || '')
            : String(s.userId);
          return uid === myId;
        });

        if (!foundSeat) {
          toggleMic(false).catch(console.error);
          toggleCamera(false, undefined, true).catch(console.error);
        } else {
          // User is seated (e.g. via Host invite) -> clear any kicked lock
          setIsKickedFromBoard(false);
          if (foundSeat.isMuted) {
            toggleMic(false).catch(console.error);
          }
        }
      }
    };
    const onUserKicked = (p: any) => {
      const myId = String(user?._id || (user as any)?.id || '');
      if (p?.userId && String(p.userId) === myId) {
        setIsKickedFromBoard(true);
        setPendingRequestedSeatIndex(null);
        showToast('You were removed from the board. Only the Host can invite you back.', 'error');
        toggleMic(false).catch(console.error);
        toggleCamera(false, undefined, true).catch(console.error);
        if (socket && id) {
          socket.emit('room:mic-toggle', { roomId: id, enabled: false });
          socket.emit('room:video-toggle', { roomId: id, enabled: false, agoraUid: myAgoraUid });
        }
      }
    };
    const onUserStand = (p: any) => {
      const myId = String(user?._id || (user as any)?.id || '');
      if (p?.userId && String(p.userId) === myId) {
        toggleMic(false).catch(console.error);
        toggleCamera(false, undefined, true).catch(console.error);
        if (socket && id) {
          socket.emit('room:mic-toggle', { roomId: id, enabled: false });
          socket.emit('room:video-toggle', { roomId: id, enabled: false, agoraUid: myAgoraUid });
        }
      }
    };
    const onMicChanged = (p: any) => {
      if (!p?.userId) return;
      setRoom((prev) => {
        if (!prev) return prev;
        const updatedSeats = prev.seats.map((s) => {
          const sUid = typeof s.userId === 'object' && s.userId !== null ? (s.userId as any)._id : s.userId;
          if (sUid === p.userId) {
            return { ...s, isMuted: !p.enabled };
          }
          return s;
        });
        return { ...prev, seats: updatedSeats };
      });
    };
    const onViewerCount = (p: any) => {
      if (typeof p?.count === 'number') {
        setRoom((prev) => (prev ? { ...prev, viewerCount: p.count } : prev));
      }
    };
    const onGift = (p: any) => {
      const giftName = p?.gift?.name || 'Gift';
      const count = p?.count || 1;
      const giftCoins =
        Number(
          p?.gift?.priceDiamonds ||
            p?.gift?.coinPrice ||
            p?.gift?.price ||
            p?.totalCoins ||
            p?.amount ||
            0
        ) * count;
      if (giftCoins > 0) {
        partyTotalGiftsRef.current += giftCoins;
      }
      const senderName = p?.senderName ?? 'Someone';
      const myId = String(user?._id || (user as any)?.id || '');
      const isSelf = Boolean(myId && p?.senderId && String(p.senderId) === myId);
      if (p?.gift && !isSelf) {
        triggerGifts(p.gift.icon || p.gift.animation || '🎁', giftName, 4);
        setGiftBurst({
          id: `${Date.now()}`,
          gift: p.gift,
          count,
          nickname: senderName,
        });
        if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
        burstTimerRef.current = setTimeout(() => setGiftBurst(null), 5000);
      }
    };

    const onGiftNotif = (notif: any) => {
      if (notif?.type === 'gift') {
        const msg = notif.message || 'You received a gift!';
        const notifId = `${Date.now()}-${Math.random()}`;
        setNotifications((prev) => [
          ...prev.slice(-4),
          { id: notifId, kind: 'gift', text: msg, avatar: notif.data?.senderAvatar },
        ]);
        setTimeout(() => {
          setNotifications((prev) => prev.filter((n) => n.id !== notifId));
        }, 5000);
      }
    };

    const onClosed = (p: any) => {
      if (p?.roomId && String(p.roomId) === String(id)) {
        if (isHostRef.current) return;
        leavingRoomRef.current = true;
        leaveChannel();
        stopNativeParty();
        const stats = p?.stats;
        const durationSec = Number(stats?.durationSeconds ?? Math.floor((Date.now() - partyStartTimeRef.current) / 1000));
        const m = Math.floor(durationSec / 60);
        const s = durationSec % 60;
        const formattedDur = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        const hostObj: any = room?.ownerId || (room as any)?.hostId || {};
        const seatsGiftTotal = (room?.seats || []).reduce((sum, s) => sum + (s.giftValue || 0), 0);
        const fallbackEarnings = Math.max(Math.round(partyTotalGiftsRef.current * 0.7), seatsGiftTotal);
        setPartyEndedSummary({
          duration: formattedDur,
          viewers: Math.max(0, Number(stats?.viewerCount ?? room?.viewerCount ?? 0)),
          giftEarnings70: Math.max(0, Number(stats?.giftEarnings70 || fallbackEarnings)),
          hostName: hostObj?.nickname || 'Party Host',
          hostAvatar: hostObj?.avatar || '',
          roomTitle: stats?.roomTitle || (room as any)?.title || room?.name || 'Party Room',
          isHost: false,
        });
      }
    };

    const onSeatRequested = (p: any) => {
      if (!isHostRef.current) return;
      if (!p || !p.requester) return;
      setPendingSeatRequest({
        userId: p.requester.userId,
        nickname: p.requester.nickname,
        avatar: p.requester.avatar,
        level: p.requester.level,
        seatIndex: Number(p.seatIndex),
      });

      if (seatRequestTimerRef.current) clearTimeout(seatRequestTimerRef.current);
      seatRequestTimerRef.current = setTimeout(() => {
        setPendingSeatRequest(null);
      }, 25000);
    };

    const onSeatResponse = (p: any) => {
      if (!p) return;
      const currentUserId = userRef.current?._id || (userRef.current as any)?.id;
      if (currentUserId && String(p.requesterUserId) === String(currentUserId)) {
        setPendingRequestedSeatIndex(null);
        if (p.kicked) {
          setIsKickedFromBoard(true);
        }
        if (p.approved) {
          setIsKickedFromBoard(false);
          showToast(p.message || `Host approved your request for Seat ${p.seatIndex}!`, 'success');
        } else {
          showToast(p.message || `Host declined your request to sit on Seat ${p.seatIndex}.`, 'error');
        }
      }
    };

    const onKickedCleared = (p: any) => {
      if (p?.roomId && String(p.roomId) !== String(id)) return;
      const currentUserId = userRef.current?._id || (userRef.current as any)?.id;
      if (!p?.userId || (currentUserId && String(p.userId) === String(currentUserId))) {
        setIsKickedFromBoard(false);
      }
    };

    const onPartySeatUpdated = (p: any) => {
      if (p?.roomId && String(p.roomId) !== String(id)) return;
      if (!p?.recipientId) return;
      setRoom((prev) => {
        if (!prev) return prev;
        const updatedSeats = prev.seats.map((s) => {
          const sUid =
            typeof s.userId === 'object' && s.userId !== null
              ? String((s.userId as any)._id || (s.userId as any).id || '')
              : String(s.userId || '');
          if (sUid === String(p.recipientId)) {
            return {
              ...s,
              giftValue:
                typeof p.seatGiftTotal === 'number'
                  ? p.seatGiftTotal
                  : (s.giftValue ?? 0) + (p.giftIncrement ?? 0),
            };
          }
          return s;
        });
        return { ...prev, seats: updatedSeats };
      });
    };

    socket.on('room:user-joined', onJoin);
    socket.on('room:message', onMessage);
    socket.on('room:chat-message', onMessage);
    socket.on('room:win', onWin);
    socket.on('room:seat:update', onSeat);
    socket.on('room:seat:requested', onSeatRequested);
    socket.on('room:seat:response', onSeatResponse);
    socket.on('room:user-kicked', onUserKicked);
    socket.on('room:user-stand', onUserStand);
    const onLove = () => {
      setLoveCount((c) => c + 1);
    };

    const onViewersList = (p: any) => {
      if (p?.roomId && String(p.roomId) !== String(id)) return;
      setViewersList(Array.isArray(p?.viewers) ? p.viewers : []);
      setViewersLoading(false);
    };

    const onSeatInvited = (p: any) => {
      if (p?.roomId && String(p.roomId) !== String(id)) return;
      setPendingSeatInvite(p);
    };

    const onSeatInviteError = (p: any) => {
      showToastRef.current(p?.message || 'Seat invite failed', 'error');
    };

    const onVideoChanged = (p: any) => {
      if (!p?.userId) return;
      setRoom((prev) => {
        if (!prev) return prev;
        const updatedSeats = prev.seats.map((s) => {
          const sUid = typeof s.userId === 'object' && s.userId !== null ? String((s.userId as any)._id || (s.userId as any).id || '') : String(s.userId || '');
          if (sUid === String(p.userId)) {
            return {
              ...s,
              videoEnabled: Boolean(p.enabled),
              agoraUid: p.agoraUid ? Number(p.agoraUid) : s.agoraUid,
            };
          }
          return s;
        });
        return { ...prev, seats: updatedSeats };
      });
    };

    socket.on('room:mic-changed', onMicChanged);
    socket.on('room:video-changed', onVideoChanged);
    socket.on('room:viewer-count', onViewerCount);
    socket.on('room:gift', onGift);
    socket.on('notification:new', onGiftNotif);
    socket.on('room:closed', onClosed);
    socket.on('room:ended', onClosed);
    socket.on('room:love', onLove);
    socket.on('room:viewers:list', onViewersList);
    socket.on('room:seat:invited', onSeatInvited);
    socket.on('room:seat:invite-error', onSeatInviteError);
    socket.on('room:seat:kicked-cleared', onKickedCleared);
    socket.on('party:seat_updated', onPartySeatUpdated);

    const onPkInvite = (data: any) => setPendingPkInvite(data);
    const onPkStart = (data: any) => {
      setPendingPkInvite(null);
      setPkBattle(data);
      setPkOpen(false);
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
      setPkBattle((prev: any) =>
        prev
          ? {
              ...prev,
              isFinished: true,
              winner: data.winnerSide,
              winnerNickname: data.winnerNickname,
              forfeit: Boolean(data.forfeit),
              forfeitedBy: data.forfeitedBy,
              forfeitedNickname: data.forfeitedNickname,
              scoreA: typeof data.scoreA === 'number' ? data.scoreA : prev.scoreA,
              scoreB: typeof data.scoreB === 'number' ? data.scoreB : prev.scoreB,
              bonusPoints: data.bonusPoints || 0,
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
      leaveRoom(`room:${id}`);
      socket.off('room:user-joined', onJoin);
      socket.off('room:message', onMessage);
      socket.off('room:chat-message', onMessage);
      socket.off('room:win', onWin);
      socket.off('room:seat:update', onSeat);
      socket.off('room:seat:requested', onSeatRequested);
      socket.off('room:seat:response', onSeatResponse);
      socket.off('room:user-kicked', onUserKicked);
      socket.off('room:user-stand', onUserStand);
      socket.off('room:mic-changed', onMicChanged);
      socket.off('room:video-changed', onVideoChanged);
      socket.off('room:viewer-count', onViewerCount);
      socket.off('room:gift', onGift);
      socket.off('notification:new', onGiftNotif);
      socket.off('room:closed', onClosed);
      socket.off('room:ended', onClosed);
      socket.off('room:love', onLove);
      socket.off('room:viewers:list', onViewersList);
      socket.off('room:seat:invited', onSeatInvited);
      socket.off('room:seat:invite-error', onSeatInviteError);
      socket.off('room:seat:kicked-cleared', onKickedCleared);
      socket.off('party:seat_updated', onPartySeatUpdated);
      socket.off('pk:live:invite', onPkInvite);
      socket.off('pk:live:start', onPkStart);
      socket.off('pk:lobby_updated', onPkLobbyUpdated);
      socket.off('pk:live:score', onPkScore);
      socket.off('pk:live:end', onPkEnd);
      if (seatRequestTimerRef.current) clearTimeout(seatRequestTimerRef.current);
    };
  }, [socket, id, joinRoom, leaveRoom]);

  const visibleMessages = useMemo(() => {
    if (filter === 'room') return messages.filter((m) => m.kind !== 'chat');
    if (filter === 'chat') return messages.filter((m) => m.kind === 'chat');
    return messages;
  }, [messages, filter]);

  const latestWin = useMemo(
    () => [...messages].reverse().find((m) => m.kind === 'win'),
    [messages]
  );

  const handleAcceptSeatRequest = useCallback(
    (req: SeatRequester) => {
      if (!socket || !id) return;
      socket.emit('room:seat:respond', {
        roomId: id,
        seatIndex: req.seatIndex,
        requesterUserId: req.userId,
        approved: true,
      });
      if (seatRequestTimerRef.current) clearTimeout(seatRequestTimerRef.current);
      setPendingSeatRequest(null);
      showToast(`Accepted ${req.nickname} for Seat ${req.seatIndex}`, 'success');
    },
    [socket, id, showToast]
  );

  const handleDeclineSeatRequest = useCallback(
    (req: SeatRequester) => {
      if (!socket || !id) return;
      socket.emit('room:seat:respond', {
        roomId: id,
        seatIndex: req.seatIndex,
        requesterUserId: req.userId,
        approved: false,
      });
      if (seatRequestTimerRef.current) clearTimeout(seatRequestTimerRef.current);
      setPendingSeatRequest(null);
      showToast(`Declined ${req.nickname}'s request for Seat ${req.seatIndex}`, 'info');
    },
    [socket, id, showToast]
  );

  const handleSeatPress = async (seat: RoomSeat) => {
    if (!id) return;

    const occupant = seat.userId && typeof seat.userId === 'object' ? seat.userId : null;
    if (occupant) {
      if (occupant._id === user?._id) {
        const res = await optional(partyApi.stand(id, seat.index)).catch(() => null);
        if (res?.success) {
          await toggleMic(false).catch(console.error);
          if (cameraOn) {
            await toggleCamera(false, undefined, true).catch(console.error);
          }
          if (socket && id) {
            socket.emit('room:mic-toggle', { roomId: id, enabled: false });
            socket.emit('room:video-toggle', { roomId: id, enabled: false, agoraUid: myAgoraUid });
          }
          showToast('Left seat', 'info');
        } else {
          showToast(res?.error || 'Failed to leave seat', 'error');
        }
        return;
      }
      
      setSelectedSeatedUser({
        user: {
          _id: occupant._id,
          nickname: occupant.nickname,
          avatar: occupant.avatar,
        },
        seatIndex: seat.index,
      });
      return;
    }

    // Seat is empty. Host can lock/unlock or invite a viewer to this guest seat.
    if (isHost) {
      if (seat.index === 1) {
        showToast('Host stays on seat #1', 'info');
        return;
      }
      setEmptySeatAction({ seatIndex: seat.index, isLocked: Boolean(seat.isLocked) });
      return;
    }

    // Block self-join / seat request if user was kicked from the board in this Party session
    if (isKickedFromBoard) {
      showToast('You were removed from the board. Only the Host can invite you back.', 'error');
      return;
    }

    // Check if locked:
    if (seat.isLocked) {

      // Guest clicked locked seat:
      if (!user?.gender || user.gender === 'unspecified') {
        setPendingSeatIndex(seat.index);
        setShowGenderModal(true);
        return;
      }

      // Check if user is already seated in this room
      const myId = String(user?._id || (user as any)?.id || '');
      const alreadySeated = room?.seats?.find((s) => {
        if (!s.userId) return false;
        const uid = typeof s.userId === 'object' && s.userId !== null
          ? String((s.userId as any)._id || (s.userId as any).id || '')
          : String(s.userId);
        return uid === myId;
      });
      if (alreadySeated) {
        showToast(`You are already sitting on Seat ${alreadySeated.index}. Leave your current seat first.`, 'info');
        return;
      }

      if (pendingRequestedSeatIndex === seat.index) {
        showToast(`Already requested Seat ${seat.index}. Waiting for host response...`, 'info');
        return;
      }

      if (socket) {
        socket.emit('room:seat:request', { roomId: id, seatIndex: seat.index });
        setPendingRequestedSeatIndex(seat.index);
        showToast(`Request sent to host for Seat ${seat.index}`, 'success');
      } else {
        showToast('Connecting to room server...', 'error');
      }
      return;
    }

    if (!user?.gender || user.gender === 'unspecified') {
      setPendingSeatIndex(seat.index);
      setShowGenderModal(true);
      return;
    }

    const currentPwd = sessionStorage.getItem(`party_pwd_${id}`) || undefined;
    const res = await optional(partyApi.sit(id, seat.index, currentPwd)).catch(() => null);
    if (!res?.success) {
      showToast(res?.error || 'Failed to take seat', 'error');
      return;
    }
  };

  const handleShare = async () => {
    const url = window.location.href;
    const title = room?.name || 'Party Room';
    const text = `Join my Voice Party Room "${title}" on Navo Live!`;
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast('Party room link copied to clipboard!', 'success');
    } catch {
      showToast('Party room link: ' + url, 'info');
    }
  };

  const handleToggleLockAllSeats = async () => {
    if (!id || !isHost) return;
    const nextLocked = !areSeatsLocked;
    try {
      const res = await partyApi.lockAllSeats(id, nextLocked);
      if (res.data?.success && res.data.data?.seats) {
        setRoom((prev) => (prev ? { ...prev, seats: res.data.data.seats } : prev));
        showToast(nextLocked ? 'All guest seats locked' : 'All guest seats unlocked', 'info');
      }
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to update seats lock', 'error');
    }
  };

  const handleToggleMuteAllSeats = async () => {
    if (!id || !isHost) return;
    const nextMuted = !areSeatsMuted;
    try {
      const res = await partyApi.muteAllSeats(id, nextMuted);
      if (res.data?.success && res.data.data?.seats) {
        setRoom((prev) => (prev ? { ...prev, seats: res.data.data.seats } : prev));
        showToast(nextMuted ? 'All guest seats muted' : 'All guest seats unmuted', 'info');
      }
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to update seats mute', 'error');
    }
  };

  const handleToggleRoomAudio = () => {
    const next = !roomAudioMuted;
    setRoomAudioMuted(next);
    const audioEls = document.querySelectorAll('audio');
    audioEls.forEach((el) => {
      el.muted = next;
    });
    showToast(next ? 'Room audio muted' : 'Room audio unmuted', 'info');
  };

  const handleMinimize = useCallback(() => {
    if (onMinimizeProp) {
      onMinimizeProp();
    } else {
      setMinimized(true);
      navigate(-1);
    }
  }, [onMinimizeProp, setMinimized, navigate]);

  const handleMaximize = useCallback(() => {
    if (onMaximizeProp) {
      onMaximizeProp();
    } else {
      setMinimized(false);
      navigate(`/party/${id}`);
    }
  }, [onMaximizeProp, setMinimized, navigate, id]);

  const confirmHostCloseParty = useCallback(async () => {
    if (!id) return;
    setShowHostCloseConfirm(false);
    leavingRoomRef.current = true;
    stopNativeParty();
    let serverStats: any = null;
    try {
      const res: any = await partyApi.closeRoom(id);
      serverStats = res?.data?.data?.stats || res?.data?.stats || null;
    } catch {
      await partyApi.leaveRoom(id).catch(() => {});
    }
    const durationSec = Number(
      serverStats?.durationSeconds ?? Math.floor((Date.now() - partyStartTimeRef.current) / 1000)
    );
    const m = Math.floor(durationSec / 60);
    const s = durationSec % 60;
    const formattedDur = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    const hostObj: any = room?.ownerId || (room as any)?.hostId || user || {};
    const seatsGiftTotal = (room?.seats || []).reduce((sum, seat) => sum + (seat.giftValue || 0), 0);
    const fallbackEarnings = Math.max(Math.round(partyTotalGiftsRef.current * 0.7), seatsGiftTotal);
    setPartyEndedSummary({
      duration: formattedDur,
      viewers: Math.max(0, Number(serverStats?.viewerCount ?? room?.viewerCount ?? 0)),
      giftEarnings70: Math.max(
        0,
        Number(serverStats?.giftEarnings70 || fallbackEarnings)
      ),
      hostName: hostObj?.nickname || user?.nickname || 'Party Host',
      hostAvatar: hostObj?.avatar || user?.avatar || '',
      roomTitle: serverStats?.roomTitle || (room as any)?.title || room?.name || 'Party Room',
      isHost: true,
    });
  }, [id, room, user]);

  const handleCloseParty = useCallback(async () => {
    if (!id) return;
    if (isHost) {
      if (isMinimized) {
        await confirmHostCloseParty();
      } else {
        setShowHostCloseConfirm(true);
      }
    } else {
      leavingRoomRef.current = true;
      stopNativeParty();
      await partyApi.leaveRoom(id).catch(() => {});
      closeParty();
      if (onCloseProp) {
        onCloseProp();
      } else {
        navigate('/party', { replace: true });
      }
    }
  }, [id, isHost, isMinimized, confirmHostCloseParty, closeParty, onCloseProp, navigate]);

  const handleTool = (key: string, label: string) => {
    if (key === 'invite') {
      setToolsOpen(false);
      setInviteOpen(true);
      return;
    }
    if (key === 'beauty') {
      setToolsOpen(false);
      if (!isSeated) {
        showToast('Take a seat on the board to use Beauty & AR Stickers', 'info');
        return;
      }
      if (!cameraOn) {
        showToast('Turn on your camera to see Face Beauty & AR Stickers', 'info');
      }
      setShowBeauty(true);
      return;
    }
    if (key === 'pk') {
      setToolsOpen(false);
      setPkOpen(true);
      return;
    }
    if (key === 'wish') {
      setToolsOpen(false);
      setWishModalOpen(true);
      return;
    }
    if (key === 'gift' || key === 'gift_center') {
      setToolsOpen(false);
      setGiftPanelOpen(true);
      return;
    }
    if (key === 'game') {
      setToolsOpen(false);
      navigate('/games');
      return;
    }
    if (key === 'rank') {
      setToolsOpen(false);
      navigate('/rankings?board=gift');
      return;
    }
    if (key === 'store') {
      setToolsOpen(false);
      navigate('/store');
      return;
    }
    if (key === 'rewards') {
      setToolsOpen(false);
      navigate('/rewards');
      return;
    }
    if (key === 'fan_club') {
      setToolsOpen(false);
      navigate('/fan-club');
      return;
    }
    if (key === 'share') {
      handleShare();
      return;
    }
    if (key === 'lock_all') {
      handleToggleLockAllSeats();
      return;
    }
    if (key === 'mute_all') {
      handleToggleMuteAllSeats();
      return;
    }
    if (key === 'close_party') {
      setToolsOpen(false);
      handleCloseParty();
      return;
    }
    if (key === 'mic') {
      handleToggleMic();
      return;
    }
    if (key === 'noise_reduction') {
      const next = !noiseReduction;
      setNoiseReduction(next);
      showToast(`Noise reduction ${next ? 'enabled' : 'disabled'}`, 'info');
      return;
    }
    if (key === 'mute_room') {
      handleToggleRoomAudio();
      return;
    }
    setToolsOpen(false);
    showToast(`${label} is not available`, 'info');
  };

  const handleToggleMic = async () => {
    if (!isSeated) {
      showToast('Please take a seat on the board to use microphone', 'info');
      if (micOn) {
        await toggleMic(false).catch(console.error);
      }
      return;
    }

    if (isMySeatMuted) {
      showToast('Your seat has been muted by the host', 'info');
      if (micOn) {
        await toggleMic(false).catch(console.error);
      }
      return;
    }

    try {
      const nextState = !micOn;
      const isEnabled = await toggleMic(nextState);
      if (socket && id) {
        socket.emit('room:mic-toggle', { roomId: id, enabled: isEnabled });
      }
      if (user && room) {
        setRoom((prev) => {
          if (!prev) return prev;
          const updatedSeats = prev.seats.map((s) => {
            const sUid = typeof s.userId === 'object' && s.userId !== null ? (s.userId as any)._id : s.userId;
            if (sUid === user._id) {
              return { ...s, isMuted: !isEnabled };
            }
            return s;
          });
          return { ...prev, seats: updatedSeats };
        });
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to toggle microphone', 'error');
    }
  };

  const handleToggleCamera = async () => {
    if (!isSeated) {
      showToast('Take a seat on the board to turn on your camera', 'info');
      return;
    }

    try {
      const nextState = !cameraOn;
      const containerId = myId ? `party-video-local-${myId}` : 'agora-video-area';
      const isEnabled = await toggleCamera(nextState, containerId, true);
      if (socket && id) {
        socket.emit('room:video-toggle', {
          roomId: id,
          enabled: isEnabled,
          agoraUid: myAgoraUid,
        });
      }
      if (user && room) {
        setRoom((prev) => {
          if (!prev) return prev;
          const updatedSeats = prev.seats.map((s) => {
            const sUid = typeof s.userId === 'object' && s.userId !== null ? String((s.userId as any)._id || (s.userId as any).id || '') : String(s.userId || '');
            if ((isHost && s.index === 1) || (myId && sUid === myId)) {
              return { ...s, videoEnabled: isEnabled, agoraUid: myAgoraUid };
            }
            return s;
          });
          return { ...prev, seats: updatedSeats };
        });
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to toggle camera', 'error');
    }
  };

  const handleSendMessage = (text: string, mentions?: string[]) => {
    if (!id || !socket) return;
    socket.emit('room:message', { roomId: id, message: text, mentions });
    setMessages((prev) => [...prev.slice(-40), {
      id: `${Date.now()}-self`,
      userId: user?._id,
      kind: 'chat',
      nickname: user?.nickname ?? 'Me',
      text,
      mentions,
    }]);
  };

  const handleSendGift = async (
    gift: any,
    quantity: number = 1,
    meta?: { idempotencyKey?: string; comboCount?: number }
  ) => {
    const receiverId = pkGiftRecipient?.userId || room?.ownerId?._id;
    if (!receiverId) {
      showToast('Party host unavailable', 'error');
      return;
    }
    if (user && receiverId === user._id) {
      showToast('You cannot send a gift to yourself', 'error');
      return;
    }

    const costDiamonds = (gift.priceDiamonds || 0) * quantity;
    const currentDiamonds = user?.diamonds ?? 0;
    if (currentDiamonds < costDiamonds) {
      showToast('Insufficient diamonds', 'error');
      return;
    }

    // Optimistic balance deduction & seat giftValue increment (70% valuation)
    updateUser({ diamonds: Math.max(0, currentDiamonds - costDiamonds) });
    const seatGiftIncrement = Math.round(costDiamonds * 0.7);
    if (seatGiftIncrement > 0 && receiverId) {
      setRoom((prev) => {
        if (!prev) return prev;
        const updatedSeats = prev.seats.map((s) => {
          const sUid =
            typeof s.userId === 'object' && s.userId !== null
              ? String((s.userId as any)._id || (s.userId as any).id || '')
              : String(s.userId || '');
          if (sUid === String(receiverId)) {
            return { ...s, giftValue: (s.giftValue ?? 0) + seatGiftIncrement };
          }
          return s;
        });
        return { ...prev, seats: updatedSeats };
      });
    }

    if (socket && id) {
      socket.emit('room:gift', {
        roomId: id,
        giftId: gift._id,
        receiverId,
        count: quantity,
        clientGiftId: meta?.idempotencyKey,
        senderNickname: user?.nickname,
      });
    }

    // Immediately trigger pop-up animation and floating gifts for sender
    setGiftBurst({
      id: `${Date.now()}-${Math.random()}`,
      gift,
      count: quantity,
      nickname: user?.nickname || 'You',
    });
    if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    burstTimerRef.current = setTimeout(() => setGiftBurst(null), 5000);

    triggerGifts(gift.icon || gift.animation || '🎁', gift.name, Math.min(quantity, 6));

    // Persist and sync authoritative balance in the background
    giftsApi
      .send(receiverId, gift._id, quantity, 'party', {
        idempotencyKey: meta?.idempotencyKey,
        comboCount: meta?.comboCount,
        roomType: 'party',
        roomId: id,
        pkBattleId: pkBattle && !pkBattle.isFinished ? pkBattle.battleId : undefined,
      })
      .then(({ data }) => {
        if (data.success) {
          if (data.data?.senderCoins != null) {
            updateUser({
              coins: data.data.senderCoins,
              diamonds: data.data.senderDiamonds ?? user?.diamonds,
            });
          } else if (data.data?.senderBalance != null) {
            updateUser({ coins: data.data.senderBalance });
          }
        }
      })
      .catch((err: any) => {
        const latestDiamonds = useAuthStore.getState().user?.diamonds ?? 0;
        updateUser({ diamonds: latestDiamonds + costDiamonds });
        showToast(err.response?.data?.error || 'Failed to send gift', 'error');
      });
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomPassword.trim()) {
      showToast('Please enter room password', 'error');
      return;
    }

    setVerifyingPassword(true);
    try {
      const success = await fetchRoomData(roomPassword.trim());
      if (!success) {
        showToast('Incorrect password. Please try again.', 'error');
      }
    } catch {
      showToast('Incorrect password. Please try again.', 'error');
    } finally {
      setVerifyingPassword(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#1A0E38]">
        <Loading className="pt-32" size="lg" />
      </div>
    );
  }

  if (showPasswordModal && !room) {
    return (
      <div className="min-h-screen bg-[#150B2E] flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-[#1F133D] border border-white/10 rounded-3xl p-6 shadow-2xl text-center animate-fade-in">
          <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-amber-500 to-orange-500 mx-auto flex items-center justify-center shadow-lg shadow-orange-500/20 text-white mb-4">
            <LockIcon className="w-8 h-8" />
          </div>

          <h2 className="text-xl font-extrabold text-white">Private Party Room</h2>
          <p className="text-sm text-white/70 mt-1">
            {privateRoomInfo?.name ? `"${privateRoomInfo.name}"` : 'This room'} is password protected. Please enter the password to join.
          </p>

          <form onSubmit={handlePasswordSubmit} className="mt-6 space-y-4">
            <div>
              <input
                type="password"
                required
                autoFocus
                value={roomPassword}
                onChange={(e) => setRoomPassword(e.target.value)}
                placeholder="Enter Room Password"
                className="w-full h-12 px-4 rounded-xl bg-white/10 text-white placeholder-white/40 text-center text-lg font-semibold tracking-wider border border-white/15 focus:outline-none focus:border-amber-400 focus:bg-white/15 transition-all"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate('/party', { replace: true })}
                className="h-11 rounded-xl bg-white/10 text-white font-bold text-sm hover:bg-white/15 active:scale-95 transition-all"
              >
                Back to Parties
              </button>
              <button
                type="submit"
                disabled={verifyingPassword || !roomPassword.trim()}
                className="h-11 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white font-bold text-sm shadow-md active:scale-95 transition-all disabled:opacity-50"
              >
                {verifyingPassword ? 'Entering…' : 'Enter Room'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  if (isMinimized) {
    return (
      <PartyFloatingWidget
        roomName={room?.name}
        host={room?.ownerId}
        viewerCount={room?.viewerCount}
        micOn={micOn}
        canSpeak={Boolean(isHost || mySeat)}
        onToggleMic={handleToggleMic}
        onMaximize={handleMaximize}
        onClose={handleCloseParty}
      />
    );
  }

  const resolvedSeatCount =
    room?.seatCount && room.seatCount <= 16
      ? room.seats && room.seats.length > 0
        ? Math.min(room.seatCount, room.seats.length)
        : room.seatCount
      : room?.seats && room.seats.length > 0
      ? room.seats.length
      : 8;

  const resolvedLayout: PartyLayoutType =
    room?.layout ||
    (resolvedSeatCount <= 4
      ? '4'
      : resolvedSeatCount === 8
      ? 'featured'
      : resolvedSeatCount === 9
      ? '9'
      : '16');

  return (
    <div
      {...swipeHandlers}
      className="h-[100dvh] max-h-[100dvh] bg-[#130926] flex flex-col relative overflow-hidden"
    >
      {/* Locked Seat Join Request Banner for Host */}
      <SeatRequestBanner
        requester={pendingSeatRequest}
        onAccept={handleAcceptSeatRequest}
        onDecline={handleDeclineSeatRequest}
      />

      <SharedRoomOverlay
        roomType="party"
        roomId={id || ''}
        host={{
          _id: room?.ownerId?._id || '',
          uid: (room?.ownerId as any)?.uid,
          nickname: room?.name || room?.ownerId?.nickname || 'Party Host',
          avatar: room?.cover || room?.ownerId?.avatar,
        }}
        isHost={isHost}
        isFollowing={false}
        socket={socket}
        messages={messages.map((m) => ({
          id: m.id,
          userId: m.userId || '',
          nickname: m.nickname,
          message: m.text || '',
          isGift: false,
          kind: m.kind === 'join' ? 'join' : 'chat',
          level: m.level,
          mentions: m.mentions,
        }))}
        viewerCount={room?.viewerCount ?? 0}
        liveStartedAt={(room as any)?.createdAt}
        onClose={handleCloseParty}
        onMinimize={handleMinimize}
        onUserClick={(u) => u?._id && navigate(u._id === user?._id ? '/profile' : `/user/${u._id}`)}
        onOpenGift={(tabSlug, preselectGiftId) => {
          setGiftInitialTab(tabSlug);
          setGiftPreselectId(preselectGiftId);
          setGiftPanelOpen(true);
        }}
        onOpenViewers={() => {
          setViewersOpen(true);
          if (socket && id) {
            setViewersLoading(true);
            socket.emit('room:viewers', { roomId: id });
          }
        }}
        onOpenWishModal={() => setWishModalOpen(true)}
        middleSlot={
          <div className="shrink-0">
            <SeatBoard
              host={room?.ownerId}
              seats={room?.seats ?? []}
              seatCount={resolvedSeatCount}
              layout={resolvedLayout}
              roomCover={room?.cover}
              currentUserId={myId}
              localCameraOn={cameraOn}
              localMicOn={micOn}
              remoteVideoUids={remoteVideoUids}
              pendingSeatIndex={pendingRequestedSeatIndex}
              onSeatPress={handleSeatPress}
              onHostPress={() =>
                room?.ownerId?._id &&
                navigate(room.ownerId._id === user?._id ? '/profile' : `/user/${room.ownerId._id}`)
              }
            />
            {latestWin && (
              <div className="mx-3 mt-2 h-8 rounded-full bg-gradient-to-r from-[#F5C518] to-[#FF8A2A] flex items-center px-3 gap-2 overflow-hidden">
                <span className="text-sm">🎉</span>
                <p className="text-[12px] font-bold text-[#2A1655] truncate">
                  {latestWin.nickname} won {compactNumber(latestWin.amount ?? 0)}
                </p>
              </div>
            )}
          </div>
        }
        bottomSlot={
          <div className="shrink-0 w-full max-w-full box-border px-2.5 sm:px-3 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))] border-t border-white/10 bg-[#130926]/95">
            {showChatInput ? (
              <div className="flex items-center gap-1.5 sm:gap-2 w-full min-w-0">
                <div className="flex-1 min-w-0">
                  <MessageInput
                    onSend={(text, mentions) => {
                      handleSendMessage(text, mentions);
                      setShowChatInput(false);
                    }}
                    autoFocus
                    onClose={() => setShowChatInput(false)}
                    socket={socket}
                    roomType="party"
                    roomId={id}
                    mentionUsers={[
                      ...(room?.ownerId?._id ? [{ _id: String(room.ownerId._id), nickname: room.ownerId.nickname || 'Host', avatar: room.ownerId.avatar }] : []),
                      ...(room?.seats || [])
                        .filter((s: any) => s?.userId && typeof s.userId === 'object' && s.userId._id)
                        .map((s: any) => ({ _id: String(s.userId._id), nickname: s.userId.nickname || 'Guest', avatar: s.userId.avatar })),
                      ...(viewersList || [])
                        .filter((v: any) => v?._id && v?.nickname)
                        .map((v: any) => ({ _id: String(v._id), nickname: v.nickname, avatar: v.avatar })),
                    ]}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowChatInput(false)}
                  aria-label="Close chat input"
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 text-white/80 flex items-center justify-center shrink-0 active:scale-95 transition"
                >
                  <X className="w-4 h-4 sm:w-5 sm:h-5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-1 sm:gap-1.5 w-full min-w-0">
                {/* Left group: Flexible Chat trigger + Mic, Camera (+ Flip, Beauty) */}
                <div className="flex items-center gap-1 sm:gap-1.5 flex-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => setShowChatInput(true)}
                    aria-label="Open chat"
                    title="Say something"
                    className="flex-1 min-w-[32px] max-w-[140px] h-8 sm:h-9 px-2 sm:px-3 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center sm:justify-start gap-1.5 text-white active:scale-95 transition truncate"
                  >
                    <PiChatCircleDotsFill className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                    <span className="text-[11px] text-white/65 truncate hidden min-[400px]:inline">
                      Say...
                    </span>
                  </button>

                  {isSeated && (
                    <button
                      type="button"
                      onClick={handleToggleMic}
                      className={`relative w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                        isMySeatMuted
                          ? 'bg-red-500/20 text-red-400 border border-red-500/40 opacity-70'
                          : micOn
                            ? 'bg-white/15 text-white'
                            : 'bg-red-500/80 text-white'
                      }`}
                      aria-label={isMySeatMuted ? 'Mic Muted (Host Muted)' : micOn ? 'Mute' : 'Unmute'}
                      title={isMySeatMuted ? 'Seat muted by host' : (micOn ? 'Mute Mic' : 'Unmute Mic')}
                    >
                      {(isMySeatMuted || !micOn) ? (
                        <PiMicrophoneSlashFill className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                      ) : (
                        <PiMicrophoneFill className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                      )}
                    </button>
                  )}

                  {isSeated && (
                    <button
                      type="button"
                      onClick={handleToggleCamera}
                      className={`relative w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                        cameraOn
                          ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                          : 'bg-white/10 text-white/85 hover:bg-white/20'
                      }`}
                      aria-label={cameraOn ? 'Turn Camera Off' : 'Turn Camera On'}
                      title={cameraOn ? 'Switch to Cover Photo' : 'Turn On Live Camera'}
                    >
                      {cameraOn ? (
                        <PiVideoCameraFill className="w-4 h-4 sm:w-5 sm:h-5" />
                      ) : (
                        <PiVideoCameraSlashFill className="w-4 h-4 sm:w-5 sm:h-5" />
                      )}
                    </button>
                  )}

                  {isSeated && cameraOn && (
                    <button
                      type="button"
                      onClick={() => switchCamera()}
                      aria-label="Flip Camera"
                      title="Flip Camera"
                      className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white active:scale-95 transition"
                    >
                      <PiCameraRotateBold className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                  )}

                  {isSeated && cameraOn && (
                    <button
                      type="button"
                      onClick={() => setShowBeauty(true)}
                      aria-label="Face Beauty and AR Stickers"
                      title="Face Beauty & AR Stickers"
                      className={`relative w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full flex items-center justify-center active:scale-95 transition ${
                        hasActiveBeauty
                          ? 'bg-gradient-to-tr from-pink-500 to-purple-600 text-white shadow-md shadow-pink-500/35 border border-pink-300/50'
                          : 'bg-white/10 hover:bg-white/20 text-white'
                      }`}
                    >
                      <PiMagicWandFill className="w-4 h-4 sm:w-5 sm:h-5" />
                      {hasActiveBeauty && (
                        <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-emerald-400" />
                      )}
                    </button>
                  )}
                </div>

                {/* Right group: Seat Controls (host), Tools, PK, Game, Gift */}
                <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                  {isHost && (
                    <button
                      type="button"
                      onClick={handleToggleLockAllSeats}
                      aria-label="Lock or unlock all seats"
                      title={areSeatsLocked ? 'Unlock All Seats' : 'Lock All Seats'}
                      className={`w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full flex items-center justify-center active:scale-95 transition ${
                        areSeatsLocked ? 'bg-amber-500/25 text-amber-300 border border-amber-400/40' : 'bg-white/10 text-white/80'
                      }`}
                    >
                      <LockIcon className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setToolsOpen(true)}
                    aria-label="Tools"
                    title="Room Tools"
                    className="relative w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center active:scale-95 transition"
                  >
                    <PiSquaresFourFill className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                    <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-status-live" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setPkOpen(true)}
                    aria-label="PK Battle"
                    title="PK Battle"
                    className="h-8 sm:h-9 px-2 sm:px-2.5 shrink-0 rounded-full bg-gradient-to-tr from-amber-500 to-rose-500 flex items-center justify-center shadow-md shadow-rose-500/25 active:scale-95 transition"
                  >
                    <span className="text-[10px] sm:text-[11px] font-black italic tracking-tight text-white">PK</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setGamesSheetOpen(true)}
                    aria-label="Party Games"
                    title="Games"
                    className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-500 flex items-center justify-center shadow-md shadow-emerald-500/25 active:scale-95 transition"
                  >
                    <PiGameControllerFill className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setGiftInitialTab(undefined);
                      setGiftPreselectId(undefined);
                      setGiftPanelOpen(true);
                    }}
                    aria-label="Send Gift"
                    title="Send Gift"
                    className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full bg-gradient-to-tr from-[#FF3B7F] to-[#FF6E9F] flex items-center justify-center shadow-lg shadow-pink-500/30 active:scale-95 transition-transform"
                  >
                    <Gift className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                  </button>
                </div>
              </div>
            )}
          </div>
        }
      />

      <RoomInviteSheet
        isOpen={inviteOpen}
        onClose={() => setInviteOpen(false)}
        payload={{
          roomType: 'party',
          roomId: room?._id || id || '',
          title: (room as any)?.title || room?.name || 'Party Room',
          coverImage: (room as any)?.coverImage || (room as any)?.hostId?.avatar,
          hostName: (room as any)?.hostId?.nickname || 'Host',
          joinUrl: `/party/${room?._id || id || ''}`,
          ...(pkBattle
            ? {
                inviteType: 'audience' as const,
                pkId: pkBattle.battleId,
                pkMode: pkBattle.pkMode || 'single',
              }
            : {}),
        }}
      />

      <HostToolsSheet
        isOpen={toolsOpen}
        onClose={() => setToolsOpen(false)}
        isHost={isHost}
        isSeated={isSeated}
        isMySeatMuted={isMySeatMuted}
        onAction={handleTool}
        room={room}
        micOn={micOn}
        areSeatsLocked={areSeatsLocked}
        areSeatsMuted={areSeatsMuted}
        noiseReduction={noiseReduction}
        roomAudioMuted={roomAudioMuted}
      />
      <PKModal
        isOpen={pkOpen}
        onClose={() => setPkOpen(false)}
        streamId={id || ''}
        roomType="party"
        partyRoomId={id}
        socket={socket}
        pkBattle={pkBattle}
      />

      {/* Incoming Party PK Invitation Banner */}
      {pendingPkInvite && (
        <div className="fixed top-16 inset-x-4 z-[85] max-w-md mx-auto p-4 rounded-3xl bg-gradient-to-r from-purple-900/95 via-indigo-900/95 to-pink-900/95 border-2 border-purple-400 shadow-2xl backdrop-blur-xl flex items-center justify-between gap-3 text-white">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-wider text-pink-300">Party PK Challenge</p>
            <p className="text-sm font-extrabold truncate">{pendingPkInvite.inviterNickname || 'Host'}</p>
            <p className="text-[11px] text-white/70">{pendingPkInvite.durationMinutes || 3} min</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                socket?.emit('pk:live:invite:respond', { battleId: pendingPkInvite.battleId, accept: false });
                setPendingPkInvite(null);
              }}
              className="px-3 py-1.5 rounded-xl bg-white/10 text-xs font-bold"
            >
              Decline
            </button>
            <button
              type="button"
              onClick={() => {
                socket?.emit('pk:live:invite:respond', { battleId: pendingPkInvite.battleId, accept: true });
                setPendingPkInvite(null);
              }}
              className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 text-xs font-black"
            >
              Accept
            </button>
          </div>
        </div>
      )}

      {/* Active Party PK Battle View */}
      {pkBattle && (
        <PKBattleView
          battleId={pkBattle.battleId}
          streamIdA={pkBattle.streamIdA || id}
          streamIdB={pkBattle.streamIdB}
          agoraChannelA={pkBattle.agoraChannelA || pkBattle.hostA?.agoraChannel}
          agoraTokenA={pkBattle.agoraTokenA || pkBattle.hostA?.agoraToken}
          agoraChannelB={pkBattle.agoraChannelB || pkBattle.hostB?.agoraChannel}
          agoraTokenB={pkBattle.agoraTokenB || pkBattle.hostB?.agoraToken}
          pkBattle={pkBattle}
          currentStreamId={id}
          socket={socket}
          initialDurationSeconds={pkBattle.durationSeconds || 180}
          isUnlimitedTime={Boolean(pkBattle.isUnlimitedTime)}
          endsAt={pkBattle.endsAt}
          isBattleFinished={pkBattle.isFinished}
          leftHost={{
            userId: pkBattle.hostA?.userId || (room?.ownerId as any)?._id || '',
            nickname: pkBattle.hostA?.nickname || (room?.ownerId as any)?.nickname || 'Host A',
            avatar: pkBattle.hostA?.avatar || (room?.ownerId as any)?.avatar,
            level: pkBattle.hostA?.level || 1,
            score: pkBattle.hostA?.score ?? pkBattle.scoreA ?? 0,
            viewerCount: room?.viewerCount || 0,
          }}
          rightHost={{
            userId: pkBattle.hostB?.userId || '',
            nickname: pkBattle.hostB?.nickname || 'Opponent',
            avatar: pkBattle.hostB?.avatar,
            level: pkBattle.hostB?.level || 1,
            score: pkBattle.hostB?.score ?? pkBattle.scoreB ?? 0,
            viewerCount: pkBattle.hostB?.viewerCount || 0,
          }}
          isHost={isHost}
          currentUserId={user?._id}
          messages={messages.map((m: any) => ({
            id: m.id,
            userId: m.userId || '',
            nickname: m.nickname || 'Guest',
            avatar: m.avatar || '',
            message: m.message || '',
            kind: m.kind,
          }))}
          onSendMessage={(msg, mentions) => handleSendMessage(msg, mentions)}
          onSendGift={() => {
            setPkGiftRecipient(null);
            setGiftPanelOpen(true);
          }}
          onEndPK={() => socket?.emit('pk:live:battle:end', { battleId: pkBattle.battleId })}
          onQuitPK={() => {
            if (isHost && !pkBattle.isFinished) {
              socket?.emit('pk:live:battle:leave', { battleId: pkBattle.battleId });
            }
            setPkGiftRecipient(null);
            setPkBattle(null);
          }}
          onMinimize={handleMinimize}
          onMaximize={handleMaximize}
          onLeaveStream={handleCloseParty}
          onOpenTools={() => setToolsOpen(true)}
          onOpenInvite={() => setInviteOpen(true)}
          onOpenGames={() => {
            handleMinimize();
            navigate('/games');
          }}
          onOpenInviteCall={() => setInviteOpen(true)}
          onOpenGift={() => {
            setPkGiftRecipient(null);
            setGiftPanelOpen(true);
          }}
          cameraOn={cameraOn}
          micOn={micOn}
          onToggleCamera={handleToggleCamera}
          onToggleMic={() => toggleMic(!micOn)}
          customRightOverlay={(() => {
            const ownerIdStr = String((room?.ownerId as any)?._id || (room?.ownerId as any)?.id || '');
            const isSideA =
              String(pkBattle.partyRoomId || '') === String(id || '') ||
              String(pkBattle.streamIdA || '') === String(id || '') ||
              String(pkBattle.hostA?.userId || pkBattle.hostA?._id || '') === ownerIdStr;

            const myTeamMembers: PartyPkSeatMember[] = (room?.seats || [])
              .filter((s) => Boolean(s.userId))
              .map((s) => {
                const u: any = typeof s.userId === 'object' ? s.userId : null;
                const uid = u?._id?.toString() || u?.id?.toString() || String(s.userId);
                return {
                  userId: uid,
                  seatIndex: s.index,
                  nickname: u?.nickname || 'Member',
                  avatar: u?.avatar || '',
                  muted: Boolean(s.isMuted),
                  giftCount: Number(s.giftValue || 0),
                  side: 'mine' as const,
                  isHost: s.index === 1 || uid === ownerIdStr,
                };
              });

            const rawOppSeats = isSideA ? pkBattle.teamBSeats : pkBattle.teamASeats;
            const oppHost = isSideA ? pkBattle.hostB : pkBattle.hostA;
            const oppHostId = String(oppHost?.userId || oppHost?._id || '');
            let opponentTeamMembers: PartyPkSeatMember[] = Array.isArray(rawOppSeats) && rawOppSeats.length > 0
              ? rawOppSeats.map((s: any) => ({
                  userId: String(s.userId),
                  seatIndex: s.seatIndex,
                  nickname: s.nickname || 'Opponent',
                  avatar: s.avatar || '',
                  muted: Boolean(s.muted),
                  giftCount: Number(s.giftCount || 0),
                  side: 'opponent' as const,
                  isHost: String(s.userId) === oppHostId || s.seatIndex === 1,
                }))
              : [];

            if (opponentTeamMembers.length === 0 && oppHostId) {
              opponentTeamMembers = [
                {
                  userId: oppHostId,
                  nickname: oppHost?.nickname || 'Opponent',
                  avatar: oppHost?.avatar || '',
                  muted: false,
                  giftCount: Number(oppHost?.score || 0),
                  side: 'opponent' as const,
                  isHost: true,
                },
              ];
            }

            return (
              <PartyPkSeatOverflow
                myTeam={myTeamMembers}
                opponentTeam={opponentTeamMembers}
                isHost={isHost}
                currentUserId={user?._id}
                onSendGift={(member) => {
                  setPkGiftRecipient(member);
                  setGiftInitialTab(undefined);
                  setGiftPreselectId(undefined);
                  setGiftPanelOpen(true);
                }}
                onViewProfile={(uid) => navigate(`/user/${uid}`)}
                onToggleMute={async (member) => {
                  if (!id || member.seatIndex == null) return;
                  try {
                    await partyApi.muteSeat(id, member.seatIndex, !member.muted);
                    showToast(!member.muted ? `Muted Seat #${member.seatIndex}` : `Unmuted Seat #${member.seatIndex}`, 'info');
                  } catch {
                    showToast('Failed to update seat mute', 'error');
                  }
                }}
                onKick={async (member) => {
                  if (!id || member.seatIndex == null) return;
                  const res = await optional(partyApi.kickSeat(id, member.seatIndex)).catch(() => null);
                  if (res?.success) showToast(`${member.nickname} kicked`, 'success');
                  else showToast(res?.error || 'Failed to kick member', 'error');
                }}
              />
            );
          })()}
        />
      )}

      {/* Face-Only Beauty & AR Stickers Modal */}
      <BeautyModal
        isOpen={showBeauty}
        onClose={() => setShowBeauty(false)}
        smoothness={Math.round(beautySmoothness * 100)}
        onSmoothnessChange={(val) => setBeautySmoothness(val / 100)}
        whitening={Math.round(beautyWhitening * 100)}
        onWhiteningChange={(val) => setBeautyWhitening(val / 100)}
        activeSticker={activeSticker}
        onStickerChange={setActiveSticker}
        engineMode={beautyEngineMode}
        onReset={() => {
          resetBeauty();
          applyBeautyOptions(0, 0, 'none');
        }}
      />

      {/* Party Games Quick Sheet */}
      {gamesSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] animate-fade-in"
          onClick={() => setGamesSheetOpen(false)}
        >
          <div
            className="w-full max-w-md bg-[#1F133D] border-t border-white/15 rounded-t-3xl p-5 pb-7 shadow-2xl text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <PiGameControllerFill className="w-5 h-5 text-emerald-400" />
                <h3 className="text-base font-bold">Party Games</h3>
              </div>
              <button
                type="button"
                onClick={() => setGamesSheetOpen(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white/70 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 mt-4">
              {[
                { label: 'Lucky Spin', path: '/lucky-spin', desc: 'Spin & Win Coins', color: 'from-amber-500 to-orange-600' },
                { label: 'Aviator', path: '/game/aviator', desc: 'Fly & Cash Out', color: 'from-rose-500 to-pink-600' },
                { label: 'Roulette', path: '/game/roulette', desc: 'Classic Table', color: 'from-emerald-500 to-teal-600' },
                { label: 'All Games', path: '/games', desc: 'Open Games Hub', color: 'from-purple-500 to-indigo-600' },
              ].map((g) => (
                <button
                  key={g.path}
                  type="button"
                  onClick={() => {
                    setGamesSheetOpen(false);
                    navigate(g.path);
                  }}
                  className="p-3.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-left active:scale-95 transition"
                >
                  <div className={`w-8 h-8 rounded-xl bg-gradient-to-br ${g.color} flex items-center justify-center mb-2 shadow`}>
                    <PiGameControllerFill className="w-4 h-4 text-white" />
                  </div>
                  <p className="text-sm font-bold text-white">{g.label}</p>
                  <p className="text-[11px] text-white/55">{g.desc}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Gift Bottom Sheet */}
      <GiftBottomSheet
        isOpen={giftPanelOpen}
        onClose={() => {
          setGiftPanelOpen(false);
          setPkGiftRecipient(null);
        }}
        receiverId={pkGiftRecipient?.userId || room?.ownerId?._id || ''}
        recipient={
          pkGiftRecipient
            ? {
                userId: pkGiftRecipient.userId,
                nickname: pkGiftRecipient.nickname,
                avatar: pkGiftRecipient.avatar,
                isHost: Boolean(pkGiftRecipient.isHost),
              }
            : room?.ownerId
            ? {
                userId: room.ownerId._id,
                nickname: room.ownerId.nickname,
                avatar: room.ownerId.avatar,
                isHost: true,
              }
            : undefined
        }
        recipients={(() => {
          const list: Array<{
            userId?: string;
            nickname?: string;
            avatar?: string;
            isHost?: boolean;
            seatIndex?: number;
          }> = [];
          const seen = new Set<string>();
          if (room?.ownerId?._id) {
            seen.add(String(room.ownerId._id));
            list.push({
              userId: String(room.ownerId._id),
              nickname: room.ownerId.nickname,
              avatar: room.ownerId.avatar,
              isHost: true,
            });
          }
          for (const s of room?.seats || []) {
            if (!s.userId) continue;
            const uObj = typeof s.userId === 'object' ? (s.userId as any) : null;
            const uid = String(uObj?._id || uObj?.id || s.userId || '');
            if (!uid || seen.has(uid)) continue;
            seen.add(uid);
            list.push({
              userId: uid,
              nickname: uObj?.nickname || `Seat ${s.index}`,
              avatar: uObj?.avatar,
              isHost: false,
              seatIndex: s.index,
            });
          }
          return list.length > 0 ? list : undefined;
        })()}
        onSelectRecipient={(r) => {
          if (!r.userId) return;
          setPkGiftRecipient({
            userId: r.userId,
            nickname: r.nickname || 'User',
            avatar: r.avatar,
            seatIndex: r.seatIndex,
            isHost: r.isHost,
            side: 'mine',
          });
        }}
        roomType="party"
        roomId={id}
        pkBattleId={pkBattle && !pkBattle.isFinished ? pkBattle.battleId : undefined}
        initialTab={giftInitialTab}
        preselectGiftId={giftPreselectId}
        onSend={handleSendGift}
      />

      {/* Notifications overlay (5s auto-dismiss) */}
      <NotificationOverlay
        notifications={notifications}
        durationMs={5000}
        onDismiss={(notifId) => setNotifications((prev) => prev.filter((n) => n.id !== notifId))}
      />

      {/* Floating gift / sticker animation items */}
      <FloatingGifts items={floatingGiftItems} />

      {/* Full screen gift animation overlay */}
      <GiftOverlay burst={giftBurst} />

      <GenderSelectionModal
        isOpen={showGenderModal}
        onClose={() => {
          setShowGenderModal(false);
          setPendingSeatIndex(null);
        }}
        onSuccess={async () => {
          if (pendingSeatIndex && id) {
            if (isKickedFromBoard && !isHost) {
              showToast('You were removed from the board. Only the Host can invite you back.', 'error');
              setPendingSeatIndex(null);
              return;
            }
            const targetSeat = room?.seats?.find((s) => s.index === pendingSeatIndex);
            if (targetSeat?.isLocked && !isHost) {
              if (socket) {
                socket.emit('room:seat:request', { roomId: id, seatIndex: pendingSeatIndex });
                setPendingRequestedSeatIndex(pendingSeatIndex);
                showToast(`Request sent to host for Seat ${pendingSeatIndex}`, 'success');
              }
            } else {
              const currentPwd = sessionStorage.getItem(`party_pwd_${id}`) || undefined;
              await optional(partyApi.sit(id, pendingSeatIndex, currentPwd)).catch(() => null);
            }
            setPendingSeatIndex(null);
          }
        }}
        title="Gender Required for Audio Seats"
        reason="Please select your gender before taking an audio seat in the party room. Gender selection is mandatory and cannot be changed for 60 days."
      />

      <SeatedUserOptionsSheet
        target={selectedSeatedUser}
        onClose={() => setSelectedSeatedUser(null)}
        onViewProfile={(userId) => navigate(`/user/${userId}`)}
        onSendMessage={(userId) => navigate(`/chat/${userId}`)}
        onSendGift={() => setGiftPanelOpen(true)}
        isHost={isHost}
        isSeatMuted={Boolean(
          selectedSeatedUser &&
            room?.seats?.find((s) => s.index === selectedSeatedUser.seatIndex)?.isMuted
        )}
        onToggleMute={async (seatIndex, muted) => {
          if (!id) return;
          try {
            await partyApi.muteSeat(id, seatIndex, muted);
            showToast(muted ? `Muted Seat #${seatIndex}` : `Unmuted Seat #${seatIndex}`, 'info');
          } catch {
            showToast('Failed to update seat mute', 'error');
          }
        }}
        onKick={async (seatIndex, nickname) => {
          if (!id) return;
          const res = await optional(partyApi.kickSeat(id, seatIndex)).catch(() => null);
          if (res?.success) showToast(`${nickname} kicked`, 'success');
          else showToast(res?.error || 'Failed to kick member', 'error');
        }}
      />

      <EmptySeatActionSheet
        isOpen={Boolean(emptySeatAction)}
        onClose={() => setEmptySeatAction(null)}
        seatIndex={emptySeatAction?.seatIndex || 2}
        isLocked={Boolean(emptySeatAction?.isLocked)}
        roomId={id || ''}
        socket={socket}
        hostId={room?.ownerId?._id}
        onToggleLock={async (seatIndex, locked) => {
          if (!id) return;
          try {
            await partyApi.lockSeat(id, seatIndex, locked);
            showToast(locked ? `Locked Seat #${seatIndex}` : `Unlocked Seat #${seatIndex}`, 'info');
          } catch {
            showToast('Failed to update seat lock', 'error');
          }
        }}
        onInviteUser={(targetUserId, seatIndex) => {
          if (socket && id) {
            socket.emit('room:seat:invite', { roomId: id, targetUserId, seatIndex });
            showToast(`Invitation sent for Seat #${seatIndex}`, 'success');
          }
        }}
      />

      {isHost && id && (
        <MakeAWishModal
          isOpen={wishModalOpen}
          onClose={() => setWishModalOpen(false)}
          roomType="party"
          roomId={id}
          currentWish={null}
          onUpdated={() => {}}
        />
      )}

      <SeatInviteBanner
        invite={pendingSeatInvite}
        onAccept={(invite) => {
          if (socket && id) {
            socket.emit('room:seat:invite-respond', {
              roomId: id,
              seatIndex: invite.seatIndex,
              accepted: true,
            });
          }
          setPendingSeatInvite(null);
        }}
        onDecline={(invite) => {
          if (socket && id) {
            socket.emit('room:seat:invite-respond', {
              roomId: id,
              seatIndex: invite.seatIndex,
              accepted: false,
            });
          }
          setPendingSeatInvite(null);
        }}
      />

      <RoomViewersSheet
        isOpen={viewersOpen}
        onClose={() => setViewersOpen(false)}
        viewers={viewersList}
        loading={viewersLoading}
        isHost={isHost}
        hostId={room?.ownerId?._id ? String(room.ownerId._id) : undefined}
        seatedUserIds={
          new Set(
            (room?.seats || [])
              .map((s) =>
                s.userId
                  ? typeof s.userId === 'object'
                    ? String((s.userId as any)._id || (s.userId as any).id || '')
                    : String(s.userId)
                  : ''
              )
              .filter(Boolean)
          )
        }
        onSelectUser={(userId) => navigate(userId === user?._id ? '/profile' : `/user/${userId}`)}
        onInviteToSeat={(viewer) => {
          if (!socket || !id) return;
          socket.emit('room:seat:invite', {
            roomId: id,
            targetUserId: viewer._id,
          });
          showToast(`Invited ${viewer.nickname} to take a seat`, 'success');
          setViewersOpen(false);
        }}
      />

      {/* Host Permanent Close Confirmation Popup */}
      {showHostCloseConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-fade-in"
          onClick={() => setShowHostCloseConfirm(false)}
        >
          <div
            className="w-full max-w-sm bg-[#1F133D] border border-white/15 rounded-3xl p-6 shadow-2xl text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-extrabold text-white">Close Party Room?</h3>
            <p className="text-xs text-white/70 mt-2 leading-relaxed">
              Are you sure you want to permanently close this party room? All listeners and seated guests will be removed.
            </p>
            <div className="grid grid-cols-2 gap-3 mt-5">
              <button
                type="button"
                onClick={() => setShowHostCloseConfirm(false)}
                className="h-11 rounded-xl bg-white/10 text-white font-bold text-sm hover:bg-white/15 active:scale-95 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmHostCloseParty}
                className="h-11 rounded-xl bg-gradient-to-r from-rose-500 to-red-600 text-white font-bold text-sm shadow-lg active:scale-95 transition"
              >
                Close Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Party End Summary Screen (Host & Audience) */}
      {(partyEndedSummary || roomClosedPopupMessage) && (
        <div className="fixed inset-0 z-[100] bg-[#0B0914] text-white flex flex-col justify-between overflow-y-auto select-none px-5 py-8">
          <div className="relative z-10 flex items-center justify-between max-w-md w-full mx-auto">
            <button
              type="button"
              onClick={() => {
                setPartyEndedSummary(null);
                setRoomClosedPopupMessage(null);
                closeParty();
                if (onCloseProp) onCloseProp();
                else navigate('/party', { replace: true });
              }}
              aria-label="Back"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <span className="text-xs font-bold uppercase tracking-widest text-white/50">Party Summary</span>
            <div className="w-10" />
          </div>

          <div className="relative z-10 flex-1 flex flex-col items-center justify-center max-w-md w-full mx-auto text-center my-6">
            <div className="w-24 h-24 rounded-full p-1 bg-gradient-to-tr from-purple-600 via-fuchsia-500 to-pink-500 shadow-[0_0_35px_rgba(168,85,247,0.6)] mb-4 overflow-hidden">
              {partyEndedSummary?.hostAvatar ? (
                <img
                  src={getMediaUrl(partyEndedSummary.hostAvatar)}
                  alt={partyEndedSummary.hostName}
                  className="w-full h-full object-cover rounded-full bg-[#18112C]"
                />
              ) : (
                <div className="w-full h-full rounded-full bg-[#1D1438] flex items-center justify-center text-3xl font-black text-white">
                  {(partyEndedSummary?.hostName || 'P').charAt(0).toUpperCase()}
                </div>
              )}
            </div>

            <p className="text-base font-extrabold text-white">{partyEndedSummary?.hostName || 'Party Host'}</p>
            {partyEndedSummary?.roomTitle && (
              <span className="mt-1 px-3 py-0.5 rounded-full bg-white/10 border border-white/10 text-xs text-purple-200 max-w-[260px] truncate">
                {partyEndedSummary.roomTitle}
              </span>
            )}

            <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-wider mt-4">
              THE PARTY HAS ENDED
            </h1>
            <p className="text-xs sm:text-sm text-white/60 mt-1.5">
              {roomClosedPopupMessage ||
                (partyEndedSummary?.isHost
                  ? "Thanks for hosting! Here's your party recap."
                  : 'Thanks for joining this party room!')}
            </p>

            <div className="w-full mt-6 p-5 rounded-3xl bg-[#1C1635]/80 border border-white/10 shadow-2xl grid grid-cols-3 divide-x divide-white/10">
              <div className="flex flex-col items-center px-1">
                <span className="text-[11px] font-semibold text-white/50">Duration</span>
                <span className="text-base sm:text-lg font-black text-white mt-1 tabular-nums">
                  {partyEndedSummary?.duration || '00:00'}
                </span>
              </div>
              <div className="flex flex-col items-center px-1">
                <span className="text-[11px] font-semibold text-white/50">Viewers</span>
                <span className="text-base sm:text-lg font-black text-white mt-1 tabular-nums">
                  {compactNumber(partyEndedSummary?.viewers ?? 0)}
                </span>
              </div>
              <div className="flex flex-col items-center px-1">
                <span className="text-[11px] font-semibold text-white/50">Earnings</span>
                <span className="text-base sm:text-lg font-black text-amber-300 mt-1 tabular-nums">
                  {compactNumber(partyEndedSummary?.giftEarnings70 ?? 0)}
                </span>
              </div>
            </div>
          </div>

          <div className="relative z-10 max-w-md w-full mx-auto">
            <button
              type="button"
              onClick={() => {
                setPartyEndedSummary(null);
                setRoomClosedPopupMessage(null);
                closeParty();
                if (onCloseProp) onCloseProp();
                else navigate('/party', { replace: true });
              }}
              className="w-full h-12 rounded-2xl bg-gradient-to-r from-purple-600 via-fuchsia-600 to-pink-600 text-white font-black text-sm shadow-xl active:scale-95 transition"
            >
              Back / Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
