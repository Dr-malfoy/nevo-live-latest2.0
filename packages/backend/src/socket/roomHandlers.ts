import { Socket } from 'socket.io';
import { getIO } from '.';
import { User, Gift, Room } from '../models';
import { userIdToAgoraUid } from '../controllers/room.controller';
import { roomFeedService } from '../services/roomFeed.service';
import { roomOverlayService } from '../services/roomOverlay.service';

export const broadcastViewerCount = async (roomId: string) => {
  try {
    const io = getIO();
    const sockets = await io.in(`room:${roomId}`).fetchSockets();
    const count = sockets.length;
    io.to(`room:${roomId}`).emit('room:viewer-count', { count });
    await Room.updateOne({ _id: roomId }, { viewerCount: count }).catch(() => {});
    roomOverlayService.emitThrottledViewersUpdate('party', String(roomId)).catch(() => {});
    return count;
  } catch {
    return 0;
  }
};

const getUserProfile = async (userId?: string) => {
  if (!userId) return { userId: undefined as string | undefined, nickname: 'Guest', avatar: '', level: 1 };
  const u = await User.findById(userId).select('nickname avatar level').lean();
  return { userId, nickname: u?.nickname || 'Guest', avatar: u?.avatar || '', level: u?.level || 1 };
};

const roomRecentJoinsMap = new Map<string, number>();

setInterval(() => {
  const cutoff = Date.now() - 30000;
  for (const [key, ts] of roomRecentJoinsMap.entries()) {
    if (ts < cutoff) roomRecentJoinsMap.delete(key);
  }
}, 300000);

