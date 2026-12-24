import crypto from 'crypto';
import { GiftEconomyConfig, LiveStream, Room } from '../models';
import { getIO } from '../socket';

export interface GlobalFeedItem {
  id: string;
  source: 'lucky_gift' | 'lucky_spin' | 'aviator' | 'roulette' | 'teenpatti' | 'host_milestone' | 'system';
  message: string;
  highlightName?: string;
  highlights?: string[];
  amount?: number;
  ctaLabel?: string;
  ctaTarget?: string;
  roomType?: 'live' | 'party' | 'pk';
  roomId?: string;
  giftId?: string;
  timestamp: number;
}

export interface RoomSystemItem {
  id: string;
  roomType: 'live' | 'party' | 'pk';
  roomId: string;
  kind: 'gift' | 'lucky_win' | 'game_win' | 'reward' | 'join' | 'system';
  userId?: string;
  nickname?: string;
  avatar?: string;
  level?: number;
  message: string;
  amount?: number;
  giftName?: string;
  giftIcon?: string;
  count?: number;
  recipientName?: string;
  timestamp: number;
}

export interface ScopedChatItem {
  id: string;
  roomType: 'live' | 'party' | 'pk';
  roomId: string;
  userId: string;
  nickname: string;
  avatar?: string;
  level?: number;
  message: string;
  mentions?: string[];
  timestamp: number;
}

const MAX_BUFFER = 30;
const globalFeedBuffer: GlobalFeedItem[] = [];
const roomSystemBuffers = new Map<string, RoomSystemItem[]>();
const roomChatBuffers = new Map<string, ScopedChatItem[]>();
const announcedHostHours = new Map<string, number>();

let lastGlobalEmitAt = 0;

function roomKey(roomType: string, roomId: string) {
  return `${roomType}:${roomId}`;
}

function pushBounded<T>(arr: T[], item: T, max = MAX_BUFFER) {
  arr.push(item);
  if (arr.length > max) {
    arr.splice(0, arr.length - max);
  }
}

