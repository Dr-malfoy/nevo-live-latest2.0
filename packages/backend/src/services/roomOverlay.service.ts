import mongoose from 'mongoose';
import { Gift, GiftEconomyConfig, LiveStream, Room, RoomLevel, RoomWish, User } from '../models';
import { AppError } from '../middleware/errorHandler';
import { getIO } from '../socket';
import { roomFeedService } from './roomFeed.service';
import { calculateLiveLevel } from '../utils/userLevels';

export interface TopGifterEntry {
  userId: string;
  nickname: string;
  avatar?: string;
  level?: number;
  totalDiamonds: number;
}

const roomTopGiftersMap = new Map<string, Map<string, TopGifterEntry>>();
const lastViewerBroadcastAt = new Map<string, number>();

function getSessionKey(resetMode: 'never' | 'daily' | 'per_session', roomId?: string): string {
  if (resetMode === 'daily') return new Date().toISOString().slice(0, 10);
  if (resetMode === 'per_session' && roomId) return `session:${roomId}`;
  return 'lifetime';
}

function computeLevelFromThresholds(
  totalXp: number,
  _thresholds: Array<{ level: number; xpRequired: number }>
): { level: number; xp: number; nextLevelXp: number; progressPercent: number; totalXp: number } {
  const info = calculateLiveLevel(totalXp);
  const xpInLevel = Math.max(0, info.currentPoints - info.tierMin);
  const span = Number.isFinite(info.tierNext) ? Math.max(1, info.tierNext - info.tierMin) : 1;
  return {
    level: info.level,
    xp: xpInLevel,
    nextLevelXp: span,
    progressPercent: info.progress,
    totalXp: info.currentPoints,
  };
}
    } else {
      break;
    }
  }

  const span = Math.max(1, next.xpRequired - current.xpRequired);
  const intoLevel = Math.max(0, totalXp - current.xpRequired);
  const progressPercent = Number(Math.min(99.99, (intoLevel / span) * 100).toFixed(2));

  return {
    level: current.level,
    xp: intoLevel,
    nextLevelXp: span,
    progressPercent: totalXp >= next.xpRequired ? 100 : progressPercent,
    totalXp,
  };
}

