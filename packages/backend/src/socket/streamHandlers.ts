import { Socket } from 'socket.io';
import { getIO } from '.';
import { calculateGiftShare } from '../services/revenueSplit.service';
import { User, Transaction, LiveStream } from '../models';
import { streamService } from '../services/stream.service';
import { roomFeedService } from '../services/roomFeed.service';
import { roomOverlayService } from '../services/roomOverlay.service';

/** Diamond cost of a highlighted (SMS) message in the live chat. */
const HIGHLIGHT_COST = 100;

/** Max length of a live chat message (prevent abuse). */
const MAX_MESSAGE_LENGTH = 500;

import { calculateWealthLevel, calculateLiveLevel } from '../utils/userLevels';

/**
 * The JWT carries no profile fields (only userId/uid/role), so display
 * identity must be resolved from the DB — otherwise nickname/avatar are
 * undefined and every receiving client crashes on render.
 */
const userProfileCache = new Map<string, { data: any; expiresAt: number }>();

const getUserProfile = async (userId?: string) => {
  if (!userId) return { userId: undefined as string | undefined, nickname: 'Guest', avatar: '', level: 1, wealthLevel: 1, liveLevel: 1, isVip: false, diamonds: 0, coins: 0 };
  const cached = userProfileCache.get(userId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }
  const u = await User.findById(userId).select('nickname avatar level wealthLevel liveLevel wealthExp liveExp liveStreamSeconds liveStreamMinutes isVip hasPurchasedDiamonds noble diamonds coins').lean();
  const isVip = Boolean(u?.isVip || u?.hasPurchasedDiamonds || u?.noble || (u?.diamonds && u.diamonds > 0));
  const wealthExp = Math.max(0, u?.wealthExp || 0);
  const wealthLevel = calculateWealthLevel(wealthExp).level;
  const liveExp = Math.max(0, u?.liveExp || 0);
  const liveLevel = calculateLiveLevel(liveExp).level;
  const level = Math.max(wealthLevel, liveLevel, 1);
  const profile = {
    userId,
    nickname: u?.nickname || 'Guest',
    avatar: u?.avatar || '',
    level,
    wealthLevel,
    liveLevel,
    isVip,
    diamonds: u?.diamonds || 0,
    coins: u?.coins || 0,
  };
  userProfileCache.set(userId, { data: profile, expiresAt: Date.now() + 30_000 });
  return profile;
};

export interface StreamGifter {
  userId: string;
  nickname: string;
  avatar: string;
  totalGifts: number;
}

export interface StreamSpeaker {
  userId: string;
  nickname: string;
  avatar: string;
  isMuted: boolean;
  cameraApproved?: boolean;
  cameraOn?: boolean;
  agoraUid?: number;
  approvedAt: Date;
}

// In-memory stream tracking for live sessions
const streamGiftersMap = new Map<string, Map<string, StreamGifter>>();
const streamSpeakersMap = new Map<string, Map<string, StreamSpeaker>>();
const streamUserAgoraUidMap = new Map<string, Map<string, number>>();
const streamLikesMap = new Map<string, Set<string>>();
// Track 1 like per user per PK battle: battleId -> Set<userId | socketId>
const pkBattleLikesMap = new Map<string, Set<string>>();

// Throttled + batched +1 PK tap boost state (Flower / Egg buttons)
const PK_TAP_MAX_PER_SECOND = 10;
const PK_TAP_MAX_PER_USER_PER_BATTLE = 200;
const PK_TAP_FLUSH_MS = 250;
const pkTapRateMap = new Map<string, { windowStart: number; count: number }>();
const pkUserTapCountsMap = new Map<string, Map<string, number>>();
const pkBattleHostsCache = new Map<
  string,
  { hostIds: Set<string>; isActive: boolean; loadedAt: number }
>();
const pkTapBoostBuffer = new Map<
  string,
  { deltaA: number; deltaB: number; timer: NodeJS.Timeout | null }
>();

const getPkBattleTapMeta = async (battleId: string) => {
  const cached = pkBattleHostsCache.get(battleId);
  if (cached && Date.now() - cached.loadedAt < 10_000) {
    return cached;
  }
  const { PkBattle } = await import('../models/PkBattle');
  const battle = await PkBattle.findById(battleId)
    .select('status teamA teamB participants.userId')
    .lean();
  const hostIds = new Set<string>();
  if (battle) {
    (battle.teamA || []).forEach((id: any) => id && hostIds.add(String(id)));
    (battle.teamB || []).forEach((id: any) => id && hostIds.add(String(id)));
    (battle.participants || []).forEach((p: any) => p?.userId && hostIds.add(String(p.userId)));
  }
  const meta = {
    hostIds,
    isActive: battle?.status === 'active',
    loadedAt: Date.now(),
  };
  pkBattleHostsCache.set(battleId, meta);
  return meta;
};

const flushPkTapBoost = async (battleId: string) => {
  const entry = pkTapBoostBuffer.get(battleId);
  if (!entry) return;
  const deltaA = entry.deltaA;
  const deltaB = entry.deltaB;
  entry.deltaA = 0;
  entry.deltaB = 0;
  entry.timer = null;

  if (deltaA <= 0 && deltaB <= 0) {
    pkTapBoostBuffer.delete(battleId);
    return;
  }

  try {
    const { PkBattle } = await import('../models/PkBattle');
    const battle = await PkBattle.findOneAndUpdate(
      { _id: battleId, status: 'active' },
      { $inc: { scoreA: deltaA, scoreB: deltaB } },
      { new: true }
    );
    if (!battle) {
      pkTapBoostBuffer.delete(battleId);
      pkUserTapCountsMap.delete(battleId);
      pkBattleHostsCache.delete(battleId);
      return;
    }

    const scoreA = battle.scoreA || 0;
    const scoreB = battle.scoreB || 0;
    const leadDiff = Math.abs(scoreA - scoreB);
    const leadSide = scoreA > scoreB ? 'A' : scoreB > scoreA ? 'B' : 'draw';

    const payload = {
      battleId,
      scoreA,
      scoreB,
      leadSide,
      leadDiff,
    };

    const io = getIO();
    const targets = new Set<string>();
    if (battle.streamIdA) targets.add(`stream:${battle.streamIdA.toString()}`);
    if (battle.streamIdB) targets.add(`stream:${battle.streamIdB.toString()}`);
    if (battle.partyRoomId) targets.add(`room:${battle.partyRoomId.toString()}`);
    if (Array.isArray(battle.participants)) {
      for (const p of battle.participants) {
        if (p?.streamId) targets.add(`stream:${p.streamId.toString()}`);
      }
    }
    targets.forEach((room) => io.to(room).emit('pk:live:score', payload));
  } catch (err: any) {
    console.warn('[pk:tap_boost flush error]:', err?.message || err);
  } finally {
    const current = pkTapBoostBuffer.get(battleId);
    if (current && current.deltaA === 0 && current.deltaB === 0 && !current.timer) {
      pkTapBoostBuffer.delete(battleId);
    }
  }
};

export interface StreamFilterState {
  smoothness: number;
  whitening: number;
  filterCss?: string;
}
const streamFiltersMap = new Map<string, StreamFilterState>();

const getTopGifters = (streamId: string, hostId?: string, hostNickname?: string): StreamGifter[] => {
  const gifters = streamGiftersMap.get(streamId);
  if (!gifters) return [];
  const cleanHId = hostId ? String(hostId).trim() : '';
  const cleanHostNick = (hostNickname || '').trim().toLowerCase();
  if (cleanHId) {
    gifters.delete(cleanHId);
  }
  return Array.from(gifters.values())
    .filter((g) => {
      const gId = String(g.userId || '').trim();
      const gNick = (g.nickname || '').trim().toLowerCase();
      if (cleanHId && gId === cleanHId) return false;
      if (cleanHostNick && gNick && (cleanHostNick === gNick || cleanHostNick.includes(gNick) || gNick.includes(cleanHostNick))) return false;
      return true;
    })
    .sort((a, b) => b.totalGifts - a.totalGifts)
    .slice(0, 5);
};

const getSpeakers = (streamId: string): StreamSpeaker[] => {
  const speakers = streamSpeakersMap.get(streamId);
  if (!speakers) return [];
  return Array.from(speakers.values());
};

export const cleanupStreamUser = (streamId: string, userId: string) => {
  const uidMap = streamUserAgoraUidMap.get(streamId);
  if (uidMap) {
    uidMap.delete(userId);
  }
  const speakers = streamSpeakersMap.get(streamId);
  if (speakers && speakers.has(userId)) {
    speakers.delete(userId);
    try {
      getIO().to(`stream:${streamId}`).emit('stream:speakers-update', {
        streamId,
        speakers: getSpeakers(streamId),
      });
    } catch {}
  }
};

