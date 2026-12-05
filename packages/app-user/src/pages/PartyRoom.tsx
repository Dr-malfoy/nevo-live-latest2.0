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
  PiSlidersFill,
  PiLockKeyFill as LockIcon,
  PiCaretDownBold as MinimizeIcon,
  PiArrowsOutSimpleBold as MaximizeIcon,
} from 'react-icons/pi';
import { partyApi, type PartyRoomDetail, type RoomSeat } from '../api/party.api';
import { giftsApi } from '../api/gifts.api';
import { optional } from '../api/pending';
import { useAuthStore, useSocketStore, useUIStore, usePartyPlayerStore } from '../stores';
import { startNativeParty, stopNativeParty } from '../services/nativeParty';
import { SeatBoard } from '../components/party/SeatBoard';
import { SeatRequestBanner, type SeatRequester } from '../components/party/SeatRequestBanner';
import { SeatedUserOptionsSheet, type SeatedUserTarget } from '../components/party/SeatedUserOptionsSheet';
import { RoomViewersSheet, type RoomViewerItem } from '../components/party/RoomViewersSheet';
import { SeatInviteBanner, type SeatInvitePayload } from '../components/party/SeatInviteBanner';
import { PartyFloatingWidget } from '../components/party/PartyFloatingWidget';
import { HostToolsSheet, PARTY_BOTTOM_ICONS } from '../components/party/HostToolsSheet';
import { PkTypesSheet } from '../components/party/PkTypesSheet';
import { useFloatingGifts, FloatingGifts } from '../components/party/FloatingGifts';
import { Loading } from '../components/ui';
import { GenderSelectionModal } from '../components/user';
import { MessageInput, GiftOverlay, NotificationOverlay } from '../components/live';
import type { RoomNotification } from '../components/live/types';
import { GiftPanel } from '../components/stream';
import type { GiftBurst } from '../components/live/GiftOverlay';
import { compactNumber, initial } from '../lib/time';
import { useAgora } from '../hooks/useAgora';

const AGORA_APP_ID = import.meta.env.VITE_AGORA_APP_ID || '920b9d6ba006455f84f6a7106ea67a98';

type ChatFilter = 'all' | 'room' | 'chat';

