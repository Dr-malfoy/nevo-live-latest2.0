import mongoose from 'mongoose';
import { LiveStream, Room, Transaction, User } from '../models';
import { getIO } from '../socket';
import { roomFeedService } from './roomFeed.service';

export const HOST_GAME_REWARD_TIERS = [50, 100, 200] as const;
export type HostGameRewardTier = (typeof HOST_GAME_REWARD_TIERS)[number];

export interface ActiveRoomContext {
  roomType: 'live' | 'party';
  roomId: string;
  hostId: string;
}

export interface HostGameRewardResult {
  rewarded: boolean;
  roomType: 'live' | 'party';
  roomId: string;
  hostId: string;
  playerId: string;
  gameKey: string;
  roundId: string;
  amount: HostGameRewardTier;
  hostBalance: number;
  message: string;
}

/**
 * Resolve whether a player is currently seated on or active inside an active
 * Party board or Live stream. Returns null if playing outside of a room or if
 * the player is the room host themselves.
 */
async function detectActiveRoomContext(playerId: string): Promise<ActiveRoomContext | null> {
  if (!mongoose.Types.ObjectId.isValid(playerId)) {
    return null;
  }

  // 1. Check if seated on an active Party room board
  const seatedPartyRoom = await Room.findOne({
    status: 'active',
    'seats.userId': playerId,
  })
    .select('_id ownerId')
    .lean();

  if (seatedPartyRoom?.ownerId) {
    const hostId = String(seatedPartyRoom.ownerId);
    if (hostId === playerId) return null;
    return {
      roomType: 'party',
      roomId: String(seatedPartyRoom._id),
      hostId,
    };
  }

  // 2. Check if active inside a Live stream (viewers array)
  const activeStream = await LiveStream.findOne({
    status: 'live',
    viewers: playerId,
  })
    .select('_id hostId')
    .lean();

  if (activeStream?.hostId) {
    const hostId = String(activeStream.hostId);
    if (hostId === playerId) return null;
    return {
      roomType: 'live',
      roomId: String(activeStream._id),
      hostId,
    };
  }

  // 3. Fallback: inspect the player's connected sockets for active room:<id> or stream:<id> rooms
  try {
    const io = getIO();
    const userSockets = await io.in(`user:${playerId}`).fetchSockets();
    for (const sock of userSockets) {
      for (const roomName of sock.rooms) {
        if (roomName.startsWith('room:')) {
          const id = roomName.slice('room:'.length);
          if (mongoose.Types.ObjectId.isValid(id)) {
            const room = await Room.findOne({ _id: id, status: 'active' })
              .select('_id ownerId')
              .lean();
            if (room?.ownerId) {
              const hostId = String(room.ownerId);
              if (hostId === playerId) return null;
              return { roomType: 'party', roomId: String(room._id), hostId };
            }
          }
        } else if (roomName.startsWith('stream:')) {
          const id = roomName.slice('stream:'.length);
          if (mongoose.Types.ObjectId.isValid(id)) {
            const stream = await LiveStream.findOne({ _id: id, status: 'live' })
              .select('_id hostId')
              .lean();
            if (stream?.hostId) {
              const hostId = String(stream.hostId);
              if (hostId === playerId) return null;
              return { roomType: 'live', roomId: String(stream._id), hostId };
            }
          }
        }
      }
    }
  } catch {
    // Socket.IO may not be initialized in unit tests
  }

  return null;
}

export function pickHostRewardTier(): HostGameRewardTier {
  return HOST_GAME_REWARD_TIERS[Math.floor(Math.random() * HOST_GAME_REWARD_TIERS.length)];
}

export const hostGameRewardService = {
  detectActiveRoomContext,

  /**
   * Grants a random [50, 100, 200] diamond reward to the host when a player
   * completes a game round (win or loss) while seated on or inside an active
   * Live stream or Party room. Idempotent per (gameKey, playerId, roundId).
   */
  async rewardHostForCompletedRound(params: {
    playerId: string;
    gameKey: string;
    roundId: string;
  }): Promise<HostGameRewardResult | null> {
    const { playerId, gameKey, roundId } = params;
    if (!playerId || !gameKey || !roundId) return null;

    const context = await detectActiveRoomContext(playerId);
    if (!context) return null;

    const { roomType, roomId, hostId } = context;
    if (!mongoose.Types.ObjectId.isValid(hostId) || hostId === playerId) {
      return null;
    }

    const idempotencyKey = `host_game_reward:${gameKey}:${playerId}:${roundId}`;

    // Fast-path idempotency check to avoid unnecessary writes on reconnect/retry
    const existing = await Transaction.findOne({ idempotencyKey }).select('_id').lean();
    if (existing) {
      return null;
    }

    const hostExists = await User.exists({ _id: hostId });
    if (!hostExists) {
      return null;
    }

    const reward = pickHostRewardTier();
    const message = `Host received ${reward} diamonds reward from board game!`;

    // Record transaction first using the unique idempotencyKey so concurrent
    // duplicate calls cannot double-credit the host.
    try {
      await Transaction.create({
        userId: hostId,
        type: 'host_game_reward',
        amount: reward,
        currency: 'diamond',
        sourceType: roomType,
        targetId: playerId,
        targetModel: 'User',
        roomType,
        roomId,
        status: 'completed',
        description: `${message} (${gameKey}, round ${roundId})`,
        idempotencyKey,
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        return null;
      }
      throw err;
    }

    // Atomically credit the host's diamond balance
    const updatedHost = await User.findByIdAndUpdate(
      hostId,
      { $inc: { diamonds: reward } },
      { new: true, select: 'diamonds nickname' }
    ).lean();

    if (!updatedHost) {
      return null;
    }

    const hostBalance = Math.floor(updatedHost.diamonds ?? 0);

    // Emit real-time room banner/toast + immediate host balance update
    try {
      const io = getIO();
      const socketRoom = roomType === 'party' ? `room:${roomId}` : `stream:${roomId}`;
      const payload = {
        roomType,
        roomId,
        hostId,
        hostBalance,
        playerId,
        gameKey,
        roundId,
        amount: reward,
        message,
        timestamp: Date.now(),
      };
      io.to(socketRoom).emit('host:game:reward', payload);
      io.to(`user:${hostId}`).emit('balance:update', { diamonds: hostBalance });
    } catch {
      // Socket.IO may not be initialized in unit tests
    }

    roomFeedService.emitRoomSystemEvent(roomType, roomId, {
      kind: 'reward',
      userId: hostId,
      nickname: updatedHost.nickname || 'Host',
      amount: reward,
      message,
    });

    return {
      rewarded: true,
      roomType,
      roomId,
      hostId,
      playerId,
      gameKey,
      roundId,
      amount: reward,
      hostBalance,
      message,
    };
  },
};