export const roomOverlayService = {
  async getRoomLevel(hostId: string, roomId?: string) {
    if (!mongoose.Types.ObjectId.isValid(hostId)) {
      return { level: 1, xp: 0, nextLevelXp: 1000, progressPercent: 0, totalXp: 0 };
    }
    const config = await GiftEconomyConfig.getConfig();
    const sessionKey = getSessionKey(config.roomLevel?.resetMode || 'never', roomId);
    const doc = await RoomLevel.findOne({ ownerId: hostId, sessionKey }).lean();
    return computeLevelFromThresholds(doc?.totalXp || 0, config.roomLevel?.thresholds || []);
  },

  async addRoomLevelXp(params: {
    hostId: string;
    roomType: 'live' | 'party' | 'pk';
    roomId: string;
    xpDelta: number;
  }) {
    if (!mongoose.Types.ObjectId.isValid(params.hostId) || params.xpDelta <= 0) return null;
    const config = await GiftEconomyConfig.getConfig();
    const sessionKey = getSessionKey(config.roomLevel?.resetMode || 'never', params.roomId);

    const existing = await RoomLevel.findOne({ ownerId: params.hostId, sessionKey }).lean();
    const prevLevel = existing
      ? computeLevelFromThresholds(existing.totalXp || 0, config.roomLevel?.thresholds || []).level
      : 1;

    const updated = await RoomLevel.findOneAndUpdate(
      { ownerId: params.hostId, sessionKey },
      { $inc: { totalXp: Math.floor(params.xpDelta) } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    const state = computeLevelFromThresholds(updated.totalXp || 0, config.roomLevel?.thresholds || []);
    const leveledUp = state.level > prevLevel;

    if (updated.level !== state.level || updated.xp !== state.xp) {
      await RoomLevel.updateOne(
        { _id: updated._id },
        { $set: { level: state.level, xp: state.xp } }
      );
    }

    const payload = { ...state, leveledUp };
    try {
      const socketRoom = params.roomType === 'party' ? `room:${params.roomId}` : `stream:${params.roomId}`;
      getIO().to(socketRoom).emit('room:level-update', payload);
    } catch {
      // Socket not initialized in unit tests
    }
    return payload;
  },

  async getActiveWish(roomType: 'live' | 'party', roomId: string) {
    const wish = await RoomWish.findOne({ roomType, roomId, status: 'active' })
      .populate('giftId', 'giftId name icon priceDiamonds')
      .lean();
    if (!wish) return null;
    return {
      _id: String(wish._id),
      roomType: wish.roomType,
      roomId: wish.roomId,
      hostId: String(wish.hostId),
      giftId: String((wish.giftId as any)?._id || wish.giftId),
      gift: wish.giftId,
      targetCount: wish.targetCount,
      receivedCount: wish.receivedCount,
      status: wish.status,
    };
  },

  async setWish(params: {
    roomType: 'live' | 'party';
    roomId: string;
    hostId: string;
    giftId: string;
    targetCount: number;
  }) {
    if (!mongoose.Types.ObjectId.isValid(params.giftId)) {
      throw new AppError('Invalid giftId', 400);
    }
    const gift = await Gift.findById(params.giftId).lean();
    if (!gift || !gift.isActive) throw new AppError('Gift not found', 404);

    // Verify caller is host of that room
    if (params.roomType === 'live') {
      const stream = await LiveStream.findById(params.roomId).select('hostId').lean();
      if (!stream || String(stream.hostId) !== String(params.hostId)) {
        throw new AppError('Only the host can set a wish', 403);
      }
    } else {
      const room = await Room.findById(params.roomId).select('ownerId').lean();
      if (!room || String(room.ownerId) !== String(params.hostId)) {
        throw new AppError('Only the room host can set a wish', 403);
      }
    }

    await RoomWish.updateMany(
      { roomType: params.roomType, roomId: params.roomId, status: 'active' },
      { $set: { status: 'cleared' } }
    );

    const created = await RoomWish.create({
      roomType: params.roomType,
      roomId: params.roomId,
      hostId: params.hostId,
      giftId: params.giftId,
      targetCount: Math.max(1, Math.min(9999, Math.floor(params.targetCount || 1))),
      receivedCount: 0,
      status: 'active',
    });

    const formatted = await this.getActiveWish(params.roomType, params.roomId);
    try {
      const socketRoom = params.roomType === 'party' ? `room:${params.roomId}` : `stream:${params.roomId}`;
      getIO().to(socketRoom).emit('room:wish-update', { wish: formatted });
    } catch {}
    return formatted || created;
  },

  async clearWish(roomType: 'live' | 'party', roomId: string, hostId: string) {
    if (roomType === 'live') {
      const stream = await LiveStream.findById(roomId).select('hostId').lean();
      if (!stream || String(stream.hostId) !== String(hostId)) {
        throw new AppError('Only the host can clear a wish', 403);
      }
    } else {
      const room = await Room.findById(roomId).select('ownerId').lean();
      if (!room || String(room.ownerId) !== String(hostId)) {
        throw new AppError('Only the room host can clear a wish', 403);
      }
    }

    await RoomWish.updateMany(
      { roomType, roomId, status: 'active' },
      { $set: { status: 'cleared' } }
    );

    try {
      const socketRoom = roomType === 'party' ? `room:${roomId}` : `stream:${roomId}`;
      getIO().to(socketRoom).emit('room:wish-update', { wish: null });
    } catch {}
    return { cleared: true };
  },

  async incrementWishIfMatched(params: {
    roomType: 'live' | 'party' | 'pk';
    roomId: string;
    giftId: string;
    quantity: number;
  }) {
    const type = params.roomType === 'pk' ? 'live' : params.roomType;
    const wish = await RoomWish.findOne({
      roomType: type,
      roomId: params.roomId,
      giftId: params.giftId,
      status: 'active',
    });
    if (!wish) return;

    wish.receivedCount += Math.max(1, params.quantity);
    if (wish.receivedCount >= wish.targetCount) {
      wish.status = 'completed';
    }
    await wish.save();

    const formatted =
      wish.status === 'active'
        ? await this.getActiveWish(type, params.roomId)
        : {
            _id: String(wish._id),
            roomType: wish.roomType,
            roomId: wish.roomId,
            hostId: String(wish.hostId),
            giftId: String(wish.giftId),
            targetCount: wish.targetCount,
            receivedCount: wish.receivedCount,
            status: 'completed',
          };

    try {
      const socketRoom = type === 'party' ? `room:${params.roomId}` : `stream:${params.roomId}`;
      getIO().to(socketRoom).emit('room:wish-update', { wish: formatted });
    } catch {}
  },

  recordTopGifter(params: {
    roomType: 'live' | 'party' | 'pk';
    roomId: string;
    sender: { userId: string; nickname: string; avatar?: string; level?: number };
    diamonds: number;
  }) {
    const key = `${params.roomType}:${params.roomId}`;
    let map = roomTopGiftersMap.get(key);
    if (!map) {
      map = new Map();
      roomTopGiftersMap.set(key, map);
    }
    const existing = map.get(params.sender.userId);
    if (existing) {
      existing.totalDiamonds += params.diamonds;
      existing.nickname = params.sender.nickname;
      existing.avatar = params.sender.avatar;
      existing.level = params.sender.level;
    } else {
      map.set(params.sender.userId, {
        userId: params.sender.userId,
        nickname: params.sender.nickname,
        avatar: params.sender.avatar,
        level: params.sender.level,
        totalDiamonds: params.diamonds,
      });
    }

    const top = this.getTopGifters(params.roomType, params.roomId);
    try {
      const socketRoom = params.roomType === 'party' ? `room:${params.roomId}` : `stream:${params.roomId}`;
      getIO().to(socketRoom).emit('room:top-gifters-update', { topGifters: top });
    } catch {}
    return top;
  },

  getTopGifters(roomType: string, roomId: string): TopGifterEntry[] {
    const map = roomTopGiftersMap.get(`${roomType}:${roomId}`);
    if (!map) return [];
    return Array.from(map.values())
      .sort((a, b) => b.totalDiamonds - a.totalDiamonds)
      .slice(0, 10);
  },

  async getPaginatedViewers(roomType: 'live' | 'party' | 'pk', roomId: string, page = 1, limit = 20) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));

    if (roomType === 'party') {
      try {
        const io = getIO();
        const sockets = await io.in(`room:${roomId}`).fetchSockets();
        const userIds = Array.from(
          new Set(sockets.map((s) => s.data.user?.userId).filter((id): id is string => Boolean(id)))
        );
        const total = userIds.length;
        const sliceIds = userIds.slice((safePage - 1) * safeLimit, safePage * safeLimit);
        const users = await User.find({ _id: { $in: sliceIds } })
          .select('uid nickname avatar level wealthLevel isVip equipped')
          .lean();
        return { viewers: users, total, page: safePage, limit: safeLimit };
      } catch {
        return { viewers: [], total: 0, page: safePage, limit: safeLimit };
      }
    }

    const stream = await LiveStream.findById(roomId).select('viewers viewerCount').lean();
    const viewerIds: any[] = (stream as any)?.viewers || [];
    const total = Math.max(viewerIds.length, (stream as any)?.viewerCount || 0);
    const sliceIds = viewerIds.slice((safePage - 1) * safeLimit, safePage * safeLimit);
    const users = await User.find({ _id: { $in: sliceIds } })
      .select('uid nickname avatar level wealthLevel isVip equipped')
      .lean();
    return { viewers: users, total, page: safePage, limit: safeLimit };
  },

  async emitThrottledViewersUpdate(roomType: 'live' | 'party', roomId: string) {
    const key = `${roomType}:${roomId}`;
    const now = Date.now();
    const last = lastViewerBroadcastAt.get(key) || 0;
    if (now - last < 1500) return;
    lastViewerBroadcastAt.set(key, now);

    try {
      const snapshot = await this.getPaginatedViewers(roomType, roomId, 1, 15);
      const socketRoom = roomType === 'party' ? `room:${roomId}` : `stream:${roomId}`;
      getIO().to(socketRoom).emit('room:viewers-update', snapshot);
    } catch {}
  },

  async getOverlayState(roomType: 'live' | 'party' | 'pk', roomId: string) {
    const normalizedType = roomType === 'pk' ? 'live' : roomType;
    let hostId = '';
    if (normalizedType === 'live') {
      const stream = await LiveStream.findById(roomId).select('hostId').lean();
      hostId = stream?.hostId ? String(stream.hostId) : '';
    } else {
      const room = await Room.findById(roomId).select('ownerId').lean();
      hostId = room?.ownerId ? String(room.ownerId) : '';
    }

    const [roomLevel, wish, viewersPage] = await Promise.all([
      hostId ? this.getRoomLevel(hostId, roomId) : Promise.resolve({ level: 1, xp: 0, nextLevelXp: 1000, progressPercent: 0, totalXp: 0 }),
      this.getActiveWish(normalizedType, roomId),
      this.getPaginatedViewers(roomType, roomId, 1, 15),
    ]);

    return {
      roomLevel,
      wish,
      topGifters: this.getTopGifters(roomType, roomId),
      viewers: viewersPage.viewers,
      viewerCount: viewersPage.total,
      recentGlobalFeed: roomFeedService.getRecentGlobalFeed(),
      recentRoomEvents: roomFeedService.getRecentRoomSystemEvents(roomType, roomId),
      recentChat: roomFeedService.getRecentRoomChat(roomType, roomId),
    };
  },
};