export const registerRoomHandlers = (socket: Socket): void => {
  socket.on('room:join', async ({ roomId, seatIndex }) => {
    if (!roomId) return;
    socket.join(`room:${roomId}`);
    const { userId, nickname, avatar, level } = await getUserProfile(socket.data.user?.userId);

    const joinKey = `${userId || socket.id}:${roomId}`;
    const now = Date.now();
    const lastJoin = roomRecentJoinsMap.get(joinKey) || 0;
    const isDuplicate = now - lastJoin < 3500;
    roomRecentJoinsMap.set(joinKey, now);

    if (!isDuplicate) {
      socket.to(`room:${roomId}`).emit('room:user-joined', {
        seatIndex,
        user: {
          userId,
          nickname,
          avatar,
          level,
        },
        nickname,
        level,
      });
    }
    const count = await broadcastViewerCount(roomId);
    socket.emit('room:viewer-count', { count });
  });

  socket.on('room:leave', async ({ roomId }) => {
    if (!roomId) return;
    socket.leave(`room:${roomId}`);
    socket.to(`room:${roomId}`).emit('room:user-left', {
      userId: socket.data.user?.userId,
    });
    await broadcastViewerCount(roomId);
  });

  socket.on('room:love', ({ roomId }) => {
    if (!roomId) return;
    socket.to(`room:${roomId}`).emit('room:love', {
      roomId,
      userId: socket.data.user?.userId,
      nickname: socket.data.user?.nickname,
    });
  });

  socket.on('room:mic-toggle', async ({ roomId, enabled }) => {
    if (!roomId) return;
    const userId = socket.data.user?.userId;
    if (!userId) return;

    if (enabled) {
      try {
        const room = await Room.findById(roomId).select('ownerId seats').lean();
        if (room) {
          const isHost = room.ownerId.toString() === userId;
          const isSeated = room.seats.some(
            (s) => s.userId && s.userId.toString() === userId && !s.isMuted
          );
          if (!isHost && !isSeated) {
            // User is not on a seat or their seat is muted! Deny mic.
            socket.emit('room:mic-changed', { userId, enabled: false });
            return;
          }
        }
      } catch (e) {
        console.warn('[roomHandlers] mic-toggle validation error:', e);
      }
    }

    socket.to(`room:${roomId}`).emit('room:mic-changed', {
      userId,
      enabled: Boolean(enabled),
    });
  });

  socket.on('room:chat', async ({ roomId, message, mentions }: { roomId?: string; message?: string; mentions?: unknown }) => {
    if (!roomId || !message) return;
    const { userId, nickname, avatar, level } = await getUserProfile(socket.data.user?.userId);
    const cleanMsg = String(message).slice(0, 500);
    const cleanMentions = Array.isArray(mentions)
      ? mentions.map((id) => String(id).trim()).filter(Boolean).slice(0, 20)
      : [];
    roomFeedService.recordChat('party', String(roomId), {
      userId: String(userId || ''),
      nickname,
      avatar,
      level,
      message: cleanMsg,
      mentions: cleanMentions.length > 0 ? cleanMentions : undefined,
    });
    const payload = {
      userId,
      nickname,
      avatar,
      level,
      message: cleanMsg,
      mentions: cleanMentions.length > 0 ? cleanMentions : undefined,
    };
    getIO().to(`room:${roomId}`).emit('room:chat-message', payload);
  });

  socket.on('room:message', async ({ roomId, message, mentions }: { roomId?: string; message?: string; mentions?: unknown }) => {
    if (!roomId || !message) return;
    const { userId, nickname, avatar, level } = await getUserProfile(socket.data.user?.userId);
    const cleanMsg = String(message).slice(0, 500);
    const cleanMentions = Array.isArray(mentions)
      ? mentions.map((id) => String(id).trim()).filter(Boolean).slice(0, 20)
      : [];
    roomFeedService.recordChat('party', String(roomId), {
      userId: String(userId || ''),
      nickname,
      avatar,
      level,
      message: cleanMsg,
      mentions: cleanMentions.length > 0 ? cleanMentions : undefined,
    });
    const payload = {
      userId,
      nickname,
      avatar,
      level,
      message: cleanMsg,
      mentions: cleanMentions.length > 0 ? cleanMentions : undefined,
    };
    getIO().to(`room:${roomId}`).emit('room:message', payload);
  });

  socket.on('room:gift', async ({ roomId, giftId, receiverId, count = 1, clientGiftId, senderNickname }) => {
    if (!roomId || !giftId) return;
    try {
      const gift = await Gift.findById(giftId);
      const { userId, nickname, avatar } = await getUserProfile(socket.data.user?.userId);
      const resolvedName = (nickname && nickname !== 'Guest') ? nickname : (senderNickname || 'User');
      if (gift) {
         getIO().to(`room:${roomId}`).emit('room:gift', {
           clientGiftId,
           senderId: userId,
           senderName: resolvedName,
           avatar,
           receiverId,
           count: count || 1,
           gift: {
             _id: gift._id,
             name: gift.name,
             icon: gift.icon,
             priceDiamonds: gift.priceDiamonds,
             animation: gift.animation,
           },
         });
      }
    } catch (err) {
      console.error('room:gift error:', err);
    }
  });

  // User requests to sit on a locked seat
  socket.on('room:seat:request', async ({ roomId, seatIndex }) => {
    try {
      const userId = socket.data.user?.userId;
      if (!userId || !roomId || !seatIndex) return;

      const room = await Room.findById(roomId).select('ownerId seats status kickedFromBoard').lean();
      if (!room || room.status !== 'active') return;

      const isKicked = Array.isArray((room as any).kickedFromBoard) &&
        (room as any).kickedFromBoard.some((k: any) => k.toString() === String(userId));
      if (isKicked && room.ownerId.toString() !== String(userId)) {
        socket.emit('room:seat:response', {
          roomId,
          seatIndex: Number(seatIndex),
          requesterUserId: userId,
          approved: false,
          kicked: true,
          message: 'You were removed from the board. Only the Host can invite you back.',
        });
        return;
      }

      const profile = await getUserProfile(userId);

      // Emit to room (the host will receive this and show the request banner)
      getIO().to(`room:${roomId}`).emit('room:seat:requested', {
        roomId,
        hostId: room.ownerId.toString(),
        seatIndex: Number(seatIndex),
        requester: {
          userId,
          nickname: profile.nickname,
          avatar: profile.avatar,
          level: profile.level,
        },
      });
    } catch (err) {
      console.error('[roomHandlers] room:seat:request error:', err);
    }
  });

  // Host responds to the seat request (accept or reject)
  socket.on('room:seat:respond', async (payload: any) => {
    try {
      const roomId = payload?.roomId;
      const seatIndex = Number(payload?.seatIndex);
      const requesterUserId = payload?.requesterUserId || payload?.requesterId;
      const isApproved = payload?.approved === true || payload?.action === 'accept';
      const hostUserId = socket.data.user?.userId;

      if (!hostUserId || !roomId || !seatIndex || !requesterUserId) {
        return;
      }

      const room = await Room.findById(roomId);
      if (!room || room.status !== 'active') return;

      const hostId = room.ownerId.toString();
      if (hostId !== String(hostUserId)) {
        console.warn('[roomHandlers] room:seat:respond unauthorized by', hostUserId);
        return;
      }

      const profile = await getUserProfile(requesterUserId);

      if (isApproved) {
        const isKicked = Array.isArray(room.kickedFromBoard) &&
          room.kickedFromBoard.some((k) => k.toString() === String(requesterUserId));
        if (isKicked) {
          getIO().to(`user:${requesterUserId}`).emit('room:seat:response', {
            roomId,
            seatIndex,
            requesterUserId,
            approved: false,
            kicked: true,
            message: 'You were removed from the board. Only the Host can invite you back.',
          });
          return;
        }
        const seat = room.seats.find((s) => s.index === seatIndex);
        if (seat) {
          // If seat already occupied by someone else, inform requester
          if (seat.userId && seat.userId.toString() !== String(requesterUserId)) {
            getIO().to(`user:${requesterUserId}`).emit('room:seat:response', {
              roomId,
              seatIndex,
              requesterUserId,
              approved: false,
              message: `Seat ${seatIndex} was already occupied.`,
            });
            return;
          }

          // Remove user from any other seat in this room
          room.seats.forEach((s) => {
            if (s.userId?.toString() === String(requesterUserId)) {
              s.userId = undefined;
              (s as any).videoEnabled = false;
              (s as any).agoraUid = null;
            }
          });

          seat.userId = requesterUserId as any;
          (seat as any).videoEnabled = false;
          (seat as any).agoraUid = userIdToAgoraUid(String(requesterUserId));
          await room.save();

          const populated = await room.populate('seats.userId', 'uid nickname avatar');
          getIO().to(`room:${roomId}`).emit('room:seat:update', {
            roomId,
            seats: populated.seats,
          });

          // Notify directly and room
          getIO().to(`user:${requesterUserId}`).emit('room:seat:response', {
            roomId,
            seatIndex,
            requesterUserId,
            approved: true,
            message: `Host accepted your request to sit on Seat ${seatIndex}!`,
          });

          getIO().to(`room:${roomId}`).emit('room:seat:response', {
            roomId,
            seatIndex,
            requesterUserId,
            approved: true,
            message: `Host accepted ${profile.nickname}'s request to sit on Seat ${seatIndex}`,
          });
        }
      } else {
        // Declined
        getIO().to(`user:${requesterUserId}`).emit('room:seat:response', {
          roomId,
          seatIndex,
          requesterUserId,
          approved: false,
          message: `Host declined your request to sit on Seat ${seatIndex}.`,
        });

        getIO().to(`room:${roomId}`).emit('room:seat:response', {
          roomId,
          seatIndex,
          requesterUserId,
          approved: false,
          message: `Host declined Seat ${seatIndex} request.`,
        });
      }
    } catch (err) {
      console.error('[roomHandlers] room:seat:respond error:', err);
    }
  });

  // Fetch all current viewers in a party room
  socket.on('room:viewers', async ({ roomId }) => {
    if (!roomId) return;
    try {
      const io = getIO();
      const sockets = await io.in(`room:${roomId}`).fetchSockets();
      const userIdSet = new Set<string>();
      for (const s of sockets) {
        const uid = s.data.user?.userId;
        if (uid) userIdSet.add(String(uid));
      }
      const userIds = Array.from(userIdSet);
      const users = userIds.length > 0
        ? await User.find({ _id: { $in: userIds } }).select('uid nickname avatar level').lean()
        : [];
      socket.emit('room:viewers:list', { roomId, viewers: users });
    } catch (err) {
      console.error('[roomHandlers] room:viewers error:', err);
    }
  });

  // Host invites a viewer to sit on a (locked) seat
  socket.on('room:seat:invite', async ({ roomId, targetUserId, seatIndex }) => {
    const hostUserId = socket.data.user?.userId;
    if (!roomId || !targetUserId || !hostUserId) return;

    try {
      const room = await Room.findById(roomId).populate('ownerId', 'nickname avatar');
      if (!room) return;

      const ownerIdStr = typeof room.ownerId === 'object' && '_id' in (room.ownerId as any)
        ? (room.ownerId as any)._id.toString()
        : room.ownerId.toString();

      if (ownerIdStr !== hostUserId) return;

      // Pick requested seat or first empty locked guest seat (or any empty guest seat)
      let targetSeat = seatIndex
        ? room.seats.find((s) => s.index === Number(seatIndex) && !s.userId)
        : room.seats.find((s) => s.index > 1 && !s.userId && s.isLocked);
      if (!targetSeat && !seatIndex) {
        targetSeat = room.seats.find((s) => s.index > 1 && !s.userId);
      }

      if (!targetSeat) {
        socket.emit('room:seat:invite-error', { message: 'No empty guest seat available' });
        return;
      }

      const hostProfile = await getUserProfile(hostUserId);
      getIO().to(`user:${targetUserId}`).emit('room:seat:invited', {
        roomId,
        seatIndex: targetSeat.index,
        hostUserId,
        hostNickname: hostProfile.nickname,
        hostAvatar: hostProfile.avatar,
      });
    } catch (err) {
      console.error('[roomHandlers] room:seat:invite error:', err);
    }
  });

  // Invited user accepts or declines the host's seat invitation
  socket.on('room:seat:invite-respond', async ({ roomId, seatIndex, accepted }) => {
    const userId = socket.data.user?.userId;
    if (!roomId || !seatIndex || !userId) return;

    try {
      if (!accepted) {
        return;
      }

      const room = await Room.findById(roomId);
      if (!room) return;

      const seat = room.seats.find((s) => s.index === Number(seatIndex));
      if (!seat || seat.userId) {
        socket.emit('room:seat:invite-error', { message: `Seat ${seatIndex} is no longer available` });
        return;
      }

      // Allow re-entry upon accepting Host seat invitation: remove from kickedFromBoard
      if (Array.isArray(room.kickedFromBoard)) {
        room.kickedFromBoard = room.kickedFromBoard.filter(
          (k) => k.toString() !== String(userId)
        );
      }

      // Remove user from any other seat in this room first
      room.seats.forEach((s) => {
        if (s.userId && s.userId.toString() === userId) {
          s.userId = undefined;
          (s as any).isMuted = false;
          (s as any).videoEnabled = false;
          (s as any).agoraUid = null;
        }
      });

      seat.userId = userId as any;
      (seat as any).videoEnabled = false;
      (seat as any).agoraUid = userIdToAgoraUid(userId);
      await room.save();

      const populated = await room.populate('seats.userId', 'uid nickname avatar');
      getIO().to(`room:${room._id}`).emit('room:seat:update', {
        roomId: room._id,
        seats: populated.seats,
      });
      getIO().to(`user:${userId}`).emit('room:seat:kicked-cleared', {
        roomId: room._id,
        userId,
      });
    } catch (err) {
      console.error('[roomHandlers] room:seat:invite-respond error:', err);
    }
  });

  // Toggle live camera video on a Party seat (Host or Seated Guest)
  socket.on('room:video-toggle', async ({ roomId, enabled, agoraUid }) => {
    const userId = socket.data.user?.userId;
    if (!roomId || !userId) return;

    try {
      const room = await Room.findById(roomId);
      if (!room) return;

      const isHost = room.ownerId.toString() === userId;
      const seat = room.seats.find(
        (s) => (isHost && s.index === 1) || (s.userId && s.userId.toString() === userId)
      );
      if (!seat) return;

      const resolvedUid =
        typeof agoraUid === 'number' && Number.isFinite(agoraUid) && agoraUid > 0
          ? agoraUid
          : userIdToAgoraUid(userId);

      (seat as any).videoEnabled = Boolean(enabled);
      (seat as any).agoraUid = resolvedUid;
      await room.save();

      getIO().to(`room:${roomId}`).emit('room:video-changed', {
        roomId,
        userId,
        enabled: Boolean(enabled),
        agoraUid: resolvedUid,
      });
    } catch (err) {
      console.error('[roomHandlers] room:video-toggle error:', err);
    }
  });
};