const syncPkViewerCount = async (streamId: string, count: number) => {
  try {
    const { PkBattle } = await import('../models/PkBattle');
    const activePk = await PkBattle.findOne({
      $or: [{ streamIdA: streamId }, { streamIdB: streamId }],
      status: 'active',
    }).select('streamIdA streamIdB').lean();

    if (activePk) {
      const sA = activePk.streamIdA?.toString();
      const sB = activePk.streamIdB?.toString();
      const isSideA = sA === streamId;
      const payload = {
        streamId,
        count,
        side: isSideA ? 'left' : 'right',
      };
      if (sA) getIO().to(`stream:${sA}`).emit('pk:live:viewer-count', payload);
      if (sB) getIO().to(`stream:${sB}`).emit('pk:live:viewer-count', payload);
    }
  } catch {}
};

const streamRecentJoinsMap = new Map<string, number>();

// Clean up stale join entries every 5 minutes
setInterval(() => {
  const cutoff = Date.now() - 30000;
  for (const [key, ts] of streamRecentJoinsMap.entries()) {
    if (ts < cutoff) streamRecentJoinsMap.delete(key);
  }
}, 300000);

export const registerStreamHandlers = (socket: Socket): void => {
  socket.on('stream:join', async ({ streamId }) => {
    const { userId, nickname, avatar, level, wealthLevel, liveLevel, isVip, diamonds, coins } = await getUserProfile(socket.data.user?.userId);
    socket.join(`stream:${streamId}`);

    const currentStream = await LiveStream.findById(streamId).lean();
    const count = Math.max(0, currentStream?.viewerCount ?? 0);
    let hostId = '';
    let hostNickname = '';
    if (currentStream?.hostId) {
      hostId = typeof currentStream.hostId === 'object' && (currentStream.hostId as any)._id
        ? (currentStream.hostId as any)._id.toString()
        : currentStream.hostId.toString();
      try {
        const hUser = await User.findById(hostId).select('nickname').lean();
        hostNickname = hUser?.nickname || '';
      } catch {}
    }

    const joinKey = `${userId || socket.id}:${streamId}`;
    const now = Date.now();
    const lastJoin = streamRecentJoinsMap.get(joinKey) || 0;
    const isDuplicate = now - lastJoin < 3500;
    streamRecentJoinsMap.set(joinKey, now);

    getIO().to(`stream:${streamId}`).emit('stream:viewer-count', { count });
    syncPkViewerCount(streamId, count);
    roomOverlayService.emitThrottledViewersUpdate('live', String(streamId)).catch(() => {});

    if (!isDuplicate) {
      socket.to(`stream:${streamId}`).emit('stream:viewer-joined', {
        userId,
        nickname,
        avatar,
        level,
        wealthLevel,
        liveLevel,
        isVip,
        diamonds,
        coins,
        viewerCount: count,
        peerSocketId: socket.id,
      });
    }

    // Provide the current Top 5 gifters and active speakers to the user
    socket.emit('stream:top-gifters', {
      streamId,
      topGifters: getTopGifters(streamId, hostId, hostNickname),
    });
    socket.emit('stream:speakers-update', {
      streamId,
      speakers: getSpeakers(streamId),
    });
    const currentLikes = streamLikesMap.get(streamId);
    if (currentLikes) {
      socket.emit('stream:like-count', {
        streamId,
        count: currentLikes.size,
      });
    }

    // Provide the host's active beauty & color filter to the newly joined viewer
    const currentFilter = streamFiltersMap.get(streamId);
    if (currentFilter) {
      socket.emit('stream:filter:update', {
        streamId,
        ...currentFilter,
      });
    }

    // If stream is in an active PK battle, send current PK battle state to the newly joined user
    try {
      const { PkBattle } = await import('../models/PkBattle');
      const activeBattle = await PkBattle.findOne({
        $or: [
          { streamIdA: streamId },
          { streamIdB: streamId },
          { 'participants.streamId': streamId },
        ],
        status: 'active',
      }).lean();

      if (activeBattle) {
        const { generateAgoraToken } = await import('../config/agora');
        const { hashUserIdToAgoraUid } = await import('../services/pk.service');
        const sA = activeBattle.streamIdA?.toString();
        const sB = activeBattle.streamIdB?.toString();
        const streamADoc = sA ? await LiveStream.findById(sA).select('viewerCount agoraChannel hostId type').lean() : null;
        const streamBDoc = sB ? await LiveStream.findById(sB).select('viewerCount agoraChannel hostId type').lean() : null;
        const hostA = await User.findById(activeBattle.teamA[0]).select('nickname avatar level uid').lean();
        const hostB = await User.findById(activeBattle.teamB[0]).select('nickname avatar level uid').lean();

        const channelA = streamADoc?.agoraChannel || (sA ? `stream_${sA}` : '');
        const tokenA = channelA ? generateAgoraToken(channelA, 0, 'subscriber') : '';
        const channelB = streamBDoc?.agoraChannel || (sB ? `stream_${sB}` : '');
        const tokenB = channelB ? generateAgoraToken(channelB, 0, 'subscriber') : '';

        socket.emit('pk:live:start', {
          battleId: activeBattle._id,
          isUnlimitedTime: Boolean((activeBattle as any).isUnlimitedTime),
          pkMode: activeBattle.pkMode || 'single',
          maxParticipants: activeBattle.maxParticipants || 2,
          pkChannelName: (activeBattle.maxParticipants || 2) >= 3 ? ((activeBattle as any).pkChannelName || `team_pk_${activeBattle._id.toString()}`) : undefined,
          pkViewerToken: (activeBattle.maxParticipants || 2) >= 3 ? generateAgoraToken(((activeBattle as any).pkChannelName || `team_pk_${activeBattle._id.toString()}`), 0, 'subscriber') : undefined,
          participants: (activeBattle.participants || []).map((p: any, idx: number) => {
            const ch = p.agoraChannel || (p.streamId ? `stream_${p.streamId}` : '');
            const slotIdx = p.slotIndex ?? idx;
            const rtcUid = Number(p.rtcUid || 0) || hashUserIdToAgoraUid(String(p.userId || slotIdx));
            const sharedCh = (activeBattle.maxParticipants || 2) >= 3 ? ((activeBattle as any).pkChannelName || `team_pk_${activeBattle._id.toString()}`) : undefined;
            return {
              userId: p.userId?.toString(),
              streamId: p.streamId || '',
              roomId: p.roomId || p.streamId || '',
              roomType: p.roomType || 'live',
              side: p.side || 'A',
              slotIndex: slotIdx,
              nickname: p.nickname || 'Host',
              avatar: p.avatar || '',
              level: p.level || 1,
              agoraChannel: ch,
              agoraToken: ch ? generateAgoraToken(ch, 0, 'subscriber') : '',
              rtcUid, agoraUid: rtcUid,
              rtcToken: sharedCh ? generateAgoraToken(sharedCh, rtcUid, 'publisher') : undefined,
              isMuted: Boolean(p.isMuted),
              score: p.score || 0,
              type: p.type || 'video',
              isCameraOn: (p.type || 'video') !== 'voice',
            };
          }),
          streamIdA: sA,
          streamIdB: sB,
          agoraChannelA: channelA,
          agoraTokenA: tokenA,
          agoraChannelB: channelB,
          agoraTokenB: tokenB,
          durationSeconds: activeBattle.durationSeconds,
          endsAt: activeBattle.endsAt,
          scoreA: activeBattle.scoreA,
          scoreB: activeBattle.scoreB,
          hostA: {
            _id: hostA?._id?.toString(),
            userId: hostA?._id?.toString(),
            nickname: hostA?.nickname || 'Host A',
            avatar: hostA?.avatar || '',
            level: hostA?.level || 1,
            uid: hostA?.uid || '',
            viewerCount: streamADoc?.viewerCount || 0,
            type: streamADoc?.type || 'video',
            agoraChannel: channelA,
            agoraToken: tokenA,
          },
          hostB: {
            _id: hostB?._id?.toString(),
            userId: hostB?._id?.toString(),
            nickname: hostB?.nickname || 'Host B',
            avatar: hostB?.avatar || '',
            level: hostB?.level || 1,
            uid: hostB?.uid || '',
            viewerCount: streamBDoc?.viewerCount || 0,
            type: streamBDoc?.type || 'video',
            agoraChannel: channelB,
            agoraToken: tokenB,
          },
        });
      }
    } catch (e) {
      console.warn('[stream:join] active PK sync error:', e);
    }
  });

  socket.on('stream:leave', async ({ streamId }) => {
    socket.leave(`stream:${streamId}`);
    // Idempotent per-viewer decrement so closing/leaving is reflected in the count.
    const userId = socket.data.user?.userId;
    if (userId) {
      // If a host leaves their stream during an active PK battle, auto-forfeit and award opponent +300 points
      try {
        const { PkBattle } = await import('../models/PkBattle');
        const activePk = await PkBattle.findOne({
          status: 'active',
          $or: [{ teamA: userId }, { teamB: userId }],
        });
        if (activePk) {
          const { pkService } = await import('../services/pk.service');
          await pkService.endLivePk(activePk._id.toString(), userId);
        }
      } catch {}

      await streamService.leaveStream(streamId, userId).catch(() => {});
      cleanupStreamUser(streamId, userId);
    }

    const currentStream = await LiveStream.findById(streamId).lean();
    const count = Math.max(0, currentStream?.viewerCount ?? 0);
    let hostId = '';
    let hostNickname = '';
    if (currentStream?.hostId) {
      hostId = typeof currentStream.hostId === 'object' && (currentStream.hostId as any)._id
        ? (currentStream.hostId as any)._id.toString()
        : currentStream.hostId.toString();
      try {
        const hUser = await User.findById(hostId).select('nickname').lean();
        hostNickname = hUser?.nickname || '';
      } catch {}
    }

    getIO().to(`stream:${streamId}`).emit('stream:viewer-count', { count });
    syncPkViewerCount(streamId, count);
    roomOverlayService.emitThrottledViewersUpdate('live', String(streamId)).catch(() => {});
    socket.to(`stream:${streamId}`).emit('stream:viewer-left', {
      userId,
      viewerCount: count,
    });
  });

  // WebRTC P2P fallback signaling relays (when Agora is offline / dev mode)
  socket.on('stream:signal:request-stream', async ({ streamId }) => {
    if (!streamId) return;
    const payload = {
      peerSocketId: socket.id,
      peerUserId: socket.data.user?.userId,
      streamId,
    };
    getIO().to(`stream:${streamId}`).emit('stream:signal:peer-joined', payload);

    // Also notify host directly by user room if known
    try {
      const streamDoc = await LiveStream.findById(streamId).select('hostId').lean();
      if (streamDoc?.hostId) {
        getIO().to(`user:${streamDoc.hostId.toString()}`).emit('stream:signal:peer-joined', payload);
      }
    } catch {}
  });

  socket.on('stream:signal:offer', ({ toSocketId, offer, streamId }) => {
    if (toSocketId) {
      getIO().to(toSocketId).emit('stream:signal:offer', {
        fromSocketId: socket.id,
        offer,
        streamId,
      });
    }
  });

  socket.on('stream:signal:answer', ({ toSocketId, answer, streamId }) => {
    if (toSocketId) {
      getIO().to(toSocketId).emit('stream:signal:answer', {
        fromSocketId: socket.id,
        answer,
        streamId,
      });
    }
  });

  socket.on('stream:signal:candidate', ({ toSocketId, candidate, streamId }) => {
    if (toSocketId) {
      getIO().to(toSocketId).emit('stream:signal:candidate', {
        fromSocketId: socket.id,
        candidate,
        streamId,
      });
    }
  });

  // Dedicated PK Battle Dual-Video WebRTC Signaling Relays (Isolated from normal room live streams)
  socket.on('pk:signal:request-stream', async ({ streamId, targetHostId, battleId }: { streamId?: string; targetHostId?: string; battleId?: string }) => {
    if (!streamId && !targetHostId && !battleId) return;
    const payload = {
      peerSocketId: socket.id,
      peerUserId: socket.data.user?.userId,
      streamId,
      battleId,
    };

    let hostUserId = targetHostId;

    if (!hostUserId && battleId) {
      try {
        const { PkBattle } = await import('../models/PkBattle');
        const battle = await PkBattle.findById(battleId).select('teamA teamB streamIdA streamIdB').lean();
        if (battle) {
          if (battle.streamIdA?.toString() === streamId) {
            hostUserId = battle.teamA?.[0]?.toString();
          } else if (battle.streamIdB?.toString() === streamId) {
            hostUserId = battle.teamB?.[0]?.toString();
          }
        }
      } catch {}
    }

    if (!hostUserId && streamId) {
      try {
        const streamDoc = await LiveStream.findById(streamId).select('hostId').lean();
        if (streamDoc?.hostId) {
          hostUserId = streamDoc.hostId.toString();
        }
      } catch {}
    }

    if (hostUserId) {
      getIO().to(`user:${hostUserId}`).emit('pk:signal:peer-joined', payload);
      getIO().to(hostUserId).emit('pk:signal:peer-joined', payload);
    }
    if (streamId) {
      getIO().to(`stream:${streamId}`).emit('pk:signal:peer-joined', payload);
    }
  });

  socket.on('pk:signal:offer', ({ toSocketId, offer, battleId, streamId }) => {
    if (toSocketId) {
      getIO().to(toSocketId).emit('pk:signal:offer', {
        fromSocketId: socket.id,
        offer,
        battleId,
        streamId,
      });
    }
  });

  socket.on('pk:signal:answer', ({ toSocketId, answer, battleId, streamId }) => {
    if (toSocketId) {
      getIO().to(toSocketId).emit('pk:signal:answer', {
        fromSocketId: socket.id,
        answer,
        battleId,
        streamId,
      });
    }
  });

  socket.on('pk:signal:candidate', ({ toSocketId, candidate, battleId, streamId }) => {
    if (toSocketId) {
      getIO().to(toSocketId).emit('pk:signal:candidate', {
        fromSocketId: socket.id,
        candidate,
        battleId,
        streamId,
      });
    }
  });

  // Host ends the stream from the room — flips status server-side (authoritative).
  socket.on('stream:ended', async ({ streamId }, ack) => {
    try {
      const userId = socket.data.user?.userId;
      if (!userId || !streamId) return;

      // If host ends stream during active PK battle, auto-forfeit and award remaining host +300 points
      try {
        const { PkBattle } = await import('../models/PkBattle');
        const { pkService } = await import('../services/pk.service');
        const activePk = await PkBattle.findOne({
          status: 'active',
          $or: [{ teamA: userId }, { teamB: userId }],
        });
        if (activePk) {
          await pkService.endLivePk(activePk._id.toString(), userId);
        }
      } catch (err) {
        console.warn('[stream:ended PK forfeit error]:', err);
      }

      await streamService.endStream(streamId, userId);
      getIO().to(`stream:${streamId}`).emit('stream:ended', { streamId });
      streamSpeakersMap.delete(streamId);
      streamGiftersMap.delete(streamId);
      streamLikesMap.delete(streamId);
      streamFiltersMap.delete(streamId);
      if (typeof ack === 'function') ack?.({ success: true });
    } catch {
      if (typeof ack === 'function') ack?.({ success: false });
    }
  });

  // Real-time synchronization of Beauty & Color Filters across Host and Viewers
  socket.on('stream:filter:update', ({ streamId, smoothness, whitening, filterCss }) => {
    if (!streamId) return;
    const filterState: StreamFilterState = {
      smoothness: Number(smoothness) || 0,
      whitening: Number(whitening) || 0,
      filterCss: typeof filterCss === 'string' ? filterCss : '',
    };
    streamFiltersMap.set(streamId, filterState);
    // Broadcast live to all viewers in the stream room
    socket.to(`stream:${streamId}`).emit('stream:filter:update', {
      streamId,
      ...filterState,
    });
  });

  socket.on('stream:chat', async ({ streamId, message, mentions }: { streamId?: string; message?: string; mentions?: unknown }) => {
    const { userId, nickname, avatar, level, wealthLevel, liveLevel } = await getUserProfile(socket.data.user?.userId);
    const cleanMsg = String(message ?? '').trim().slice(0, MAX_MESSAGE_LENGTH);
    const cleanMentions = Array.isArray(mentions)
      ? mentions.map((id) => String(id).trim()).filter(Boolean).slice(0, 20)
      : [];
    if (streamId && cleanMsg) {
      roomFeedService.recordChat('live', String(streamId), {
        userId: String(userId || ''),
        nickname,
        avatar,
        level,
        message: cleanMsg,
        mentions: cleanMentions.length > 0 ? cleanMentions : undefined,
      });
    }
    // Emit to the whole room (including sender) so everyone, including the
    // sender, sees the message immediately.
    getIO().to(`stream:${streamId}`).emit('stream:chat-received', {
      userId,
      nickname,
      avatar,
      level,
      wealthLevel,
      liveLevel,
      message: cleanMsg,
      mentions: cleanMentions.length > 0 ? cleanMentions : undefined,
    });
  });

  socket.on('stream:gift', async ({ streamId, gift, count, receiverId, isFromHost: clientIsFromHost, senderId, senderNickname, clientGiftId }: any) => {
    const rawUserId = socket.data.user?.userId || senderId;
    const { userId, nickname, avatar, level, wealthLevel, liveLevel } = await getUserProfile(rawUserId);
    const finalUserId = userId || senderId || socket.data.user?.userId;
    const finalNickname = (nickname && nickname !== 'Guest') ? nickname : (senderNickname || 'Viewer');
    if (!streamId) return;

    let isFromHost = Boolean(clientIsFromHost);
    let streamHostId = '';
    let hostNickname = '';
    try {
      const stream = await LiveStream.findById(streamId).lean();
      if (stream?.hostId) {
        streamHostId = typeof stream.hostId === 'object' && (stream.hostId as any)._id
          ? (stream.hostId as any)._id.toString()
          : stream.hostId.toString();
        const hostUser = await User.findById(streamHostId).select('nickname name').lean();
        hostNickname = hostUser?.nickname || (hostUser as any)?.name || '';
      }
    } catch {}

    const cleanHostNick = hostNickname.trim().toLowerCase();
    const cleanSenderNick = finalNickname.trim().toLowerCase();

    if (
      (finalUserId && streamHostId && String(finalUserId) === streamHostId) ||
      (socket.data.user?.userId && streamHostId && String(socket.data.user.userId) === streamHostId) ||
      (cleanHostNick && cleanSenderNick && (cleanHostNick === cleanSenderNick || cleanHostNick.includes(cleanSenderNick) || cleanSenderNick.includes(cleanHostNick)))
    ) {
      isFromHost = true;
    }

    // Ensure host is completely removed from streamGiftersMap
    if (streamGiftersMap.has(streamId)) {
      if (streamHostId) streamGiftersMap.get(streamId)!.delete(streamHostId);
      if (finalUserId && isFromHost) streamGiftersMap.get(streamId)!.delete(String(finalUserId));
      if (socket.data.user?.userId && isFromHost) streamGiftersMap.get(streamId)!.delete(String(socket.data.user.userId));
    }

    // Track total gift value for ranking in this stream ONLY if sender is NOT the host!
    // The host should never be ranked in top gifters.
    if (finalUserId && !isFromHost) {
      if (!streamGiftersMap.has(streamId)) {
        streamGiftersMap.set(streamId, new Map());
      }
      const gifters = streamGiftersMap.get(streamId)!;
      const existing = gifters.get(String(finalUserId)) || {
        userId: String(finalUserId),
        nickname: finalNickname,
        avatar,
        totalGifts: 0,
      };
      const giftValue = calculateGiftShare((Number(gift?.priceDiamonds) || Number(gift?.priceCoins) || 1) * (Number(count) || 1), 70);
      existing.totalGifts += giftValue;
      existing.nickname = finalNickname;
      existing.avatar = avatar;
      gifters.set(String(finalUserId), existing);
    }

    const giftPayload = {
      id: `gift-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      clientGiftId,
      userId: finalUserId,
      nickname: finalNickname,
      avatar,
      level,
      wealthLevel,
      liveLevel,
      gift,
      count,
      receiverId,
      isFromHost,
    };

    // "host kono joind user k git korle ta live a float hbe na just j user k dewa hbe tar oikhane float korbe"
    if (isFromHost && receiverId) {
      // Direct host-to-user gift: ONLY emit to the specific recipient user!
      getIO().to(`user:${receiverId}`).emit('stream:gift-received', giftPayload);
      // And notify the sender directly so sender sees animation locally without room float
      socket.emit('stream:gift-received', giftPayload);
    } else {
      // Normal audience gift: broadcast to the whole room
      getIO().to(`stream:${streamId}`).emit('stream:gift-received', giftPayload);
    }

    // Broadcast updated Top 5 gifters to the room (excluding host)
    getIO().to(`stream:${streamId}`).emit('stream:top-gifters', {
      streamId,
      topGifters: getTopGifters(streamId, streamHostId, hostNickname),
    });

    // If stream is participating in an active PK battle, credit score to corresponding side!
    try {
      const { PkBattle } = await import('../models/PkBattle');
      const activeBattle = await PkBattle.findOne({
        $or: [
          { streamIdA: streamId },
          { streamIdB: streamId },
          { 'participants.streamId': streamId },
        ],
        status: 'active',
      });
      if (activeBattle) {
        const giftPoints = calculateGiftShare((Number(gift?.priceDiamonds) || Number(gift?.priceCoins) || 1) * (Number(count) || 1), 70);
        const isTargetHostB = receiverId && activeBattle.teamB.some((t: any) => t.toString() === receiverId);
        const targetSide = isTargetHostB || activeBattle.streamIdB?.toString() === streamId ? 'B' : 'A';

        const { pkService } = await import('../services/pk.service');
        await pkService.addLivePkScore({
          battleId: activeBattle._id.toString(),
          targetSide,
          amount: giftPoints,
          senderName: nickname,
          senderAvatar: avatar,
          giftName: gift?.name || 'Gift',
          giftIcon: gift?.icon || '🎁',
        });
      }
    } catch (e) {
      console.warn('[streamHandlers] pk score auto-update error:', e);
    }
  });

  // Viewer requests microphone access from the host
  socket.on('stream:mic:request', async ({ streamId, agoraUid }) => {
    try {
      const userId = socket.data.user?.userId;
      if (!userId || !streamId) return;

      if (typeof agoraUid === 'number' && Number.isFinite(agoraUid)) {
        if (!streamUserAgoraUidMap.has(streamId)) {
          streamUserAgoraUidMap.set(streamId, new Map());
        }
        streamUserAgoraUidMap.get(streamId)!.set(String(userId), agoraUid);
      }

      const stream = await LiveStream.findById(streamId).select('hostId').lean();
      if (!stream) return;

      const profile = await getUserProfile(userId);

      // Emit to the stream room (host handles this)
      getIO().to(`stream:${streamId}`).emit('stream:mic:requested', {
        streamId,
        hostId: stream.hostId.toString(),
        requester: {
          userId,
          nickname: profile.nickname,
          avatar: profile.avatar,
          level: profile.level,
        },
      });
    } catch (err) {
      console.error('[streamHandlers] stream:mic:request error:', err);
    }
  });

  // Host responds to the mic request (accept or decline)
  socket.on('stream:mic:respond', async (payload: any) => {
    try {
      const streamId = payload?.streamId;
      const requesterUserId = payload?.requesterUserId || payload?.requesterId;
      const isApproved = payload?.approved === true || payload?.approve === true || payload?.action === 'accept';
      const hostUserId = socket.data.user?.userId;

      if (!hostUserId || !streamId || !requesterUserId) {
        console.warn('[streamHandlers] stream:mic:respond missing parameters:', { hostUserId, streamId, requesterUserId });
        return;
      }

      const stream = await LiveStream.findById(streamId).select('hostId').lean();
      if (!stream) return;

      const streamHostId = typeof stream.hostId === 'object' && stream.hostId !== null
        ? ((stream.hostId as any)._id?.toString() || stream.hostId.toString())
        : String(stream.hostId);

      if (streamHostId !== String(hostUserId)) {
        console.warn('[streamHandlers] stream:mic:respond unauthorized:', { streamHostId, hostUserId });
        return;
      }

      if (isApproved) {
        if (!streamSpeakersMap.has(streamId)) {
          streamSpeakersMap.set(streamId, new Map());
        }
        const speakers = streamSpeakersMap.get(streamId)!;
        const profile = await getUserProfile(requesterUserId);

        speakers.set(requesterUserId, {
          userId: requesterUserId,
          nickname: profile.nickname,
          avatar: profile.avatar,
          isMuted: false,
          cameraApproved: false,
          cameraOn: false,
          agoraUid: streamUserAgoraUidMap.get(streamId)?.get(String(requesterUserId)),
          approvedAt: new Date(),
        });

        // Notify the viewer directly and the room
        getIO().to(`user:${requesterUserId}`).emit('stream:mic:response', {
          streamId,
          requesterUserId,
          approved: true,
          message: 'The host accepted your speak request!',
        });

        getIO().to(`stream:${streamId}`).emit('stream:mic:response', {
          streamId,
          requesterUserId,
          approved: true,
          message: 'The host accepted your speak request!',
        });

        getIO().to(`stream:${streamId}`).emit('stream:speakers-update', {
          streamId,
          speakers: getSpeakers(streamId),
        });

        // Broadcast announcement in chat
        getIO().to(`stream:${streamId}`).emit('stream:chat-received', {
          userId: 'system',
          nickname: 'System',
          avatar: '',
          message: `🎙️ ${profile.nickname} has been approved to speak!`,
        });
      } else {
        // Declined
        getIO().to(`user:${requesterUserId}`).emit('stream:mic:response', {
          streamId,
          requesterUserId,
          approved: false,
          message: 'The host declined your speak request.',
        });

        getIO().to(`stream:${streamId}`).emit('stream:mic:response', {
          streamId,
          requesterUserId,
          approved: false,
          message: 'The host declined your speak request.',
        });
      }
    } catch (err) {
      console.error('[streamHandlers] stream:mic:respond error:', err);
    }
  });

  // Speaker or Host toggles microphone mute/unmute
  socket.on('stream:mic:toggle', async ({ streamId, isMuted, targetUserId }) => {
    const currentUserId = socket.data.user?.userId;
    if (!currentUserId || !streamId) return;

    const stream = await LiveStream.findById(streamId).select('hostId').lean();
    const streamHostId = typeof stream?.hostId === 'object' && stream?.hostId !== null
      ? ((stream.hostId as any)._id?.toString() || stream.hostId.toString())
      : String(stream?.hostId);

    const isHost = streamHostId === String(currentUserId);
    const effectiveUserId = (isHost && targetUserId) ? String(targetUserId) : String(currentUserId);

    const speakers = streamSpeakersMap.get(streamId);
    if (speakers && speakers.has(effectiveUserId)) {
      const sp = speakers.get(effectiveUserId)!;
      sp.isMuted = !!isMuted;
      speakers.set(effectiveUserId, sp);

      // If host muted another user, instruct that user's client to force-mute their local microphone
      if (isHost && targetUserId && targetUserId !== currentUserId) {
        getIO().to(`user:${targetUserId}`).emit('stream:mic:force-mute', {
          streamId,
          targetUserId,
          isMuted: !!isMuted,
        });
        getIO().to(`stream:${streamId}`).emit('stream:mic:force-mute', {
          streamId,
          targetUserId,
          isMuted: !!isMuted,
        });
      }

      getIO().to(`stream:${streamId}`).emit('stream:speakers-update', {
        streamId,
        speakers: getSpeakers(streamId),
      });
    }
  });

  // Host mutes or removes speaker from microphone
  socket.on('stream:mic:kick', async ({ streamId, targetUserId }) => {
    const currentUserId = socket.data.user?.userId;
    if (!currentUserId || !streamId || !targetUserId) return;

    const stream = await LiveStream.findById(streamId).select('hostId').lean();
    const streamHostId = typeof stream?.hostId === 'object' && stream?.hostId !== null
      ? ((stream.hostId as any)._id?.toString() || stream.hostId.toString())
      : String(stream?.hostId);

    const isHost = streamHostId === String(currentUserId);
    if (!isHost && currentUserId !== targetUserId) {
      return;
    }

    const speakers = streamSpeakersMap.get(streamId);
    if (speakers) {
      speakers.delete(targetUserId);

      getIO().to(`user:${targetUserId}`).emit('stream:mic:kicked', {
        streamId,
        targetUserId,
        message: 'You have left the microphone.',
      });

      getIO().to(`stream:${streamId}`).emit('stream:mic:kicked', {
        streamId,
        targetUserId,
        message: 'You have left the microphone.',
      });

      getIO().to(`stream:${streamId}`).emit('stream:speakers-update', {
        streamId,
        speakers: getSpeakers(streamId),
      });
    }
  });

  // Host invites a friend or viewer to join the live call / microphone
  socket.on('stream:mic:invite', async ({ streamId, targetUserId }) => {
    try {
      const hostUserId = socket.data.user?.userId;
      if (!hostUserId || !streamId || !targetUserId) return;

      const stream = await LiveStream.findById(streamId).select('hostId title').lean();
      if (!stream) return;
      const streamHostId = typeof stream.hostId === 'object' && stream.hostId !== null
        ? ((stream.hostId as any)._id?.toString() || stream.hostId.toString())
        : String(stream.hostId);

      if (streamHostId !== String(hostUserId)) return;

      const hostUser = await User.findById(hostUserId).select('nickname avatar').lean();

      getIO().to(`user:${targetUserId}`).emit('stream:mic:invited', {
        streamId,
        hostId: hostUserId,
        hostNickname: hostUser?.nickname || 'Host',
        hostAvatar: hostUser?.avatar || '',
        streamTitle: stream.title || 'Live Stream',
      });

      socket.emit('stream:mic:invite-sent', { streamId, targetUserId });
    } catch (err) {
      console.error('[streamHandlers] stream:mic:invite error:', err);
    }
  });

  // Invited user responds to the host's call/mic invitation
  socket.on('stream:mic:invite-respond', async ({ streamId, accepted, agoraUid }) => {
    try {
      const userId = socket.data.user?.userId;
      if (!userId || !streamId) return;

      if (typeof agoraUid === 'number' && Number.isFinite(agoraUid)) {
        if (!streamUserAgoraUidMap.has(streamId)) {
          streamUserAgoraUidMap.set(streamId, new Map());
        }
        streamUserAgoraUidMap.get(streamId)!.set(String(userId), agoraUid);
      }

      if (accepted) {
        const userDoc = await User.findById(userId).select('nickname avatar').lean();
        if (!streamSpeakersMap.has(streamId)) {
          streamSpeakersMap.set(streamId, new Map());
        }
        const speakers = streamSpeakersMap.get(streamId)!;
        speakers.set(String(userId), {
          userId: String(userId),
          nickname: userDoc?.nickname || 'Guest',
          avatar: userDoc?.avatar || '',
          isMuted: false,
          cameraApproved: false,
          cameraOn: false,
          agoraUid: streamUserAgoraUidMap.get(streamId)?.get(String(userId)),
          approvedAt: new Date(),
        });

        getIO().to(`user:${userId}`).emit('stream:mic:response', {
          streamId,
          requesterUserId: String(userId),
          requesterId: String(userId),
          approved: true,
          accepted: true,
          message: 'You joined the live call!',
        });

        getIO().to(`stream:${streamId}`).emit('stream:speakers-update', {
          streamId,
          speakers: getSpeakers(streamId),
        });

        getIO().to(`stream:${streamId}`).emit('stream:chat-received', {
          userId: 'system',
          nickname: 'System',
          avatar: '',
          message: `🎙️ ${userDoc?.nickname || 'Guest'} joined the live call!`,
        });
      } else {
        const userDoc = await User.findById(userId).select('nickname').lean();
        getIO().to(`stream:${streamId}`).emit('stream:mic:invite-declined', {
          streamId,
          userId: String(userId),
          nickname: userDoc?.nickname || 'User',
        });
      }
    } catch (err) {
      console.error('[streamHandlers] stream:mic:invite-respond error:', err);
    }
  });

  // Seated co-speaker requests permission from host to turn on their camera
  socket.on('stream:camera:request', async ({ streamId, agoraUid }) => {
    try {
      const userId = socket.data.user?.userId;
      if (!userId || !streamId) return;

      const speakers = streamSpeakersMap.get(streamId);
      const sp = speakers?.get(String(userId));
      if (!sp) return; // Only seated co-speakers can request camera

      if (typeof agoraUid === 'number' && Number.isFinite(agoraUid)) {
        if (!streamUserAgoraUidMap.has(streamId)) {
          streamUserAgoraUidMap.set(streamId, new Map());
        }
        streamUserAgoraUidMap.get(streamId)!.set(String(userId), Number(agoraUid));
        sp.agoraUid = Number(agoraUid);
      }

      const stream = await LiveStream.findById(streamId).select('hostId').lean();
      if (!stream) return;

      const streamHostId = typeof stream.hostId === 'object' && stream.hostId !== null
        ? ((stream.hostId as any)._id?.toString() || stream.hostId.toString())
        : String(stream.hostId);

      const profile = await getUserProfile(userId);

      getIO().to(`stream:${streamId}`).emit('stream:camera:requested', {
        streamId,
        hostId: streamHostId,
        requester: {
          userId: String(userId),
          nickname: profile.nickname,
          avatar: profile.avatar,
          level: profile.level,
        },
      });
    } catch (err) {
      console.error('[streamHandlers] stream:camera:request error:', err);
    }
  });

  // Host responds to a co-speaker's camera request
  socket.on('stream:camera:respond', async (payload: any) => {
    try {
      const streamId = payload?.streamId;
      const requesterUserId = String(payload?.requesterUserId || payload?.requesterId || '');
      const isApproved = payload?.approved === true || payload?.approve === true || payload?.action === 'accept';
      const hostUserId = socket.data.user?.userId;

      if (!hostUserId || !streamId || !requesterUserId) return;

      const stream = await LiveStream.findById(streamId).select('hostId').lean();
      if (!stream) return;

      const streamHostId = typeof stream.hostId === 'object' && stream.hostId !== null
        ? ((stream.hostId as any)._id?.toString() || stream.hostId.toString())
        : String(stream.hostId);

      if (streamHostId !== String(hostUserId)) return;

      const sp = streamSpeakersMap.get(streamId)?.get(requesterUserId);
      if (isApproved && sp) {
        sp.cameraApproved = true;
        sp.cameraOn = true;

        getIO().to(`user:${requesterUserId}`).emit('stream:camera:response', {
          streamId,
          requesterUserId,
          approved: true,
          message: 'The host approved your camera request!',
        });

        getIO().to(`stream:${streamId}`).emit('stream:camera:response', {
          streamId,
          requesterUserId,
          approved: true,
          message: 'The host approved your camera request!',
        });

        getIO().to(`stream:${streamId}`).emit('stream:speakers-update', {
          streamId,
          speakers: getSpeakers(streamId),
        });

        getIO().to(`stream:${streamId}`).emit('stream:chat-received', {
          userId: 'system',
          nickname: 'System',
          avatar: '',
          message: `📹 ${sp.nickname} turned on their camera!`,
        });
      } else {
        getIO().to(`user:${requesterUserId}`).emit('stream:camera:response', {
          streamId,
          requesterUserId,
          approved: false,
          message: 'The host declined your camera request.',
        });

        getIO().to(`stream:${streamId}`).emit('stream:camera:response', {
          streamId,
          requesterUserId,
          approved: false,
          message: 'The host declined your camera request.',
        });
      }
    } catch (err) {
      console.error('[streamHandlers] stream:camera:respond error:', err);
    }
  });

  // Co-speaker or Host toggles co-speaker camera state
  socket.on('stream:camera:toggle', async ({ streamId, cameraOn, targetUserId, agoraUid }) => {
    try {
      const currentUserId = socket.data.user?.userId;
      if (!currentUserId || !streamId) return;

      const stream = await LiveStream.findById(streamId).select('hostId').lean();
      if (!stream) return;

      const streamHostId = typeof stream.hostId === 'object' && stream.hostId !== null
        ? ((stream.hostId as any)._id?.toString() || stream.hostId.toString())
        : String(stream.hostId);

      const isHost = streamHostId === String(currentUserId);
      const effectiveUserId = (isHost && targetUserId) ? String(targetUserId) : String(currentUserId);

      const sp = streamSpeakersMap.get(streamId)?.get(effectiveUserId);
      if (!sp) return;

      if (!isHost && cameraOn && !sp.cameraApproved) {
        return;
      }

      if (typeof agoraUid === 'number' && Number.isFinite(agoraUid)) {
        if (!streamUserAgoraUidMap.has(streamId)) {
          streamUserAgoraUidMap.set(streamId, new Map());
        }
        streamUserAgoraUidMap.get(streamId)!.set(effectiveUserId, Number(agoraUid));
        sp.agoraUid = Number(agoraUid);
      }

      sp.cameraOn = !!cameraOn;

      if (isHost && targetUserId && String(targetUserId) !== String(currentUserId)) {
        getIO().to(`user:${targetUserId}`).emit('stream:camera:force-toggle', {
          streamId,
          targetUserId: String(targetUserId),
          cameraOn: !!cameraOn,
        });
        getIO().to(`stream:${streamId}`).emit('stream:camera:force-toggle', {
          streamId,
          targetUserId: String(targetUserId),
          cameraOn: !!cameraOn,
        });
      }

      getIO().to(`stream:${streamId}`).emit('stream:speakers-update', {
        streamId,
        speakers: getSpeakers(streamId),
      });
    } catch (err) {
      console.error('[streamHandlers] stream:camera:toggle error:', err);
    }
  });

  socket.on('stream:highlight', async ({ streamId, message }, ack) => {
    try {
      const userId = socket.data.user?.userId;
      if (!userId) return ack?.({ success: false, error: 'Not authenticated' });
      if (!message || !String(message).trim()) return ack?.({ success: false, error: 'Message is required' });

      // Atomic diamond deduction — prevents double-spend on rapid taps
      const updated = await User.findOneAndUpdate(
        { _id: userId, diamonds: { $gte: HIGHLIGHT_COST } },
        { $inc: { diamonds: -HIGHLIGHT_COST } },
        { new: true }
      );
      if (!updated) return ack?.({ success: false, error: 'Insufficient diamonds' });

      // Ledger entry (audit trail)
      await Transaction.create({
        userId,
        type: 'highlight',
        amount: HIGHLIGHT_COST,
        currency: 'diamond',
        targetId: streamId,
        targetModel: 'User',
        status: 'completed',
        description: `Highlighted message in live stream`,
      }).catch(() => {});

      // Real-time balance sync to the sender's other devices
      try {
        getIO().to(`user:${userId}`).emit('balance:update', {
          diamonds: updated.diamonds,
        });
      } catch {
        // socket not initialized
      }

      const { nickname, avatar } = await getUserProfile(userId);

      // Broadcast the highlight to the whole room
      getIO().to(`stream:${streamId}`).emit('stream:highlight-received', {
        userId,
        nickname,
        avatar,
        message: String(message).trim().slice(0, MAX_MESSAGE_LENGTH),
      });

      ack?.({ success: true, senderBalance: updated.diamonds });
    } catch (err: any) {
      ack?.({ success: false, error: err?.message || 'Failed to highlight message' });
    }
  });

  socket.on('stream:reward', async ({ streamId, receiverId, amount, note }: any, ack: any) => {
    try {
      const senderId = socket.data.user?.userId;
      if (!senderId) return ack?.({ success: false, error: 'Unauthorized' });

      const points = Math.floor(Number(amount));
      if (!points || points <= 0) return ack?.({ success: false, error: 'Invalid diamond amount' });

      const { incomeService } = await import('../services/income.service');
      const result = await incomeService.transferPoints(senderId, String(receiverId).trim(), points, 'diamond');

      const sender = await User.findById(senderId).select('nickname avatar uid').lean();
      const receiver = await User.findById(receiverId).select('nickname avatar uid').lean();

      // Broadcast reward event to everyone in the live room
      getIO().to(`stream:${streamId}`).emit('stream:reward-received', {
        streamId,
        senderId,
        senderName: sender?.nickname || 'Host',
        senderAvatar: sender?.avatar,
        receiverId,
        receiverName: receiver?.nickname || 'Audience',
        receiverAvatar: receiver?.avatar,
        amount: points,
        note: note || '',
        createdAt: new Date().toISOString(),
      });

      ack?.({ success: true, balance: result.balance, finalAmount: result.finalAmount });
    } catch (err: any) {
      ack?.({ success: false, error: err?.message || 'Failed to reward diamonds' });
    }
  });

  socket.on('stream:like', async ({ streamId, nickname: clientNickname, avatar: clientAvatar }: any) => {
    if (!streamId) return;

    if (!streamLikesMap.has(streamId)) {
      streamLikesMap.set(streamId, new Set<string>());
    }
    const likesSet = streamLikesMap.get(streamId)!;

    const rawUserId = socket.data.user?.userId;
    const userKey = rawUserId ? String(rawUserId) : (socket.id || clientNickname || 'anonymous');

    // "ekjon user bar bar love delew 1 bar e count hbe"
    // Only counted once per user in this stream
    const isFirstLike = !likesSet.has(userKey);
    if (isFirstLike) {
      likesSet.add(userKey);
    }

    let nickname = clientNickname || 'Someone';
    let avatar = clientAvatar || '';

    if (rawUserId) {
      try {
        const u = await getUserProfile(rawUserId);
        if (u.nickname && u.nickname !== 'Guest') nickname = u.nickname;
        if (u.avatar) avatar = u.avatar;
      } catch {}
    }

    // Real-time reaction count — broadcast to the whole room so the host sees
    // every viewer's like (and the sender sees their own).
    getIO().to(`stream:${streamId}`).emit('stream:like-received', {
      userId: rawUserId,
      nickname,
      avatar,
      isCounted: isFirstLike,
      totalLikes: likesSet.size,
    });

    // If an active PK battle is ongoing on this stream and this is user's first like for this battle:
    try {
      const { PkBattle } = await import('../models/PkBattle');
      const activePk = await PkBattle.findOne({
        $or: [
          { streamIdA: streamId },
          { streamIdB: streamId },
          { 'participants.streamId': streamId },
        ],
        status: 'active',
      });
      if (activePk) {
        const battleId = activePk._id.toString();
        if (!pkBattleLikesMap.has(battleId)) {
          pkBattleLikesMap.set(battleId, new Set<string>());
        }
        const bSet = pkBattleLikesMap.get(battleId)!;
        if (!bSet.has(userKey)) {
          bSet.add(userKey);
          const targetSide = activePk.streamIdA?.toString() === streamId ? 'A' : 'B';
          const { pkService } = await import('../services/pk.service');
          await pkService.addLivePkScore({
            battleId,
            targetSide,
            amount: 100,
            senderName: nickname,
            senderAvatar: avatar,
            giftName: 'Love ❤️',
            giftIcon: '❤️',
          });
        }
      }
    } catch (pkLikeErr) {
      console.warn('[stream:like] pk score add error:', pkLikeErr);
    }
  });

  // Dedicated 1-time Love press in PK Battle (+100 PK score per user)
  socket.on('pk:live:like', async ({ battleId, side, streamId }: { battleId: string; side?: 'A' | 'B'; streamId?: string }) => {
    try {
      if (!battleId) return;
      const rawUserId = socket.data.user?.userId;
      const userKey = rawUserId ? String(rawUserId) : socket.id;

      if (!pkBattleLikesMap.has(battleId)) {
        pkBattleLikesMap.set(battleId, new Set<string>());
      }
      const battleLikes = pkBattleLikesMap.get(battleId)!;

      if (battleLikes.has(userKey)) {
        socket.emit('pk:live:like:error', { message: 'You have already added Love points for this battle! (1 per battle)' });
        return;
      }

      battleLikes.add(userKey);

      const { PkBattle } = await import('../models/PkBattle');
      const { pkService } = await import('../services/pk.service');
      const battle = await PkBattle.findById(battleId);
      if (!battle || battle.status !== 'active') return;

      let targetSide: 'A' | 'B' = side === 'B' ? 'B' : 'A';
      if (streamId) {
        targetSide = battle.streamIdA?.toString() === streamId ? 'A' : 'B';
      }

      const profile = await getUserProfile(rawUserId);

      await pkService.addLivePkScore({
        battleId,
        targetSide,
        amount: 100,
        senderName: profile?.nickname || 'Supporter',
        senderAvatar: profile?.avatar || '',
        giftName: 'Love ❤️',
        giftIcon: '❤️',
      });

      socket.emit('pk:live:like:success', { battleId, points: 100, targetSide });
    } catch (err: any) {
      console.warn('[pk:live:like error]:', err?.message || err);
    }
  });

  // Free +1 PK tap boost (Flower = left/Team A, Egg = right/Team B) with host self-tap block, 200-tap per-user cap, & batched DB $inc
  socket.on(
    'pk:tap_boost',
    async (data: { pkId?: string; battleId?: string; targetSide?: 'left' | 'right'; side?: 'A' | 'B' }) => {
      try {
        const battleId = String(data?.pkId || data?.battleId || '').trim();
        if (!battleId) return;

        const targetSide: 'A' | 'B' | null =
          data?.side === 'A' || data?.side === 'B'
            ? data.side
            : data?.targetSide === 'left'
            ? 'A'
            : data?.targetSide === 'right'
            ? 'B'
            : null;
        if (!targetSide) return;

        const rawUserId = socket.data.user?.userId ? String(socket.data.user.userId) : '';
        const meta = await getPkBattleTapMeta(battleId);
        if (!meta.isActive) return;

        // Block active PK hosts from tapping to boost their own score
        if (rawUserId && meta.hostIds.has(rawUserId)) {
          socket.emit('pk:tap_boost:rejected', {
            battleId,
            reason: 'host_blocked',
            message: 'Hosts cannot tap to boost their own PK score',
          });
          return;
        }

        const userIdentity = rawUserId || socket.id;
        let battleCounts = pkUserTapCountsMap.get(battleId);
        if (!battleCounts) {
          battleCounts = new Map<string, number>();
          pkUserTapCountsMap.set(battleId, battleCounts);
        }
        const currentCount = battleCounts.get(userIdentity) || 0;
        if (currentCount >= PK_TAP_MAX_PER_USER_PER_BATTLE) {
          socket.emit('pk:tap_boost:cap', {
            battleId,
            maxTapsReached: true,
            tapCount: currentCount,
            maxTaps: PK_TAP_MAX_PER_USER_PER_BATTLE,
          });
          return;
        }

        const rateKey = `${battleId}:${userIdentity}`;
        const now = Date.now();
        const rate = pkTapRateMap.get(rateKey);
        if (!rate || now - rate.windowStart >= 1000) {
          pkTapRateMap.set(rateKey, { windowStart: now, count: 1 });
        } else {
          if (rate.count >= PK_TAP_MAX_PER_SECOND) return;
          rate.count += 1;
        }

        const nextCount = currentCount + 1;
        battleCounts.set(userIdentity, nextCount);
        if (nextCount >= PK_TAP_MAX_PER_USER_PER_BATTLE) {
          socket.emit('pk:tap_boost:cap', {
            battleId,
            maxTapsReached: true,
            tapCount: nextCount,
            maxTaps: PK_TAP_MAX_PER_USER_PER_BATTLE,
          });
        }

        let buf = pkTapBoostBuffer.get(battleId);
        if (!buf) {
          buf = { deltaA: 0, deltaB: 0, timer: null };
          pkTapBoostBuffer.set(battleId, buf);
        }
        if (targetSide === 'A') {
          buf.deltaA += 1;
        } else {
          buf.deltaB += 1;
        }

        if (!buf.timer) {
          buf.timer = setTimeout(() => {
            void flushPkTapBoost(battleId);
          }, PK_TAP_FLUSH_MS);
        }
      } catch (err: any) {
        console.warn('[pk:tap_boost error]:', err?.message || err);
      }
    }
  );

  // ── LIVE PK BATTLE SOCKET EVENTS ──────────────────────────────────
  socket.on('pk:live:invite:send', async (data: any) => {
    try {
      const inviterId = socket.data.user?.userId;
      if (!inviterId || !data?.inviterStreamId || !data?.targetHostId) return;
      const { pkService } = await import('../services/pk.service');
      await pkService.inviteLivePk({
        inviterId,
        inviterStreamId: data.inviterStreamId,
        targetHostId: data.targetHostId,
        targetStreamId: data.targetStreamId,
        durationMinutes: Number(data.durationMinutes) || 3,
        durationSeconds: data.durationSeconds === null ? null : data.durationSeconds !== undefined ? Number(data.durationSeconds) : undefined,
        isUnlimitedTime: Boolean(data.isUnlimitedTime),
        pkMode: data.pkMode,
        maxParticipants: data.maxParticipants ? Number(data.maxParticipants) : undefined,
        roomType: data.roomType,
        partyRoomId: data.partyRoomId,
        battleId: data.battleId,
      });
    } catch (e: any) {
      socket.emit('pk:live:error', { message: e?.message || 'Failed to send PK invitation' });
    }
  });

  socket.on('pk:live:invite:respond', async (data: any) => {
    try {
      const responderId = socket.data.user?.userId;
      if (!responderId || !data?.battleId) return;
      const { pkService } = await import('../services/pk.service');
      await pkService.respondLivePk({
        battleId: data.battleId,
        responderId,
        accept: Boolean(data.accept),
      });
    } catch (e: any) {
      socket.emit('pk:live:error', { message: e?.message || 'Failed to respond to PK invitation' });
    }
  });

  socket.on('pk:live:battle:leave', async (data: any) => {
    try {
      const userId = socket.data.user?.userId;
      if (!data?.battleId || !userId) return;
      const { pkService } = await import('../services/pk.service');
      await pkService.endLivePk(data.battleId, userId);
    } catch (e: any) {
      console.warn('[streamHandlers] pk leave error:', e);
    }
  });

  socket.on('pk:live:battle:end', async (data: any) => {
    try {
      if (!data?.battleId) return;
      const { pkService } = await import('../services/pk.service');
      await pkService.endLivePk(data.battleId, data.forfeitedBy);
    } catch (e: any) {
      console.warn('[streamHandlers] pk end error:', e);
    }
  });

  socket.on('pk:wish:update', (data: any) => {
    if (!data?.battleId) return;
    getIO().to(`pk:${data.battleId}`).emit('pk:wish:update', {
      battleId: data.battleId,
      wish: data.wish || null,
      eventId: `${data.battleId}:wish:${Date.now()}`,
    });
  });

  socket.on('pk:seat:update', (data: any) => {
    if (!data?.battleId) return;
    getIO().to(`pk:${data.battleId}`).emit('pk:seat:update', {
      battleId: data.battleId,
      topGifters: Array.isArray(data.topGifters) ? data.topGifters.slice(0, 3) : [],
      coGuests: Array.isArray(data.coGuests) ? data.coGuests.slice(0, 3) : [],
      eventId: `${data.battleId}:seat:${Date.now()}`,
    });
  });

  socket.on('pk:guest:update', (data: any) => {
    if (!data?.battleId) return;
    getIO().to(`pk:${data.battleId}`).emit('pk:guest:update', {
      battleId: data.battleId,
      coGuests: Array.isArray(data.coGuests) ? data.coGuests.slice(0, 3) : [],
      eventId: `${data.battleId}:guest:${Date.now()}`,
    });
  });

  socket.on('pk:reward:claimed', (data: any) => {
    if (!data?.battleId || !data?.claimedBy) return;
    getIO().to(`pk:${data.battleId}`).emit('pk:reward:claimed', {
      battleId: data.battleId,
      claimedBy: data.claimedBy,
      eventId: `${data.battleId}:reward:${data.claimedBy}`,
    });
  });
  socket.on('pk:opponentAudioMute', (data: { battleId?: string; roomId?: string; muted?: boolean }) => {
    const roomId = typeof data?.roomId === 'string' ? data.roomId.trim() : '';
    if (!roomId) return;
    getIO().to(`stream:${roomId}`).emit('pk:opponentAudioMute', {
      battleId: data?.battleId,
      roomId,
      muted: Boolean(data?.muted),
    });
  });

  socket.on('pk:team:mic_toggle', async (data: { battleId?: string; userId?: string; isMuted?: boolean }) => {
    try {
      const battleId = String(data?.battleId || '').trim();
      const uid = String(data?.userId || socket.data.user?.userId || '').trim();
      if (!battleId || !uid) return;
      const isMuted = Boolean(data?.isMuted);
      const { PkBattle } = await import('../models/PkBattle');
      const battle = await PkBattle.findOneAndUpdate(
        { _id: battleId, 'participants.userId': uid },
        { $set: { 'participants.$.isMuted': isMuted } },
        { new: true }
      ).lean();
      const payload = { battleId, userId: uid, isMuted };
      const io = getIO();
      io.to(`pk:${battleId}`).emit('pk:team:mic_toggle', payload);
      if (battle) {
        if (battle.streamIdA) io.to(`stream:${battle.streamIdA.toString()}`).emit('pk:team:mic_toggle', payload);
        if (battle.streamIdB) io.to(`stream:${battle.streamIdB.toString()}`).emit('pk:team:mic_toggle', payload);
        if (battle.partyRoomId) io.to(`room:${battle.partyRoomId.toString()}`).emit('pk:team:mic_toggle', payload);
        for (const p of battle.participants || []) {
          if ((p as any).streamId) io.to(`stream:${(p as any).streamId}`).emit('pk:team:mic_toggle', payload);
        }
      }
    } catch {}
  });

  // PK-only subscriber token renewal for long PK battles (backward-compatible optional event)
  socket.on('pk:live:renew-token', async (data: any, ack?: (res: any) => void) => {
    try {
      const channel = typeof data?.channel === 'string' ? data.channel.trim() : '';
      if (!channel) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Missing channel' });
        return;
      }
      const { generateAgoraToken } = await import('../config/agora');
        const { hashUserIdToAgoraUid } = await import('../services/pk.service');
      const role = data?.role === 'publisher' ? 'publisher' : 'subscriber'; const rUid = Number.isFinite(Number(data?.uid)) && Number(data?.uid) > 0 ? Number(data.uid) : 0; const token = generateAgoraToken(channel, rUid, role);
      if (typeof ack === 'function') {
        ack({ ok: true, token, channel, battleId: data?.battleId });
      }
      socket.emit('pk:live:token-renewed', { battleId: data?.battleId, channel, token });
    } catch (e: any) {
      if (typeof ack === 'function') ack({ ok: false, error: e?.message || 'Token renew failed' });
    }
  });

  // -- PK AUDIENCE CALL-IN (GUEST VOICE SEAT) -------------------------
  const activePkCallGuests = new Map<string, { battleId: string; roomId: string; userId: string }>();

  const emitToPkTargets = async (battleId: string, event: string, payload: any, extraUserId?: string) => {
    const io = getIO();
    const targets = new Set<string>(['pk:' + battleId]);
    if (extraUserId) {
      targets.add(String(extraUserId));
      targets.add('user:' + extraUserId);
    }
    try {
      const { PkBattle } = await import('../models/PkBattle');
      const battle: any = await PkBattle.findById(battleId)
        .select('streamIdA streamIdB partyRoomId participants.streamId')
        .lean();
      if (battle) {
        if (battle.streamIdA) targets.add('stream:' + battle.streamIdA.toString());
        if (battle.streamIdB) targets.add('stream:' + battle.streamIdB.toString());
        if (battle.partyRoomId) targets.add('room:' + battle.partyRoomId.toString());
        for (const p of battle.participants || []) {
          if (p?.streamId) targets.add('stream:' + p.streamId.toString());
        }
      }
    } catch {}
    targets.forEach((t) => io.to(t).emit(event, payload));
  };

  socket.on('pk:call-request', async (data: any) => {
    try {
      const battleId = String(data?.battleId || '').trim();
      const hostId = String(data?.hostId || '').trim();
      const roomId = String(data?.roomId || '').trim();
      const userId = String(data?.userId || socket.data.user?.userId || '').trim();
      if (!battleId || !hostId || !userId) return;
      const payload = {
        battleId,
        roomId,
        hostId,
        userId,
        userName: String(data?.userName || 'Guest'),
        userAvatar: String(data?.userAvatar || ''),
      };
      const io = getIO();
      io.to(hostId).emit('pk:call-request-received', payload);
      io.to('user:' + hostId).emit('pk:call-request-received', payload);
      if (roomId) {
        io.to('stream:' + roomId).emit('pk:call-request-received', payload);
        io.to('room:' + roomId).emit('pk:call-request-received', payload);
      }
    } catch {}
  });

  socket.on('pk:call-cancel', (data: any) => {
    const battleId = String(data?.battleId || '').trim();
    const hostId = String(data?.hostId || '').trim();
    const roomId = String(data?.roomId || '').trim();
    const userId = String(data?.userId || socket.data.user?.userId || '').trim();
    if (!battleId || !userId) return;
    const io = getIO();
    const payload = { battleId, roomId, hostId, userId };
    if (hostId) {
      io.to(hostId).emit('pk:call-cancelled', payload);
      io.to('user:' + hostId).emit('pk:call-cancelled', payload);
    }
    if (roomId) {
      io.to('stream:' + roomId).emit('pk:call-cancelled', payload);
      io.to('room:' + roomId).emit('pk:call-cancelled', payload);
    }
  });

  socket.on('pk:call-approve', async (data: any) => {
    try {
      const battleId = String(data?.battleId || '').trim();
      const userId = String(data?.userId || '').trim();
      const roomId = String(data?.roomId || '').trim();
      if (!battleId || !userId) return;
      const { generateAgoraToken } = await import('../config/agora');
        const { hashUserIdToAgoraUid } = await import('../services/pk.service');
      const guestChannel = 'pk_call_' + battleId;
      const guestRtcUid = 100005;
      const guestToken = generateAgoraToken(guestChannel, guestRtcUid, 'publisher');
      const guestSubToken = generateAgoraToken(guestChannel, 0, 'subscriber');
      activePkCallGuests.set(battleId, { battleId, roomId, userId });
      const payload = {
        battleId,
        roomId,
        hostId: String(data?.hostId || socket.data.user?.userId || ''),
        userId,
        userName: String(data?.userName || 'Guest'),
        userAvatar: String(data?.userAvatar || ''),
        isMuted: false,
        guestChannel,
        guestRtcUid,
        guestToken,
        guestSubToken,
      };
      await emitToPkTargets(battleId, 'pk:call-approved', payload, userId);
    } catch {}
  });

  socket.on('pk:call-reject', (data: any) => {
    const battleId = String(data?.battleId || '').trim();
    const userId = String(data?.userId || '').trim();
    if (!battleId || !userId) return;
    const io = getIO();
    const payload = { battleId, roomId: String(data?.roomId || ''), userId };
    io.to(userId).emit('pk:call-rejected', payload);
    io.to('user:' + userId).emit('pk:call-rejected', payload);
  });

  socket.on('pk:call-end', async (data: any) => {
    const battleId = String(data?.battleId || '').trim();
    if (!battleId) return;
    const userId = data?.userId ? String(data.userId).trim() : undefined;
    activePkCallGuests.delete(battleId);
    await emitToPkTargets(
      battleId,
      'pk:call-ended',
      {
        battleId,
        roomId: String(data?.roomId || ''),
        userId,
        kickedByHost: Boolean(data?.kickedByHost),
      },
      userId
    );
  });

  socket.on('disconnect', () => {
    const uid = String(socket.data.user?.userId || '').trim();
    if (!uid) return;
    for (const [bId, g] of activePkCallGuests.entries()) {
      if (g.userId === uid) {
        activePkCallGuests.delete(bId);
        void emitToPkTargets(bId, 'pk:call-ended', { battleId: bId, roomId: g.roomId, userId: uid }, uid);
      }
    }
  });

  socket.on('pk:call-mic-toggle', async (data: any) => {
    const battleId = String(data?.battleId || '').trim();
    const userId = String(data?.userId || socket.data.user?.userId || '').trim();
    if (!battleId || !userId) return;
    await emitToPkTargets(battleId, 'pk:call-mic-toggle', { battleId, userId, isMuted: Boolean(data?.isMuted) });
  });
};