interface RoomMessage {
  id: string;
  kind: 'join' | 'chat' | 'win';
  nickname: string;
  level?: number;
  text?: string;
  amount?: number;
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
  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewersList, setViewersList] = useState<RoomViewerItem[]>([]);
  const [viewersLoading, setViewersLoading] = useState(false);
  const [pendingSeatInvite, setPendingSeatInvite] = useState<SeatInvitePayload | null>(null);
  const [showHostCloseConfirm, setShowHostCloseConfirm] = useState(false);
  const [roomClosedPopupMessage, setRoomClosedPopupMessage] = useState<string | null>(null);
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
  const { joinChannel, toggleMic, micOn, error: agoraError, leaveChannel, remoteUsers } = useAgora();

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
      joinChannel({
        appId: AGORA_APP_ID,
        channel: room.agoraChannel,
        token: room.agoraToken,
        role: isHost ? 'host' : 'audience',
        videoEnabled: false,
        initialMicOn: isHost ? true : false,
      }).catch(console.error);
    }
  }, [room?.agoraChannel, room?.agoraToken, isHost, joinChannel]);

  // Clean up Agora audio session only on unmount of PartyRoom
  useEffect(() => {
    return () => {
      leaveChannel();
    };
  }, [leaveChannel]);

  // Force mic off if user is not host and not seated, or if their seat is muted by the host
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
    }
  }, [room, isSeated, isMySeatMuted, isHost, micOn, socket, id, toggleMic]);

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
        kind: 'chat',
        nickname: p?.nickname ?? 'Someone',
        level: p?.level || 1,
        text: p?.message,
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
        } else if (foundSeat.isMuted) {
          toggleMic(false).catch(console.error);
        }
      }
    };
    const onUserKicked = (p: any) => {
      const myId = String(user?._id || (user as any)?.id || '');
      if (p?.userId && String(p.userId) === myId) {
        showToast('You were kicked from the seat by the host', 'info');
        toggleMic(false).catch(console.error);
        if (socket && id) {
          socket.emit('room:mic-toggle', { roomId: id, enabled: false });
        }
      }
    };
    const onUserStand = (p: any) => {
      const myId = String(user?._id || (user as any)?.id || '');
      if (p?.userId && String(p.userId) === myId) {
        toggleMic(false).catch(console.error);
        if (socket && id) {
          socket.emit('room:mic-toggle', { roomId: id, enabled: false });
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
      const senderName = p?.senderName ?? 'Someone';
      push({ id: `${Date.now()}-g`, kind: 'chat', nickname: senderName, text: `Sent ${count}x ${giftName}!` });
      if (p?.gift) {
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
      const notifId = `${Date.now()}-${Math.random()}`;
      setNotifications((prev) => [
        ...prev.slice(-4),
        { id: notifId, kind: 'gift', text: `${senderName} sent ${count}x ${giftName}!`, avatar: p?.senderAvatar },
      ]);
      setTimeout(() => {
        setNotifications((prev) => prev.filter((n) => n.id !== notifId));
      }, 5000);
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
        setRoomClosedPopupMessage(p?.message || 'The host has permanently closed this party room.');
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
        if (p.approved) {
          showToast(p.message || `Host approved your request for Seat ${p.seatIndex}!`, 'success');
        } else {
          showToast(p.message || `Host declined your request to sit on Seat ${p.seatIndex}.`, 'error');
        }
      }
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

    socket.on('room:mic-changed', onMicChanged);
    socket.on('room:viewer-count', onViewerCount);
    socket.on('room:gift', onGift);
    socket.on('notification:new', onGiftNotif);
    socket.on('room:closed', onClosed);
    socket.on('room:ended', onClosed);
    socket.on('room:love', onLove);
    socket.on('room:viewers:list', onViewersList);
    socket.on('room:seat:invited', onSeatInvited);
    socket.on('room:seat:invite-error', onSeatInviteError);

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
      socket.off('room:viewer-count', onViewerCount);
      socket.off('room:gift', onGift);
      socket.off('notification:new', onGiftNotif);
      socket.off('room:closed', onClosed);
      socket.off('room:ended', onClosed);
      socket.off('room:love', onLove);
      socket.off('room:viewers:list', onViewersList);
      socket.off('room:seat:invited', onSeatInvited);
      socket.off('room:seat:invite-error', onSeatInviteError);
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
          if (socket && id) {
            socket.emit('room:mic-toggle', { roomId: id, enabled: false });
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

    // Seat is empty. Host always stays on the host seat.
    if (isHost) {
      showToast('Host stays on the host seat', 'info');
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
    try {
      await partyApi.closeRoom(id);
    } catch {
      await partyApi.leaveRoom(id).catch(() => {});
    }
    showToast('Party room closed permanently', 'success');
    closeParty();
    if (onCloseProp) {
      onCloseProp();
    } else {
      navigate('/party', { replace: true });
    }
  }, [id, showToast, closeParty, onCloseProp, navigate]);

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
    if (key === 'pk') {
      setToolsOpen(false);
      setPkOpen(true);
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

  const handleSendMessage = (text: string) => {
    if (!id || !socket) return;
    socket.emit('room:message', { roomId: id, message: text });
    setMessages((prev) => [...prev.slice(-40), {
      id: `${Date.now()}-self`,
      kind: 'chat',
      nickname: user?.nickname ?? 'Me',
      text
    }]);
  };

  const handleSendGift = async (gift: any, quantity: number = 1) => {
    const receiverId = room?.ownerId?._id;
    if (!receiverId) {
      showToast('Party host unavailable', 'error');
      return;
    }
    if (user && receiverId === user._id) {
      showToast('You cannot send a gift to yourself', 'error');
      return;
    }

    try {
      const { data } = await giftsApi.send(receiverId, gift._id, quantity, 'party');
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
      if (socket && id) {
        socket.emit('room:gift', {
          roomId: id,
          giftId: gift._id,
          receiverId,
          count: quantity,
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

      setGiftPanelOpen(false);
      const costDiamonds = (gift.priceDiamonds || 0) * quantity;
      showToast(`Sent ${quantity}x ${gift.name}! (-${costDiamonds.toLocaleString()} Diamonds)`, 'success');
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to send gift', 'error');
      throw err;
    }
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

  return (
    <div className="h-[100dvh] max-h-[100dvh] bg-[#150B2E] flex flex-col relative overflow-hidden">
      {/* Locked Seat Join Request Banner for Host */}
      <SeatRequestBanner
        requester={pendingSeatRequest}
        onAccept={handleAcceptSeatRequest}
        onDecline={handleDeclineSeatRequest}
      />

      {/* ── Header (#17.1) ─────────────────────────────────────── */}
      <header className="px-3 pt-3 pb-2">
        <div className="flex items-center gap-2">
          {/* #18 — the host's own picture, never a fixed logo */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => {
              if (room?.ownerId?._id) {
                navigate(room.ownerId._id === user?._id ? '/profile' : `/user/${room.ownerId._id}`);
              }
            }}
            className="flex items-center gap-2 cursor-pointer active:opacity-80 transition-opacity min-w-0"
            title="View Host Profile"
          >
            <span className="w-9 h-9 rounded-full overflow-hidden bg-white/10 flex items-center justify-center shrink-0 ring-1 ring-white/20">
              {room?.ownerId?.avatar ? (
                <img src={room.ownerId.avatar} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-white text-xs font-bold">
                  {initial(room?.ownerId?.nickname)}
                </span>
              )}
            </span>

            <div className="min-w-0">
              <p className="text-white text-sm font-bold truncate hover:underline">
                {room?.ownerId?.nickname ?? room?.name ?? 'Party'}
              </p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLoveCount((c) => c + 1);
                  setLovedByMe(true);
                  if (socket && id) {
                    socket.emit('room:love', { roomId: id });
                  }
                }}
                aria-label="Send Love React"
                title="Tap to send Love"
                className={`text-[10px] flex items-center gap-1 px-1.5 py-0.5 rounded-full transition-all active:scale-125 ${
                  lovedByMe
                    ? 'text-pink-400 bg-pink-500/20 font-bold'
                    : 'text-white/70 hover:text-pink-400 bg-white/5'
                }`}
              >
                <Heart className={`w-3 h-3 ${lovedByMe ? 'text-pink-500' : ''}`} />
                {compactNumber(loveCount)}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setViewersOpen(true);
              if (socket && id) {
                setViewersLoading(true);
                socket.emit('room:viewers', { roomId: id });
              }
            }}
            aria-label="View party viewers"
            title="View party viewers"
            className="ml-auto h-8 px-2.5 rounded-full bg-white/10 text-white text-xs font-semibold flex items-center gap-1 shrink-0 hover:bg-white/20 active:scale-95 transition"
          >
            <Users className="w-3.5 h-3.5" />
            {compactNumber(room?.viewerCount ?? 0)}
          </button>

          <button
            onClick={handleMinimize}
            aria-label="Minimize party room"
            title="Minimize to floating window"
            className="w-8 h-8 rounded-full bg-white/10 text-white flex items-center justify-center shrink-0 active:scale-95 transition-transform hover:bg-white/20"
          >
            <MinimizeIcon className="w-4 h-4" />
          </button>

          <button
            onClick={handleCloseParty}
            aria-label="Close party room"
            title="Leave party"
            className="w-8 h-8 rounded-full bg-white/10 text-white flex items-center justify-center shrink-0 active:scale-95 transition-transform hover:bg-red-500/30"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Second line — hour progress + rule + id */}
        <div className="flex items-center gap-2 mt-2">
          <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div className="h-full w-[8%] rounded-full bg-gradient-to-r from-[#F5C518] to-[#FF8A2A]" />
          </div>
          <button className="h-6 px-2 rounded-full bg-white/10 text-white/80 text-[10px] font-semibold">
            Rule
          </button>
          <span className="text-[10px] text-white/50">ID {room?._id?.slice(-8) ?? '—'}</span>
        </div>
      </header>

      {/* ── Promo banner (#17.2) ───────────────────────────────── */}
      <div className="flex items-center gap-2 px-3 pb-3">
        <button className="h-8 px-3 rounded-full bg-white/10 text-white text-xs font-semibold flex items-center gap-1">
          <Star className="w-3.5 h-3.5 text-[#F5C518]" /> Make A Wish
        </button>
        <div className="flex-1 h-8 rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] flex items-center px-3">
          <p className="text-[11px] text-white font-semibold truncate">
            {room?.announcement || '#Share Your Glory Moments'}
          </p>
        </div>
      </div>

      {/* ── Seat board (#17.3) ──────────────────────────────── */}
      <div className="px-3">
        <SeatBoard
          host={room?.ownerId}
          seats={room?.seats ?? []}
          seatCount={
            room?.seatCount && room.seatCount <= 16
              ? (room.seats && room.seats.length > 0 ? Math.min(room.seatCount, room.seats.length) : room.seatCount)
              : (room?.seats && room.seats.length > 0 ? room.seats.length : 8)
          }
          pendingSeatIndex={pendingRequestedSeatIndex}
          onSeatPress={handleSeatPress}
          onHostPress={() => room?.ownerId?._id && navigate(room.ownerId._id === user?._id ? '/profile' : `/user/${room.ownerId._id}`)}
        />
      </div>

      {/* ── Win bar (#17.4) ────────────────────────────────────── */}
      {latestWin && (
        <div className="mx-3 mt-3 h-9 rounded-full bg-gradient-to-r from-[#F5C518] to-[#FF8A2A] flex items-center px-3 gap-2 overflow-hidden">
          <span className="text-sm">🎉</span>
          <p className="text-[12px] font-bold text-[#2A1655] truncate">
            {latestWin.nickname} won {compactNumber(latestWin.amount ?? 0)}
          </p>
        </div>
      )}

      {/* ── Warning (#17.5) ────────────────────────────────────── */}
      <p className="px-4 pt-3 text-[10px] text-[#5EE7F0]/80 leading-relaxed">
        Pornography, violence and other illegal content are strictly prohibited in this room.
      </p>

      {/* ── Chat filter + messages (#17.6, #17.7) ──────────────── */}
      <div className="flex-1 min-h-0 flex gap-2 px-3 pt-1.5 pb-1.5 items-end overflow-hidden">
        <div className="flex flex-col gap-1 shrink-0 mb-1">
          {(['all', 'room', 'chat'] as ChatFilter[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-full py-2 px-1 flex items-center justify-center transition-all ${
                filter === key ? 'bg-[#5b5cff] shadow-md' : 'bg-white/10 hover:bg-white/20'
              }`}
            >
              <span className={`text-[10px] font-bold tracking-widest uppercase [writing-mode:vertical-lr] ${
                filter === key ? 'text-white' : 'text-white/60'
              }`}>
                {key}
              </span>
            </button>
          ))}
        </div>

        <div className="flex-1 h-full overflow-y-auto space-y-1.5 no-scrollbar">
          {visibleMessages.length === 0 ? (
            <p className="text-[11px] text-white/40 pt-2">Say hello to the room…</p>
          ) : (
            visibleMessages.map((msg) => (
              <p key={msg.id} className="text-[12px] leading-snug">
                {msg.kind === 'join' ? (
                  <span className="text-[#F5C518]">
                    {msg.level != null && (
                      <span className="mr-1 px-1 rounded bg-white/15 text-white text-[10px]">
                        Lv.{msg.level}
                      </span>
                    )}
                    <span
                      role={msg.userId ? 'button' : undefined}
                      onClick={() => {
                        if (msg.userId) {
                          navigate(msg.userId === user?._id ? '/profile' : `/user/${msg.userId}`);
                        }
                      }}
                      className={msg.userId ? 'cursor-pointer hover:underline font-bold' : ''}
                    >
                      {msg.nickname}
                    </span>{' '}
                    joined
                  </span>
                ) : msg.kind === 'win' ? (
                  <span className="text-[#FFB020]">
                    🎉 {msg.nickname} won {compactNumber(msg.amount ?? 0)}
                  </span>
                ) : (
                  <span className="text-white/90">
                    <span
                      role={msg.userId ? 'button' : undefined}
                      onClick={() => {
                        if (msg.userId) {
                          navigate(msg.userId === user?._id ? '/profile' : `/user/${msg.userId}`);
                        }
                      }}
                      className={`text-[#9BB4FF] font-semibold ${msg.userId ? 'cursor-pointer hover:underline' : ''}`}
                    >
                      {msg.nickname}:{' '}
                    </span>
                    {msg.text}
                  </span>
                )}
              </p>
            ))
          )}
        </div>
      </div>

      {/* ── Bottom bar, Chat & icons (#17.8) ────────────────────────── */}
      <div className="shrink-0 flex items-center gap-2 px-3 py-2.5 safe-bottom border-t border-white/10 bg-[#150B2E]/95">
        <MessageInput onSend={handleSendMessage} />
        <div className="flex items-center gap-1.5 shrink-0">
          {isSeated && (
            <button
              onClick={handleToggleMic}
              className={`relative w-9 h-9 rounded-full flex items-center justify-center transition-all ${
                isMySeatMuted
                  ? 'bg-red-500/20 text-red-400 border border-red-500/40 opacity-70'
                  : micOn
                    ? 'bg-white/10 text-white'
                    : 'bg-red-500/80 text-white'
              }`}
              aria-label={isMySeatMuted ? 'Mic Muted (Host Muted)' : micOn ? 'Mute' : 'Unmute'}
              title={isMySeatMuted ? 'Seat muted by host' : (micOn ? 'Mute Mic' : 'Unmute Mic')}
            >
              {(isMySeatMuted || !micOn) ? (
                <PiMicrophoneSlashFill className="w-[18px] h-[18px] text-white" />
              ) : (
                <PiMicrophoneFill className="w-[18px] h-[18px] text-white" />
              )}
            </button>
          )}
          
          <button
            onClick={() => setToolsOpen(true)}
            aria-label="Tools"
            className="relative w-9 h-9 rounded-full bg-white/10 flex items-center justify-center"
          >
            <PiSlidersFill className="w-[18px] h-[18px] text-white" />
            <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-status-live" />
          </button>

          <button
            onClick={() => setGiftPanelOpen(true)}
            aria-label="Send Gift"
            className="relative w-9 h-9 rounded-full bg-gradient-to-tr from-[#FF3B7F] to-[#FF6E9F] flex items-center justify-center shadow-lg shadow-pink-500/30 active:scale-95 transition-transform"
          >
            <Gift className="w-[18px] h-[18px] text-white" />
          </button>
        </div>
      </div>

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
      <PkTypesSheet isOpen={pkOpen} onClose={() => setPkOpen(false)} roomId={id} />

      {/* Gift Panel Overlay */}
      {giftPanelOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setGiftPanelOpen(false)} />
          <div className="relative w-full max-w-md bg-[#1A1A1A] rounded-t-sheet max-h-[80vh] flex flex-col animate-slide-up pb-safe">
             <div className="flex items-center justify-between px-4 h-14 shrink-0">
                <h3 className="text-base font-bold text-white">Send Gift</h3>
                <button onClick={() => setGiftPanelOpen(false)} aria-label="Close" className="text-white/60 p-1"><X className="w-5 h-5" /></button>
             </div>
             <div className="flex-1 overflow-y-auto">
               <GiftPanel receiverId={room?.ownerId?._id ?? ''} onSend={handleSendGift} />
             </div>
          </div>
        </div>
      )}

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
        onKick={async (seatIndex, nickname) => {
          if (!id) return;
          const res = await optional(partyApi.kickSeat(id, seatIndex)).catch(() => null);
          if (res?.success) showToast(`${nickname} kicked`, 'success');
          else showToast(res?.error || 'Failed to kick member', 'error');
        }}
      />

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

      {/* Audience Party Closed Popup */}
      {roomClosedPopupMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-fade-in">
          <div className="w-full max-w-sm bg-[#1F133D] border border-white/15 rounded-3xl p-6 shadow-2xl text-center">
            <h3 className="text-lg font-extrabold text-white">Party Room Closed</h3>
            <p className="text-xs text-white/75 mt-2 leading-relaxed">
              {roomClosedPopupMessage}
            </p>
            <button
              type="button"
              onClick={() => {
                setRoomClosedPopupMessage(null);
                closeParty();
                if (onCloseProp) {
                  onCloseProp();
                } else {
                  navigate('/party', { replace: true });
                }
              }}
              className="mt-5 w-full h-11 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 text-white font-bold text-sm shadow-lg active:scale-95 transition"
            >
              OK, Exit
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
