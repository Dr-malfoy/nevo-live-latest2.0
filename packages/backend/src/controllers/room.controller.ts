import { Request, Response, NextFunction } from 'express';
import { Room, User, Agency } from '../models';
import { sendSuccess, sendPaginated, sendError } from '../utils/response';
import { generateAgoraToken } from '../config/agora';
import { notificationService } from '../services/notification.service';

export const userIdToAgoraUid = (userId: string): number => {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = ((hash << 5) - hash + userId.charCodeAt(i)) | 0;
  }
  return 2000000 + (Math.abs(hash) % 90000000);
};

export const roomController = {
  async getFeed(req: Request, res: Response, next: NextFunction) {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;
      const { country, tab = 'party' } = req.query as any;
      const callerId = req.user?.userId;

      let followingSet = new Set<string>();
      if (callerId) {
        const caller = await User.findById(callerId).select('following');
        if (caller && caller.following) {
          followingSet = new Set(caller.following.map((f) => f.toString()));
        }
      }

      // Clean up any stale closed or owner-less rooms
      await Room.deleteMany({
        $or: [{ status: 'closed' }, { ownerId: null }, { ownerId: { $exists: false } }],
      }).catch(() => {});

      const filter: any = { status: 'active' };

      if (country) {
        const codes = String(country).split(',').map((c: string) => c.trim().toUpperCase()).filter(Boolean);
        if (codes.length > 0) {
          filter['country'] = { $in: codes };
        }
      }

      if (tab === 'following') {
        const followingArray = Array.from(followingSet);
        filter.$or = [
          { ownerId: { $in: followingArray } },
          { 'seats.userId': { $in: followingArray } },
        ];
      }

      const total = await Room.countDocuments(filter);
      const rooms = await Room.find(filter)
        .populate('ownerId', 'uid nickname avatar country')
        .populate('seats.userId', 'uid nickname avatar')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit);

      const validRooms = rooms.filter((room) => !!room.ownerId);

      const data = validRooms.map((room) => {
        const owner = room.ownerId as any;
        const activeSeats = (room.seats || []).filter((s) => s.userId);
        const memberAvatars = activeSeats
          .map((s: any) => (s.userId && typeof s.userId === 'object' ? s.userId.avatar : ''))
          .filter(Boolean);

        const followingInside =
          (owner?._id && followingSet.has(owner._id.toString())) ||
          activeSeats.some(
            (s: any) => s.userId?._id && followingSet.has(s.userId._id.toString())
          );

        return {
          _id: room._id,
          name: room.name,
          description: room.description,
          thumbnail: (room as any).cover || owner?.avatar || '',
          owner,
          memberCount: activeSeats.length,
          viewerCount: Math.max(room.viewerCount || 0, activeSeats.length, 1),
          memberAvatars,
          tag: { type: 'chat', label: room.isPrivate ? 'Private' : ((room as any).category || 'Chatting') },
          followingInside,
          isPrivate: room.isPrivate || false,
        };
      });

      sendPaginated(res, data, total, page, limit);
    } catch (error) {
      next(error);
    }
  },

  async listRooms(req: Request, res: Response, next: NextFunction) {
    try {
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;

      await Room.deleteMany({
        $or: [{ status: 'closed' }, { ownerId: null }, { ownerId: { $exists: false } }],
      }).catch(() => {});
      const filter = { status: 'active' };
      const total = await Room.countDocuments(filter);
      const rooms = await Room.find(filter)
        .populate('ownerId', 'uid nickname avatar')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit);

      const validRooms = rooms.filter((room) => !!room.ownerId);

      sendPaginated(res, validRooms, total, page, limit);
    } catch (error) {
      next(error);
    }
  },

  async createRoom(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await User.findById(req.user!.userId).select('gender');
      if (!user?.gender || user.gender === 'unspecified') {
        sendError(res, 'Gender selection is mandatory before creating a party room. Please select your gender in profile.', 400);
        return;
      }

      const { name, description, seatCount, layout, mode, cover, category, isPrivate, password } = req.body;
      let parsedLayout: '4' | '9' | 'featured' | '16' = '4';
      let parsedSeatCount = 4;
      if (layout === '4') {
        parsedLayout = '4';
        parsedSeatCount = 4;
      } else if (layout === '9') {
        parsedLayout = '9';
        parsedSeatCount = 9;
      } else if (layout === 'featured') {
        parsedLayout = 'featured';
        parsedSeatCount = 8;
      } else if (layout === '16') {
        parsedLayout = '16';
        parsedSeatCount = 16;
      } else {
        const sc = Number(seatCount);
        if (sc === 4) {
          parsedLayout = '4';
          parsedSeatCount = 4;
        } else if (sc === 9) {
          parsedLayout = '9';
          parsedSeatCount = 9;
        } else if (sc === 16) {
          parsedLayout = '16';
          parsedSeatCount = 16;
        } else {
          parsedLayout = 'featured';
          parsedSeatCount = 8;
        }
      }

      const parsedMode: 'video' | 'voice' = mode === 'video' ? 'video' : 'voice';
      const roomIsPrivate = Boolean(isPrivate);
      const roomPassword = roomIsPrivate && password ? String(password).trim() : undefined;

      if (roomIsPrivate && !roomPassword) {
        sendError(res, 'Password is required for a private party room', 400);
        return;
      }

      // Clean up any previous rooms created by this user
      await Room.deleteMany({ ownerId: req.user!.userId });

      const hostAgoraUid = userIdToAgoraUid(req.user!.userId);
      const seats = Array.from({ length: parsedSeatCount }, (_, i) => ({
        index: i + 1,
        userId: i === 0 ? (req.user!.userId as any) : null,
        isLocked: i === 0, // First seat is host seat
        videoEnabled: i === 0 ? parsedMode === 'video' : false,
        agoraUid: i === 0 ? hostAgoraUid : null,
      }));

      const room = await Room.create({
        ownerId: req.user!.userId,
        name: name || 'Party Room',
        description: description || '',
        cover: typeof cover === 'string' ? cover : '',
        category: typeof category === 'string' && category.trim() ? category.trim() : 'Chatting',
        layout: parsedLayout,
        mode: parsedMode,
        seats,
        seatCount: parsedSeatCount,
        kickedFromBoard: [],
        isPrivate: roomIsPrivate,
        password: roomPassword,
        status: 'active',
      });

      const populated = await room.populate('ownerId', 'uid nickname avatar');

      // Notify followers and agency members about party room creation
      try {
        User.findById(req.user!.userId)
          .select('followers nickname avatar agencyId')
          .lean()
          .then(async (userDoc: any) => {
            if (!userDoc) return;
            const notifiedUserIds = new Set<string>();

            // 1. Notify followers
            if (userDoc.followers && userDoc.followers.length > 0) {
              for (const followerId of userDoc.followers) {
                const fIdStr = followerId.toString();
                if (fIdStr === req.user!.userId) continue;
                notifiedUserIds.add(fIdStr);
                notificationService
                  .createNotification({
                    userId: fIdStr,
                    type: 'live_started',
                    title: '🎉 Party Room Created',
                    message: `${userDoc.nickname || 'Someone you follow'} created a party room: "${name || 'Party Room'}"`,
                    senderId: req.user!.userId,
                    senderInfo: { nickname: userDoc.nickname, avatar: userDoc.avatar },
                    targetUrl: `/party/${room._id}`,
                    data: { roomId: room._id.toString(), type: 'party' },
                  })
                  .catch(() => {});
              }
            }

            // 2. Notify agency members & agent
            if (userDoc.agencyId) {
              try {
                const agency = await Agency.findById(userDoc.agencyId).select('agentId hosts name').lean();
                if (agency) {
                  const targetIds = new Set<string>();
                  if (agency.agentId) targetIds.add(agency.agentId.toString());
                  if (Array.isArray(agency.hosts)) {
                    agency.hosts.forEach((h: any) => targetIds.add(h.toString()));
                  }
                  for (const targetId of targetIds) {
                    if (targetId === req.user!.userId || notifiedUserIds.has(targetId)) continue;
                    notifiedUserIds.add(targetId);
                    notificationService
                      .createNotification({
                        userId: targetId,
                        type: 'live_started',
                        title: `🏢 Agency Party: ${userDoc.nickname || 'Host'}`,
                        message: `${userDoc.nickname || 'Host'} from your agency created a party room: "${name || 'Party Room'}"`,
                        senderId: req.user!.userId,
                        senderInfo: { nickname: userDoc.nickname, avatar: userDoc.avatar },
                        targetUrl: `/party/${room._id}`,
                        data: { roomId: room._id.toString(), isAgency: 'true', type: 'party' },
                      })
                      .catch(() => {});
                  }
                }
              } catch {}
            }
          })
          .catch(() => {});
      } catch {}

      sendSuccess(res, populated, 'Room created', 201);
    } catch (error) {
      next(error);
    }
  },

  async closeRoom(req: Request, res: Response, next: NextFunction) {
    try {
      const room = await Room.findById(req.params.id);
      if (!room) {
        const io = req.app.get('io');
        if (io) {
          io.to(`room:${req.params.id}`).emit('room:closed', { roomId: String(req.params.id), message: 'Host closed the party room permanently' });
          io.emit('room:deleted', { roomId: String(req.params.id) });
        }
        sendSuccess(res, null, 'Room already closed or deleted');
        return;
      }

      const userId = req.user!.userId;
      if (room.ownerId.toString() !== userId && !req.user?.isAdmin) {
        sendError(res, 'Only the host can close this room permanently', 403);
        return;
      }

      const totalGifts = Number((room as any).totalGifts || 0);
      const giftEarnings70 = Math.floor(totalGifts * 0.7);
      const viewerCount = Math.max(0, Number(room.viewerCount || 0));
      const createdAtMs = (room as any).createdAt ? new Date((room as any).createdAt).getTime() : Date.now();
      const durationSeconds = Math.max(0, Math.floor((Date.now() - createdAtMs) / 1000));
      const summaryStats = {
        totalGifts,
        giftEarnings70,
        viewerCount,
        durationSeconds,
        roomTitle: (room as any).title || room.name || 'Party Room',
      };

      await Room.deleteOne({ _id: room._id });

      const io = req.app.get('io');
      if (io) {
        io.to(`room:${room._id}`).emit('room:closed', {
          roomId: String(room._id),
          message: 'Host closed the party room permanently',
          stats: summaryStats,
        });
        io.emit('room:deleted', { roomId: String(room._id) });
      }

      sendSuccess(res, { stats: summaryStats }, 'Party room permanently closed');
    } catch (error) {
      next(error);
    }
  },

  async getRoom(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.params.id || req.params.id.length !== 24) {
        sendError(res, 'Party room not found', 404);
        return;
      }

      const room = await Room.findById(req.params.id)
        .select('+password')
        .populate('ownerId', 'uid nickname avatar')
        .populate('seats.userId', 'uid nickname avatar');
      if (!room || room.status === 'closed' || !room.ownerId) {
        if (room && !room.ownerId) {
          await Room.deleteOne({ _id: room._id }).catch(() => {});
        }
        sendError(res, 'Party room not found or has been closed', 404);
        return;
      }

      const callerId = req.user?.userId;
      const hostId = typeof room.ownerId === 'object' && '_id' in (room.ownerId as any)
        ? (room.ownerId as any)._id.toString()
        : room.ownerId.toString();
      const isHost = callerId && hostId === callerId;

      if (room.isPrivate && room.password && !isHost) {
        const providedPassword = (req.query.password as string) || (req.headers['x-room-password'] as string);
        if (!providedPassword || providedPassword.trim() !== room.password.trim()) {
          sendError(res, 'Private room requires password', 403, {
            requiresPassword: true,
            isPrivate: true,
            roomId: room._id,
            roomName: room.name,
            owner: room.ownerId,
          });
          return;
        }
      }

      // Self-heal: Deduplicate seats if any user occupies multiple seats
      const seen = new Set<string>();
      let changed = false;
      for (const seat of room.seats) {
        if (seat.userId) {
          const uidStr = typeof seat.userId === 'object' && '_id' in (seat.userId as any)
            ? (seat.userId as any)._id.toString()
            : seat.userId.toString();
          if (seen.has(uidStr)) {
            seat.userId = undefined;
            changed = true;
          } else {
            seen.add(uidStr);
          }
        }
      }
      if (changed) {
        await room.save();
        await room.populate('seats.userId', 'uid nickname avatar');
      }

      const channelName = `room_${room._id}`;
      const callerAgoraUid = callerId ? userIdToAgoraUid(callerId) : 0;
      const token = generateAgoraToken(channelName, callerAgoraUid, 'publisher');

      const io = req.app.get('io');
      let liveViewerCount = room.viewerCount || 0;
      if (io) {
        const sockets = await io.in(`room:${room._id}`).fetchSockets();
        // If sockets are connected, use the socket count; otherwise fallback to seated users or at least 1 (the joining user)
        const activeSeatsCount = (room.seats || []).filter((s) => s.userId).length;
        liveViewerCount = Math.max(sockets.length, activeSeatsCount, 1);
      } else {
        const activeSeatsCount = (room.seats || []).filter((s) => s.userId).length;
        liveViewerCount = Math.max(room.viewerCount || 0, activeSeatsCount, 1);
      }

      const data = room.toObject() as any;
      delete data.password;
      data.kickedFromBoard = Array.isArray(data.kickedFromBoard)
        ? data.kickedFromBoard.map((k: any) => k.toString())
        : [];
      if (Array.isArray(data.seats)) {
        data.seats = data.seats.map((s: any) => {
          if (s.userId) {
            const uidStr = typeof s.userId === 'object' && '_id' in s.userId
              ? s.userId._id.toString()
              : s.userId.toString();
            return {
              ...s,
              agoraUid: s.agoraUid || userIdToAgoraUid(uidStr),
            };
          }
          return s;
        });
      }

      sendSuccess(res, {
        ...data,
        viewerCount: liveViewerCount,
        agoraChannel: channelName,
        agoraToken: token,
        agoraUid: callerAgoraUid,
      });
    } catch (error) {
      next(error);
    }
  },

  async verifyPassword(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.params.id || req.params.id.length !== 24) {
        sendError(res, 'Party room not found', 404);
        return;
      }

      const room = await Room.findById(req.params.id).select('+password');
      if (!room || room.status === 'closed') {
        sendError(res, 'Room not found or closed', 404);
        return;
      }

      if (!room.isPrivate || !room.password) {
        sendSuccess(res, { valid: true }, 'Room is public');
        return;
      }

      const callerId = req.user?.userId;
      const isHost = callerId && room.ownerId.toString() === callerId;
      if (isHost) {
        sendSuccess(res, { valid: true }, 'Host authorized');
        return;
      }

      const { password } = req.body;
      if (password && String(password).trim() === room.password.trim()) {
        sendSuccess(res, { valid: true }, 'Password verified');
      } else {
        sendError(res, 'Incorrect room password', 401);
      }
    } catch (error) {
      next(error);
    }
  },

  async joinRoom(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await User.findById(req.user!.userId).select('gender');
      if (!user?.gender || user.gender === 'unspecified') {
        sendError(res, 'Gender selection is mandatory before joining a party room. Please select your gender in profile.', 400);
        return;
      }

      const room = await Room.findById(req.params.id).select('+password');
      if (!room) {
        sendError(res, 'Room not found', 404);
        return;
      }

      if (room.status === 'closed') {
        sendError(res, 'This room has been closed', 403);
        return;
      }

      const userId = req.user!.userId;
      const isHost = room.ownerId.toString() === userId;

      if (!isHost && room.kickedFromBoard?.some((k) => k.toString() === userId)) {
        sendError(res, 'You were removed from the board. Only the Host can invite you back.', 403);
        return;
      }

      if (room.isPrivate && room.password && !isHost) {
        const providedPassword = (req.body.password as string) || (req.headers['x-room-password'] as string);
        if (!providedPassword || providedPassword.trim() !== room.password.trim()) {
          sendError(res, 'Incorrect room password', 403);
          return;
        }
      }

      // Host already occupies seat 1; do not assign host to a guest seat
      if (isHost) {
        const populated = await room.populate('seats.userId', 'uid nickname avatar');
        sendSuccess(res, populated);
        return;
      }

      // Deduplicate: If user is ALREADY seated in this room, do not assign another seat!
      const existingSeat = room.seats.find(
        (s) => s.userId && s.userId.toString() === userId
      );

      if (existingSeat) {
        const populated = await room.populate('seats.userId', 'uid nickname avatar');
        sendSuccess(res, populated);
        return;
      }

      // Do NOT auto-seat viewers when joining/viewing a room.
      // Only seat if a specific valid seatIndex was explicitly requested.
      const requestedSeatIndex = typeof req.body.seatIndex === 'number' ? req.body.seatIndex : null;
      if (requestedSeatIndex !== null) {
        const isKicked = room.kickedFromBoard?.some((k) => k.toString() === userId);
        if (isKicked) {
          sendError(res, 'You were removed from the board. Only the Host can invite you back.', 403);
          return;
        }
      }
      let seat = requestedSeatIndex !== null ? room.seats.find((s) => s.index === requestedSeatIndex) : undefined;

      if (seat && !seat.userId && !seat.isLocked) {
        seat.userId = userId as any;
        await room.save();
      } else {
        seat = undefined;
      }

      const populated = await room.populate('seats.userId', 'uid nickname avatar');

      // Emit socket event
      const io = req.app.get('io');
      if (io && seat) {
        io.to(`room:${room._id}`).emit('room:seat:update', { roomId: room._id, seats: populated.seats });
      }

      sendSuccess(res, populated);
    } catch (error) {
      next(error);
    }
  },

  async leaveRoom(req: Request, res: Response, next: NextFunction) {
    try {
      const room = await Room.findById(req.params.id);
      if (!room) {
        sendSuccess(res, null, 'Party room already closed or left');
        return;
      }

      const userId = req.user!.userId;
      const isHost = room.ownerId.toString() === userId;

      if (!isHost && room.kickedFromBoard?.some((k) => k.toString() === userId)) {
        sendError(res, 'You were removed from the board. Only the Host can invite you back.', 403);
        return;
      }

      if (isHost) {
        // Host navigating away does NOT destroy the party room.
        // Explicit room closure is done via closeRoom (DELETE /rooms/:id).
        sendSuccess(res, null, 'Host left room view');
        return;
      }

      const seat = room.seats.find(
        (s) => s.userId?.toString() === userId
      );

      if (seat) {
        seat.userId = undefined;
        (seat as any).giftValue = 0;
        (seat as any).videoEnabled = false;
        (seat as any).agoraUid = null;
        await room.save();
        const populated = await room.populate('seats.userId', 'uid nickname avatar');
        const io = req.app.get('io');
        if (io) {
          io.to(`room:${room._id}`).emit('room:seat:update', { roomId: room._id, seats: populated.seats });
        }
      }

      sendSuccess(res, null, 'Left room');
    } catch (error) {
      next(error);
    }
  },

  async kickMember(req: Request, res: Response, next: NextFunction) {
    try {
      const room = await Room.findById(req.params.id);
      if (!room) {
        sendError(res, 'Room not found', 404);
        return;
      }

      const isHost = room.ownerId.toString() === req.user!.userId;
      const isAdmin = room.admins?.some((a) => a.toString() === req.user!.userId);
      if (!isHost && !isAdmin) {
        sendError(res, 'Only host or room admins can kick members', 403);
        return;
      }

      const index = parseInt(req.params.index, 10);
      const seat = room.seats.find((s) => s.index === index);

      if (!seat || !seat.userId) {
        sendError(res, 'No member in this seat', 400);
        return;
      }

      const kickedUserId = seat.userId.toString();
      if (kickedUserId === room.ownerId.toString()) {
        sendError(res, 'Cannot kick the room host', 400);
        return;
      }

      seat.userId = undefined;
      (seat as any).isMuted = false;
      (seat as any).giftValue = 0;
      (seat as any).videoEnabled = false;
      (seat as any).agoraUid = null;
      if (!room.kickedFromBoard) room.kickedFromBoard = [];
      if (!room.kickedFromBoard.some((k) => k.toString() === kickedUserId)) {
        room.kickedFromBoard.push(kickedUserId as any);
      }
      await room.save();

      const populated = await room.populate('seats.userId', 'uid nickname avatar');
      const io = req.app.get('io');
      if (io) {
        io.to(`room:${room._id}`).emit('room:seat:update', { roomId: room._id, seats: populated.seats });
        io.to(`room:${room._id}`).emit('room:user-kicked', { roomId: room._id, seatIndex: index, userId: kickedUserId });
        io.to(`user:${kickedUserId}`).emit('room:user-kicked', { roomId: room._id, seatIndex: index, userId: kickedUserId });
        io.to(`room:${room._id}`).emit('room:mic-changed', { userId: kickedUserId, enabled: false });
      }

      sendSuccess(res, populated, 'Member kicked from seat');
    } catch (error) {
      next(error);
    }
  },

  async sit(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await User.findById(req.user!.userId).select('gender');
      if (!user?.gender || user.gender === 'unspecified') {
        sendError(res, 'Gender selection is mandatory before taking a party seat. Please select your gender in profile.', 400);
        return;
      }

      const room = await Room.findById(req.params.id).select('+password');
      if (!room) {
        sendError(res, 'Room not found', 404);
        return;
      }

      const userId = req.user!.userId;
      const isHost = room.ownerId.toString() === userId;

      if (!isHost && room.kickedFromBoard?.some((k) => k.toString() === userId)) {
        sendError(res, 'You were removed from the board. Only the Host can invite you back.', 403);
        return;
      }

      if (room.isPrivate && room.password && !isHost) {
        const providedPassword = (req.body.password as string) || (req.headers['x-room-password'] as string);
        if (!providedPassword || providedPassword.trim() !== room.password.trim()) {
          sendError(res, 'Incorrect room password', 403);
          return;
        }
      }
      const index = parseInt(req.params.index, 10);
      const seat = room.seats.find((s) => s.index === index);
      if (!seat) {
        sendError(res, 'Seat not found', 404);
        return;
      }
      if (seat.isLocked && !isHost) {
        sendError(res, 'Seat is locked', 400);
        return;
      }
      if (seat.userId) {
        sendError(res, 'Seat is already taken', 400);
        return;
      }
      // Remove user from any other seat in this room
      room.seats.forEach(s => {
        if (s.userId?.toString() === req.user!.userId) {
          s.userId = undefined;
          (s as any).giftValue = 0;
          (s as any).videoEnabled = false;
          (s as any).agoraUid = null;
        }
      });
      seat.userId = req.user!.userId as any;
      (seat as any).giftValue = 0;
      (seat as any).videoEnabled = false;
      (seat as any).agoraUid = userIdToAgoraUid(req.user!.userId);
      await room.save();

      const populated = await room.populate('seats.userId', 'uid nickname avatar');
      
      // Emit socket event
      const io = req.app.get('io');
      if (io) {
        io.to(`room:${room._id}`).emit('room:seat:update', { roomId: room._id, seats: populated.seats });
      }

      sendSuccess(res, populated, 'Took seat');
    } catch (error) {
      next(error);
    }
  },

  async stand(req: Request, res: Response, next: NextFunction) {
    try {
      const room = await Room.findById(req.params.id);
      if (!room) {
        sendError(res, 'Room not found', 404);
        return;
      }
      const index = parseInt(req.params.index, 10);
      const seat = room.seats.find((s) => s.index === index);
      if (!seat) {
        sendError(res, 'Seat not found', 404);
        return;
      }
      if (seat.userId?.toString() !== req.user!.userId && req.user!.userId !== room.ownerId.toString()) {
        sendError(res, 'Not authorized', 403);
        return;
      }
      const standingUserId = seat.userId?.toString();
      seat.userId = undefined;
      (seat as any).isMuted = false;
      (seat as any).giftValue = 0;
      (seat as any).videoEnabled = false;
      (seat as any).agoraUid = null;
      await room.save();

      const populated = await room.populate('seats.userId', 'uid nickname avatar');

      // Emit socket event
      const io = req.app.get('io');
      if (io) {
        io.to(`room:${room._id}`).emit('room:seat:update', { roomId: room._id, seats: populated.seats });
        if (standingUserId) {
          io.to(`room:${room._id}`).emit('room:user-stand', { roomId: room._id, seatIndex: index, userId: standingUserId });
          io.to(`room:${room._id}`).emit('room:mic-changed', { userId: standingUserId, enabled: false });
        }
      }

      sendSuccess(res, populated, 'Left seat');
    } catch (error) {
      next(error);
    }
  },

  async lockSeat(req: Request, res: Response, next: NextFunction) {
    try {
      const room = await Room.findById(req.params.id);
      if (!room) {
        sendError(res, 'Room not found', 404);
        return;
      }
      const isOwner = room.ownerId.toString() === req.user!.userId;
      const isAdmin = room.admins?.some((a) => a.toString() === req.user!.userId);
      if (!isOwner && !isAdmin && !req.user?.isAdmin) {
        sendError(res, 'Only host or room admins can lock seats', 403);
        return;
      }

      const index = parseInt(req.params.index, 10);
      const seat = room.seats.find((s) => s.index === index);
      if (!seat) {
        sendError(res, 'Seat not found', 404);
        return;
      }

      seat.isLocked = req.body.locked ?? true;
      await room.save();

      const populated = await room.populate('seats.userId', 'uid nickname avatar');
      const io = req.app.get('io');
      if (io) {
        io.to(`room:${room._id}`).emit('room:seat:update', { roomId: room._id, seats: populated.seats });
      }

      sendSuccess(res, populated, seat.isLocked ? 'Seat locked' : 'Seat unlocked');
    } catch (error) {
      next(error);
    }
  },

  async muteSeat(req: Request, res: Response, next: NextFunction) {
    try {
      const room = await Room.findById(req.params.id);
      if (!room) {
        sendError(res, 'Room not found', 404);
        return;
      }
      const isOwner = room.ownerId.toString() === req.user!.userId;
      const isAdmin = room.admins?.some((a) => a.toString() === req.user!.userId);
      if (!isOwner && !isAdmin && !req.user?.isAdmin) {
        sendError(res, 'Only host or room admins can mute seats', 403);
        return;
      }

      const index = parseInt(req.params.index, 10);
      const seat = room.seats.find((s) => s.index === index);
      if (!seat) {
        sendError(res, 'Seat not found', 404);
        return;
      }

      (seat as any).isMuted = req.body.muted ?? true;
      await room.save();

      const populated = await room.populate('seats.userId', 'uid nickname avatar');
      const io = req.app.get('io');
      if (io) {
        io.to(`room:${room._id}`).emit('room:seat:update', { roomId: room._id, seats: populated.seats });
      }

      sendSuccess(res, populated, (seat as any).isMuted ? 'Seat muted' : 'Seat unmuted');
    } catch (error) {
      next(error);
    }
  },

  async lockAllSeats(req: Request, res: Response, next: NextFunction) {
    try {
      const room = await Room.findById(req.params.id);
      if (!room) {
        sendError(res, 'Room not found', 404);
        return;
      }
      const isOwner = room.ownerId.toString() === req.user!.userId;
      const isAdmin = room.admins?.some((a) => a.toString() === req.user!.userId);
      if (!isOwner && !isAdmin && !req.user?.isAdmin) {
        sendError(res, 'Only host or room admins can lock seats', 403);
        return;
      }

      const locked = req.body.locked ?? true;
      room.seats.forEach((s) => {
        // Seat 1 is host seat, only lock/unlock guest seats
        if (s.index > 1) {
          s.isLocked = locked;
        }
      });
      await room.save();

      const populated = await room.populate('seats.userId', 'uid nickname avatar');
      const io = req.app.get('io');
      if (io) {
        io.to(`room:${room._id}`).emit('room:seat:update', { roomId: room._id, seats: populated.seats });
      }

      sendSuccess(res, populated, locked ? 'All guest seats locked' : 'All guest seats unlocked');
    } catch (error) {
      next(error);
    }
  },

  async muteAllSeats(req: Request, res: Response, next: NextFunction) {
    try {
      const room = await Room.findById(req.params.id);
      if (!room) {
        sendError(res, 'Room not found', 404);
        return;
      }
      const isOwner = room.ownerId.toString() === req.user!.userId;
      const isAdmin = room.admins?.some((a) => a.toString() === req.user!.userId);
      if (!isOwner && !isAdmin && !req.user?.isAdmin) {
        sendError(res, 'Only host or room admins can mute seats', 403);
        return;
      }

      const muted = req.body.muted ?? true;
      room.seats.forEach((s) => {
        if (s.index > 1) {
          (s as any).isMuted = muted;
        }
      });
      await room.save();

      const populated = await room.populate('seats.userId', 'uid nickname avatar');
      const io = req.app.get('io');
      if (io) {
        io.to(`room:${room._id}`).emit('room:seat:update', { roomId: room._id, seats: populated.seats });
      }

      sendSuccess(res, populated, muted ? 'All members muted' : 'All members unmuted');
    } catch (error) {
      next(error);
    }
  },

  async setAdmin(req: Request, res: Response, next: NextFunction) {
    try {
      const room = await Room.findById(req.params.id);
      if (!room) {
        sendError(res, 'Room not found', 404);
        return;
      }
      if (room.ownerId.toString() !== req.user!.userId && !req.user?.isAdmin) {
        sendError(res, 'Only host can manage room admins', 403);
        return;
      }

      const { userId, action } = req.body;
      if (!userId) {
        sendError(res, 'Target user ID is required', 400);
        return;
      }

      if (!room.admins) room.admins = [];

      if (action === 'add') {
        if (!room.admins.some((a) => a.toString() === userId)) {
          room.admins.push(userId as any);
        }
      } else if (action === 'remove') {
        room.admins = room.admins.filter((a) => a.toString() !== userId);
      }

      await room.save();
      sendSuccess(res, { admins: room.admins }, 'Room admins updated');
    } catch (error) {
      next(error);
    }
  },
};