export const roomFeedService = {
  getRecentGlobalFeed(): GlobalFeedItem[] {
    return [...globalFeedBuffer];
  },

  getRecentRoomSystemEvents(roomType: string, roomId: string): RoomSystemItem[] {
    return [...(roomSystemBuffers.get(roomKey(roomType, roomId)) || [])];
  },

  getRecentRoomChat(roomType: string, roomId: string): ScopedChatItem[] {
    return [...(roomChatBuffers.get(roomKey(roomType, roomId)) || [])];
  },

  recordChat(roomType: 'live' | 'party' | 'pk', roomId: string, item: Omit<ScopedChatItem, 'id' | 'roomType' | 'roomId' | 'timestamp'>) {
    const key = roomKey(roomType, roomId);
    const list = roomChatBuffers.get(key) || [];
    pushBounded(list, {
      id: `chat_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      roomType,
      roomId,
      ...item,
      timestamp: Date.now(),
    });
    roomChatBuffers.set(key, list);
  },

  emitRoomSystemEvent(
    roomType: 'live' | 'party' | 'pk',
    roomId: string,
    payload: Omit<RoomSystemItem, 'id' | 'roomType' | 'roomId' | 'timestamp'>
  ) {
    const key = roomKey(roomType, roomId);
    const event: RoomSystemItem = {
      id: `rsys_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      roomType,
      roomId,
      ...payload,
      timestamp: Date.now(),
    };
    const list = roomSystemBuffers.get(key) || [];
    pushBounded(list, event);
    roomSystemBuffers.set(key, list);

    try {
      const io = getIO();
      const socketRoom = roomType === 'party' ? `room:${roomId}` : `stream:${roomId}`;
      io.to(socketRoom).emit('room:system-event', event);
    } catch {
      // Socket not initialized in unit tests
    }
    return event;
  },

  async emitGlobalFeedEvent(
    payload: Omit<GlobalFeedItem, 'id' | 'timestamp'>,
    options?: { bypassThrottle?: boolean }
  ): Promise<GlobalFeedItem | null> {
    try {
      const config = await GiftEconomyConfig.getConfig();
      if (!config.globalFeed?.enabled) return null;

      const now = Date.now();
      const throttleMs = config.globalFeed.throttleMs ?? 1200;
      if (!options?.bypassThrottle && now - lastGlobalEmitAt < throttleMs) {
        return null;
      }
      lastGlobalEmitAt = now;

      const event: GlobalFeedItem = {
        id: `gf_${now}_${crypto.randomBytes(3).toString('hex')}`,
        ...payload,
        timestamp: now,
      };
      pushBounded(globalFeedBuffer, event);

      try {
        const io = getIO();
        io.to('global:feed').emit('global:feed-event', event);
      } catch {
        // Socket not initialized in unit tests
      }
      return event;
    } catch {
      return null;
    }
  },

  async announceLevelUp(
    username: string,
    level: number,
    roomType?: 'live' | 'party' | 'pk',
    roomId?: string
  ) {
    const cleanUser = (username || 'User').trim();
    const lvlStr = String(level);
    return this.emitGlobalFeedEvent(
      {
        source: 'system',
        highlightName: cleanUser,
        highlights: [cleanUser, `Level ${lvlStr}`],
        amount: level,
        message: `🔊 Congrats to ${cleanUser} for reaching Level ${lvlStr}!`,
        roomType,
        roomId,
        ctaTarget: roomId ? (roomType === 'party' ? `/party/${roomId}` : `/live/${roomId}`) : undefined,
      },
      { bypassThrottle: true }
    );
  },

  async announceTaskCompleted(username: string, points: number) {
    const cleanUser = (username || 'User').trim();
    const ptsStr = `${points.toLocaleString()} points`;
    return this.emitGlobalFeedEvent(
      {
        source: 'system',
        highlightName: cleanUser,
        highlights: [cleanUser, ptsStr],
        amount: points,
        message: `🔊 Congrats to ${cleanUser} for completing their task and earning ${ptsStr}!`,
      },
      { bypassThrottle: true }
    );
  },

  async announceLargeGameWin(params: {
    source: 'aviator' | 'roulette' | 'teenpatti' | 'lucky_spin';
    username: string;
    amount: number;
    gameName: string;
    roomType?: 'live' | 'party' | 'pk';
    roomId?: string;
    ctaTarget?: string;
  }) {
    const cleanUser = (params.username || 'Player').trim();
    const amtStr = `${params.amount.toLocaleString()} diamonds`;
    return this.emitGlobalFeedEvent(
      {
        source: params.source,
        highlightName: cleanUser,
        highlights: [cleanUser, amtStr, params.gameName],
        amount: params.amount,
        message: `🔊 Congrats to ${cleanUser} for winning ${amtStr} in ${params.gameName}!`,
        ctaLabel: 'Go and see >>',
        ctaTarget: params.ctaTarget,
        roomType: params.roomType,
        roomId: params.roomId,
      },
      { bypassThrottle: true }
    );
  },

  async announceMegaGift(
    senderName: string,
    amount: number,
    hostName: string,
    roomType?: 'live' | 'party' | 'pk',
    roomId?: string
  ) {
    const cleanSender = (senderName || 'Viewer').trim();
    const cleanHost = (hostName || 'Host').trim();
    const amtStr = `${amount.toLocaleString()} diamonds`;
    return this.emitGlobalFeedEvent(
      {
        source: 'system',
        highlightName: cleanSender,
        highlights: [cleanSender, amtStr, cleanHost],
        amount: amount,
        message: `🔊 Congrats to ${cleanSender} for sending ${amtStr} to ${cleanHost}!`,
        roomType,
        roomId,
        ctaLabel: roomId ? 'Go and see >>' : undefined,
        ctaTarget: roomId ? (roomType === 'party' ? `/party/${roomId}` : `/live/${roomId}`) : undefined,
      },
      { bypassThrottle: true }
    );
  },

  clearRoomBuffers(roomType: string, roomId: string) {
    const key = roomKey(roomType, roomId);
    roomSystemBuffers.delete(key);
    roomChatBuffers.delete(key);
    announcedHostHours.delete(key);
  },

  async checkHostMilestone(params: {
    roomType: 'live' | 'party';
    roomId: string;
    hostName: string;
    startedAt: Date | string;
  }) {
    const key = roomKey(params.roomType, params.roomId);
    const elapsedMs = Date.now() - new Date(params.startedAt).getTime();
    const completedHours = Math.floor(elapsedMs / 3_600_000);
    if (completedHours < 1) return;

    const lastAnnounced = announcedHostHours.get(key) || 0;
    if (completedHours <= lastAnnounced) return;

    const config = await GiftEconomyConfig.getConfig();
    if (!config.globalFeed?.hostOnFireEnabled) return;

    announcedHostHours.set(key, completedHours);
    await this.emitGlobalFeedEvent(
      {
        source: 'host_milestone',
        highlightName: params.hostName,
        amount: completedHours,
        message: `🔥 ${params.hostName} is on fire! Live for ${completedHours}h!`,
        ctaLabel: 'Go and see >>',
        ctaTarget: params.roomType === 'party' ? `/party/${params.roomId}` : `/live/${params.roomId}`,
        roomType: params.roomType,
        roomId: params.roomId,
      },
      { bypassThrottle: true }
    );
  },

  async scanActiveHostsForMilestones() {
    try {
      const [streams, rooms] = await Promise.all([
        LiveStream.find({ status: 'live' }).populate('hostId', 'nickname').select('_id hostId startedAt').lean(),
        Room.find({ status: 'active' }).populate('ownerId', 'nickname').select('_id ownerId createdAt').lean(),
      ]);

      for (const s of streams as any[]) {
        if (s.startedAt && s.hostId?.nickname) {
          await this.checkHostMilestone({
            roomType: 'live',
            roomId: String(s._id),
            hostName: s.hostId.nickname,
            startedAt: s.startedAt,
          });
        }
      }
      for (const r of rooms as any[]) {
        if (r.createdAt && r.ownerId?.nickname) {
          await this.checkHostMilestone({
            roomType: 'party',
            roomId: String(r._id),
            hostName: r.ownerId.nickname,
            startedAt: r.createdAt,
          });
        }
      }
    } catch {
      // Non-fatal background check
    }
  },
};
