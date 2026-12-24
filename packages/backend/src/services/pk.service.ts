import mongoose from 'mongoose';
import { PkBattle, User, LiveStream, Room, Chat } from '../models';
import { AppError } from '../middleware/errorHandler';
import { getIO } from '../socket';
import { generateAgoraToken } from '../config/agora';
import { chatService } from './chat.service';

export const pkService = {
  /** Available PK type configs Ã¢â‚¬â€ aligned with PkTypeCard */
  async getPkTypes() {
    return [
      { type: 'friend', title: 'Friend PK', subtitle: 'Invite a friend to battle', emoji: 'Ã¢Å¡â€Ã¯Â¸Â', isDefault: true },
      { type: 'random', title: 'Random PK', subtitle: 'Quick match with a random host', emoji: 'Ã°Å¸Å½Â²' },
      { type: 'team', title: 'Team PK', subtitle: '3 vs 3 Team Battle', emoji: 'Ã°Å¸â€ºÂ¡Ã¯Â¸Â' },
    ];
  },

  /** PK Rank info Ã¢â‚¬â€ aligned with PkRank */
  async getPkRank(userId?: string) {
    let rank = 1;
    let points = 5000;
    if (userId) {
      const me = await User.findById(userId).select('exp').lean();
      points = me?.exp || 0;
      const higher = await User.countDocuments({ exp: { $gt: points } });
      rank = higher + 1;
    }
    const tier = points >= 50000 ? 'Master' : points >= 20000 ? 'Diamond' : points >= 5000 ? 'Platinum' : 'Gold';
    return { rank, tier, points };
  },

  /**
   * Daily PK Ranking Leaderboard.
   * Aggregates total PK score across all battles conducted today.
   * Host with the highest total score is #1.
   */
  async getDailyPkRank(currentUserId?: string) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    // Find all battles conducted today (or active)
    const battles = await PkBattle.find({
      createdAt: { $gte: startOfDay },
      status: { $in: ['active', 'ended'] },
    }).lean();

    const hostStatsMap = new Map<
      string,
      { userId: string; totalScore: number; wins: number; battlesCount: number }
    >();

    for (const b of battles) {
      const teamAIds = (b.teamA || []).map((id: any) => id.toString());
      const teamBIds = (b.teamB || []).map((id: any) => id.toString());
      const scoreA = Number(b.scoreA) || 0;
      const scoreB = Number(b.scoreB) || 0;

      for (const uId of teamAIds) {
        const stats = hostStatsMap.get(uId) || { userId: uId, totalScore: 0, wins: 0, battlesCount: 0 };
        stats.totalScore += scoreA;
        stats.battlesCount += 1;
        if (b.winnerSide === 'A') stats.wins += 1;
        hostStatsMap.set(uId, stats);
      }

      for (const uId of teamBIds) {
        const stats = hostStatsMap.get(uId) || { userId: uId, totalScore: 0, wins: 0, battlesCount: 0 };
        stats.totalScore += scoreB;
        stats.battlesCount += 1;
        if (b.winnerSide === 'B') stats.wins += 1;
        hostStatsMap.set(uId, stats);
      }
    }

    const sortedStats = Array.from(hostStatsMap.values())
      .filter((s) => s.totalScore > 0)
      .sort((a, b) => b.totalScore - a.totalScore);
    const userIds = sortedStats.map((s) => s.userId);

    const users = await User.find({ _id: { $in: userIds } })
      .select('nickname avatar level uid gender liveLevel')
      .lean();
    const userMap = new Map(users.map((u: any) => [u._id.toString(), u]));

    const leaderboard = sortedStats.slice(0, 50).map((stat, idx) => {
      const u: any = userMap.get(stat.userId) || {};
      return {
        rank: idx + 1,
        userId: stat.userId,
        nickname: u.nickname || 'Host',
        avatar: u.avatar || '',
        uid: u.uid || '1000',
        level: u.level || u.liveLevel || 1,
        gender: u.gender,
        totalScore: stat.totalScore,
        wins: stat.wins,
        battlesCount: stat.battlesCount,
        winRate: stat.battlesCount > 0 ? Math.round((stat.wins / stat.battlesCount) * 100) : 0,
      };
    });

    let myRankInfo = null;
    if (currentUserId) {
      const myIdx = sortedStats.findIndex((s) => s.userId === currentUserId);
      if (myIdx >= 0) {
        const myStat = sortedStats[myIdx];
        const me: any = userMap.get(currentUserId) || (await User.findById(currentUserId).select('nickname avatar level uid').lean());
        myRankInfo = {
          rank: myIdx + 1,
          userId: currentUserId,
          nickname: me?.nickname || 'Me',
          avatar: me?.avatar || '',
          level: me?.level || 1,
          totalScore: myStat.totalScore,
          wins: myStat.wins,
          battlesCount: myStat.battlesCount,
        };
      }
    }

    return { leaderboard, myRankInfo, totalParticipants: sortedStats.length };
  },

  /**
   * Find available live hosts AND active party room hosts for PK Battle.
   * Separates into `friends` (followed hosts currently live/in party) and `random` (other live/party hosts).
   */
  async getLiveOpponents(userId: string, preferredRoomType?: string) {
    const me = await User.findById(userId).select('following').lean();
    const followingIds = (me?.following || []).map((id: any) => id.toString());

    const friends: any[] = [];
    const random: any[] = [];
    const addedHostIds = new Set<string>();
    addedHostIds.add(userId.toString());

    const loadPartyOpponents = async () => {
      const activeRooms = await Room.find({
        status: 'active',
        ownerId: { $ne: userId as any },
      })
        .populate('ownerId', 'nickname avatar level uid gender isVip')
        .sort({ viewerCount: -1 })
        .limit(30)
        .lean();

      for (const pRoom of activeRooms) {
        if (!pRoom.ownerId) continue;
        const host: any = pRoom.ownerId;
        const hId = host._id.toString();
        if (addedHostIds.has(hId)) continue;
        addedHostIds.add(hId);

        const item = {
          userId: hId,
          hostId: hId,
          streamId: pRoom._id.toString(),
          partyRoomId: pRoom._id.toString(),
          roomType: 'party' as const,
          nickname: host.nickname || 'Host',
          avatar: host.avatar || '',
          level: host.level || 1,
          uid: host.uid || '',
          streamTitle: pRoom.name || 'Party Room',
          title: pRoom.name || 'Party Room',
          cover: (pRoom as any).cover || host.avatar || '',
          viewerCount: pRoom.viewerCount || 0,
          isLive: true,
        };

        if (followingIds.includes(hId)) {
          friends.push(item);
        }
        random.push(item);
      }
    };

    const loadLiveOpponents = async () => {
      const activeStreams = await LiveStream.find({
        status: 'live',
        hostId: { $ne: userId as any },
      })
        .populate('hostId', 'nickname avatar level uid gender isVip')
        .sort({ viewerCount: -1 })
        .limit(30)
        .lean();

      for (const stream of activeStreams) {
        if (!stream.hostId) continue;
        const host: any = stream.hostId;
        const hId = host._id.toString();
        if (addedHostIds.has(hId)) continue;
        addedHostIds.add(hId);

        const item = {
          userId: hId,
          hostId: hId,
          streamId: stream._id ? stream._id.toString() : '',
          roomType: 'live' as const,
          nickname: host.nickname || 'Host',
          avatar: host.avatar || '',
          level: host.level || 1,
          uid: host.uid || '',
          streamTitle: stream.title || 'Live Stream',
          title: stream.title || 'Live Stream',
          cover: stream.cover || host.avatar || '',
          viewerCount: stream.viewerCount || 0,
          isLive: true,
        };

        if (followingIds.includes(hId)) {
          friends.push(item);
        }
        random.push(item);
      }
    };

    // Prioritize matching room type (party hosts match party hosts first, live hosts match live first)
    if (preferredRoomType === 'party') {
      await loadPartyOpponents();
      await loadLiveOpponents();
    } else {
      await loadLiveOpponents();
      await loadPartyOpponents();
    }

    return { friends, random, totalAvailable: random.length };
  },

  /** Look up a host by their UID to invite for Custom PK */
  async searchHostByUid(uid: string) {
    const cleanUid = String(uid || '').trim();
    if (!cleanUid) throw new AppError('UID is required', 400);

    const user = await User.findOne({ uid: cleanUid })
      .select('nickname avatar level uid gender')
      .lean();
    if (!user) throw new AppError('Host not found with this UID', 404);

    const activeStream = await LiveStream.findOne({
      hostId: user._id,
      status: 'live',
    }).select('_id title cover viewerCount').lean();

    return {
      userId: user._id.toString(),
      hostId: user._id.toString(),
      host: user,
      nickname: user.nickname || 'Host',
      avatar: user.avatar || '',
      level: user.level || 1,
      uid: user.uid || cleanUid,
      isLive: true,
      streamId: activeStream?._id ? activeStream._id.toString() : '',
      streamTitle: activeStream?.title || '1v1 Battle',
      title: activeStream?.title || '1v1 Battle',
      cover: activeStream?.cover || user.avatar || '',
      viewerCount: activeStream?.viewerCount || 0,
    };
  },

  /** Send a live PK invitation from one stream host to another */
  async inviteLivePk({
    inviterId,
    inviterStreamId,
    targetHostId,
    targetStreamId,
    durationMinutes = 3,
    pkMode = 'single',
    maxParticipants,
    roomType = 'live',
    partyRoomId,
    battleId: existingBattleId,
  }: {
    inviterId: string;
    inviterStreamId: string;
    targetHostId: string;
    targetStreamId?: string;
    durationMinutes?: number;
    pkMode?: 'single' | 'team_3' | 'team_4';
    maxParticipants?: number;
    roomType?: 'live' | 'party';
    partyRoomId?: string;
    battleId?: string;
  }) {
    const resolvedMode: 'single' | 'team_3' | 'team_4' =
      pkMode === 'team_3' || pkMode === 'team_4' ? pkMode : 'single';
    const resolvedMax =
      maxParticipants === 3 || resolvedMode === 'team_3'
        ? 3
        : maxParticipants === 4 || resolvedMode === 'team_4'
        ? 4
        : 2;

    // 1. Ensure Inviter Stream / Room ID
    let streamAId = inviterStreamId;
    let channelA = '';
    if (roomType === 'party' && (partyRoomId || inviterStreamId)) {
      const pId = partyRoomId || inviterStreamId;
      const partyDoc: any = mongoose.Types.ObjectId.isValid(pId)
        ? await Room.findById(pId).select('_id agoraChannel name coverImage').lean()
        : null;
      channelA = partyDoc?.agoraChannel || `party_${pId}`;
      streamAId = pId;
    } else if (!streamAId || !mongoose.Types.ObjectId.isValid(streamAId)) {
      let activeA: any = await LiveStream.findOne({ hostId: inviterId, status: 'live' }).select('_id agoraChannel').lean();
      if (!activeA) {
        activeA = await LiveStream.create({
          hostId: inviterId,
          title: 'PK Live Stream',
          status: 'live',
          agoraChannel: `stream_${inviterId}_${Date.now()}`,
          heartbeatAt: new Date(),
        });
      }
      streamAId = activeA._id.toString();
      channelA = activeA.agoraChannel || `stream_${streamAId}`;
    } else {
      const docA: any = await LiveStream.findById(streamAId).select('agoraChannel').lean();
      channelA = docA?.agoraChannel || `stream_${streamAId}`;
    }

    // 2. Ensure Target Stream / Party Room ID is resolved cleanly
    let streamBId = targetStreamId;
    let targetRoomType: 'live' | 'party' = 'live';
    let targetPartyDoc: any = null;

    if (roomType === 'party' || (streamBId && mongoose.Types.ObjectId.isValid(streamBId))) {
      if (streamBId && mongoose.Types.ObjectId.isValid(streamBId)) {
        targetPartyDoc = await Room.findById(streamBId).select('_id name cover mode viewerCount').lean();
      }
      if (!targetPartyDoc && targetHostId && mongoose.Types.ObjectId.isValid(targetHostId)) {
        targetPartyDoc = await Room.findOne({ ownerId: targetHostId, status: 'active' })
          .select('_id name cover mode viewerCount')
          .lean();
      }
      if (targetPartyDoc) {
        targetRoomType = 'party';
        streamBId = targetPartyDoc._id.toString();
      }
    }

    if (targetRoomType !== 'party' && (!streamBId || !mongoose.Types.ObjectId.isValid(streamBId))) {
      let activeB: any = await LiveStream.findOne({ hostId: targetHostId, status: 'live' }).select('_id').lean();
      if (!activeB) {
        const latest = await LiveStream.findOne({ hostId: targetHostId }).sort({ createdAt: -1 });
        if (latest) {
          latest.status = 'live';
          latest.heartbeatAt = new Date();
          await latest.save();
          activeB = latest;
        } else {
          activeB = await LiveStream.create({
            hostId: targetHostId,
            title: 'PK Live Battle',
            status: 'live',
            agoraChannel: `stream_${targetHostId}_${Date.now()}`,
            heartbeatAt: new Date(),
          });
        }
      }
      streamBId = activeB?._id ? activeB._id.toString() : '';
    }

    const durationSeconds = Math.max(60, Math.min(600, durationMinutes * 60));
    const endsAt = new Date(Date.now() + durationSeconds * 1000);

    const inviter = await User.findById(inviterId).select('nickname avatar level uid').lean();
    const targetDoc = await User.findById(targetHostId).select('nickname avatar level uid').lean();
    const docB: any =
      targetRoomType !== 'party' && streamBId && mongoose.Types.ObjectId.isValid(streamBId)
        ? await LiveStream.findById(streamBId).select('agoraChannel type').lean()
        : null;

    const channelB =
      targetRoomType === 'party'
        ? `room_${streamBId}`
        : docB?.agoraChannel || (streamBId ? `stream_${streamBId}` : '');

    const sIdA = roomType !== 'party' && streamAId && mongoose.Types.ObjectId.isValid(streamAId)
      ? new mongoose.Types.ObjectId(streamAId)
      : undefined;
    const sIdB = targetRoomType !== 'party' && streamBId && mongoose.Types.ObjectId.isValid(streamBId)
      ? new mongoose.Types.ObjectId(streamBId)
      : undefined;

    let battle: any = null;
    if (existingBattleId && mongoose.Types.ObjectId.isValid(existingBattleId)) {
      battle = await PkBattle.findById(existingBattleId);
    }

    if (!battle || battle.status === 'ended') {
      battle = await PkBattle.create({
        type: resolvedMax > 2 ? 'team' : 'friend',
        pkMode: resolvedMode,
        maxParticipants: resolvedMax,
        roomType,
        partyRoomId: roomType === 'party' && mongoose.Types.ObjectId.isValid(streamAId)
          ? new mongoose.Types.ObjectId(streamAId)
          : undefined,
        streamIdA: sIdA,
        streamIdB: sIdB,
        teamA: [inviterId as any],
        teamB: [targetHostId as any],
        participants: [
          {
            userId: inviterId as any,
            streamId: streamAId,
            roomId: streamAId,
            roomType,
            side: 'A',
            slotIndex: 0,
            nickname: inviter?.nickname || 'Host',
            avatar: inviter?.avatar || '',
            level: inviter?.level || 1,
            agoraChannel: channelA,
            score: 0,
            type: 'video',
          },
          {
            userId: targetHostId as any,
            streamId: streamBId,
            roomId: streamBId,
            roomType: targetRoomType,
            side: 'B',
            slotIndex: 1,
            nickname: targetDoc?.nickname || 'Opponent',
            avatar: targetDoc?.avatar || '',
            level: targetDoc?.level || 1,
            agoraChannel: channelB,
            score: 0,
            type: targetRoomType === 'party' ? ((targetPartyDoc?.mode as 'video' | 'voice') || 'voice') : ((docB?.type as 'video' | 'voice') || 'video'),
          },
        ],
        scoreA: 0,
        scoreB: 0,
        durationSeconds,
        status: 'pending',
        endsAt,
      });
    }

    const invitePayload = {
      battleId: battle._id,
      inviterId,
      inviterNickname: inviter?.nickname || 'Host',
      inviterAvatar: inviter?.avatar || '',
      inviterLevel: inviter?.level || 1,
      inviterStreamId: streamAId,
      pkMode: resolvedMode,
      maxParticipants: resolvedMax,
      roomType,
      durationSeconds,
      durationMinutes,
    };

    // Emit to target host's personal socket room, stream room, and party room
    const io = getIO();
    io.to(targetHostId.toString()).emit('pk:live:invite', invitePayload);
    io.to(`user:${targetHostId}`).emit('pk:live:invite', invitePayload);
    if (streamBId) {
      io.to(`stream:${streamBId}`).emit('pk:live:invite', invitePayload);
      io.to(`room:${streamBId}`).emit('pk:live:invite', invitePayload);
    }

    // Auto-accept for test/automated seed hosts so random 1v1 matchmaking works seamlessly
    const targetUser = await User.findById(targetHostId).select('nickname role').lean();
    const isAutomated = targetUser && (
      targetUser.nickname?.startsWith('Host_') ||
      targetUser.nickname?.startsWith('Test') ||
      targetUser.nickname?.startsWith('CoolUser')
    );

    if (isAutomated) {
      setTimeout(async () => {
        try {
          await pkService.respondLivePk({
            battleId: battle._id.toString(),
            responderId: targetHostId,
            accept: true,
          });
        } catch (e) {
          console.warn('[auto-accept PK error]:', e);
        }
      }, 2000);
    }

    return battle;
  },

  /** Respond to an incoming live PK invitation (Accept / Decline) */
  async respondLivePk({
    battleId,
    responderId,
    accept,
  }: {
    battleId: string;
    responderId: string;
    accept: boolean;
  }) {
    const battle = await PkBattle.findById(battleId);
    if (!battle) throw new AppError('PK invitation not found', 404);
    if (battle.status !== 'pending') throw new AppError('PK invitation is no longer pending', 400);

    const io = getIO();
    const streamA = battle.streamIdA?.toString();
    const streamB = battle.streamIdB?.toString();

    if (!accept) {
      battle.status = 'ended';
      battle.winnerSide = null;
      await battle.save();

      const declinePayload = {
        battleId,
        message: 'Host declined the PK invitation',
        targetHostId: responderId,
      };
      if (streamA) io.to(`stream:${streamA}`).emit('pk:live:declined', declinePayload);
      const hostAId = battle.teamA[0]?.toString();
      if (hostAId) {
        io.to(hostAId).emit('pk:live:declined', declinePayload);
        io.to(`user:${hostAId}`).emit('pk:live:declined', declinePayload);
      }
      return { success: true, accepted: false };
    }

    // Accept battle -> make active!
    const durationSeconds = battle.durationSeconds || 180;
    battle.status = 'active';
    battle.startedAt = new Date();
    battle.endsAt = new Date(Date.now() + durationSeconds * 1000);
    await battle.save();

    const hostA = await User.findById(battle.teamA[0]).select('nickname avatar level uid').lean();
    const hostB = await User.findById(battle.teamB[0]).select('nickname avatar level uid').lean();

    let streamADoc = streamA && mongoose.Types.ObjectId.isValid(streamA)
      ? await LiveStream.findById(streamA).select('viewerCount agoraChannel agoraToken hostId type').lean()
      : null;
    let streamBDoc = streamB && mongoose.Types.ObjectId.isValid(streamB)
      ? await LiveStream.findById(streamB).select('viewerCount agoraChannel agoraToken hostId type').lean()
      : null;

    if (!streamADoc?.agoraChannel && battle.teamA[0]) {
      const activeA: any = await LiveStream.findOne({ hostId: battle.teamA[0], status: 'live' })
        .select('viewerCount agoraChannel agoraToken hostId type')
        .lean();
      if (activeA?.agoraChannel) streamADoc = activeA;
    }
    if (!streamBDoc?.agoraChannel && battle.teamB[0]) {
      const activeB: any = await LiveStream.findOne({ hostId: battle.teamB[0], status: 'live' })
        .select('viewerCount agoraChannel agoraToken hostId type')
        .lean();
      if (activeB?.agoraChannel) streamBDoc = activeB;
    }

    const channelA = streamADoc?.agoraChannel || (streamA ? `stream_${streamA}` : `stream_${battle.teamA[0] || 'hostA'}_${Date.now()}`);
    const tokenA = channelA ? generateAgoraToken(channelA, 0, 'subscriber') : '';
    const channelB = streamBDoc?.agoraChannel || (streamB ? `stream_${streamB}` : `stream_${battle.teamB[0] || 'hostB'}_${Date.now()}`);
    const tokenB = channelB ? generateAgoraToken(channelB, 0, 'subscriber') : '';

    const participantsWithTokens = (battle.participants && battle.participants.length > 0
      ? battle.participants.map((p: any) => {
          const ch = p.agoraChannel || (p.streamId ? `stream_${p.streamId}` : channelA);
          return {
            userId: p.userId?.toString(),
            streamId: p.streamId || '',
            roomId: p.roomId || p.streamId || '',
            roomType: p.roomType || 'live',
            side: p.side || 'A',
            slotIndex: p.slotIndex ?? 0,
            nickname: p.nickname || 'Host',
            avatar: p.avatar || '',
            level: p.level || 1,
            agoraChannel: ch,
            agoraToken: ch ? generateAgoraToken(ch, 0, 'subscriber') : '',
            score: p.score || 0,
            type: p.type || 'video',
          };
        })
      : [
          {
            userId: hostA?._id?.toString() || '',
            streamId: streamA || '',
            roomId: streamA || '',
            roomType: battle.roomType || 'live',
            side: 'A',
            slotIndex: 0,
            nickname: hostA?.nickname || 'Host A',
            avatar: hostA?.avatar || '',
            level: hostA?.level || 1,
            agoraChannel: channelA,
            agoraToken: tokenA,
            score: battle.scoreA || 0,
            type: streamADoc?.type || 'video',
          },
          {
            userId: hostB?._id?.toString() || '',
            streamId: streamB || '',
            roomId: streamB || '',
            roomType: 'live',
            side: 'B',
            slotIndex: 1,
            nickname: hostB?.nickname || 'Host B',
            avatar: hostB?.avatar || '',
            level: hostB?.level || 1,
            agoraChannel: channelB,
            agoraToken: tokenB,
            score: battle.scoreB || 0,
            type: streamBDoc?.type || 'video',
          },
        ]);

    const sideAPart: any = (battle.participants || []).find((p: any) => p.side === 'A');
    const sideBPart: any = (battle.participants || []).find((p: any) => p.side === 'B');
    const roomAId = battle.partyRoomId?.toString() || (sideAPart?.roomType === 'party' ? sideAPart?.roomId : undefined);
    const roomBId = sideBPart?.roomType === 'party' ? sideBPart?.roomId : undefined;

    const mapSeats = (roomDoc: any) =>
      (roomDoc?.seats || [])
        .filter((s: any) => s.userId)
        .map((s: any) => {
          const u = typeof s.userId === 'object' ? s.userId : null;
          return {
            userId: u?._id?.toString() || String(s.userId),
            seatIndex: s.index,
            nickname: u?.nickname || 'Member',
            avatar: u?.avatar || '',
            muted: Boolean(s.isMuted),
            giftCount: Number(s.giftValue || 0),
          };
        });

    const roomADoc: any = roomAId && mongoose.Types.ObjectId.isValid(roomAId)
      ? await Room.findById(roomAId).populate('seats.userId', 'nickname avatar').select('seats viewerCount').lean()
      : null;
    const roomBDoc: any = roomBId && mongoose.Types.ObjectId.isValid(roomBId)
      ? await Room.findById(roomBId).populate('seats.userId', 'nickname avatar').select('seats viewerCount').lean()
      : null;

    const teamASeats = mapSeats(roomADoc);
    const teamBSeats = mapSeats(roomBDoc);

    const startPayload = {
      battleId: battle._id,
      pkMode: battle.pkMode || 'single',
      maxParticipants: battle.maxParticipants || 2,
      roomType: battle.roomType || 'live',
      partyRoomId: battle.partyRoomId?.toString(),
      streamIdA: streamA || roomAId,
      streamIdB: streamB || roomBId,
      agoraChannelA: channelA,
      agoraTokenA: tokenA,
      agoraChannelB: channelB,
      agoraTokenB: tokenB,
      durationSeconds,
      endsAt: battle.endsAt,
      scoreA: battle.scoreA,
      scoreB: battle.scoreB,
      participants: participantsWithTokens,
      teamASeats,
      teamBSeats,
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
    };

    if (streamA) io.to(`stream:${streamA}`).emit('pk:live:start', startPayload);
    if (streamB) io.to(`stream:${streamB}`).emit('pk:live:start', startPayload);
    if (battle.partyRoomId) io.to(`room:${battle.partyRoomId}`).emit('pk:live:start', startPayload);
    for (const p of participantsWithTokens) {
      if (p.roomId) io.to(`room:${p.roomId}`).emit('pk:live:start', startPayload);
      if (p.streamId) {
        io.to(`stream:${p.streamId}`).emit('pk:live:start', startPayload);
        io.to(`room:${p.streamId}`).emit('pk:live:start', startPayload);
      }
      if (p.userId) {
        io.to(p.userId).emit('pk:live:start', startPayload);
        io.to(`user:${p.userId}`).emit('pk:live:start', startPayload);
      }
    }

    // Also broadcast directly to each host's personal socket room so neither host is ever stuck waiting
    const userA = battle.teamA[0]?.toString();
    const userB = battle.teamB[0]?.toString();
    if (userA) {
      io.to(userA).emit('pk:live:start', startPayload);
      io.to(`user:${userA}`).emit('pk:live:start', startPayload);
    }
    if (userB) {
      io.to(userB).emit('pk:live:start', startPayload);
      io.to(`user:${userB}`).emit('pk:live:start', startPayload);
    }

    // Guaranteed backend auto-end when time expires
    setTimeout(async () => {
      try {
        await pkService.endLivePk(battle._id.toString());
      } catch (err) {
        console.warn('[pk auto-end error]:', err);
      }
    }, (durationSeconds + 1) * 1000);

    return { success: true, accepted: true, battle: startPayload };
  },

  async updatePkWish(battleId: string, userId: string, wish: { name: string; icon?: string; targetCount: number } | null) {
    const battle = await PkBattle.findById(battleId);
    if (!battle) throw new AppError('PK battle not found', 404);
    const isHost = [battle.teamA[0], battle.teamB[0]].some((id) => id?.toString() === userId);
    if (!isHost) throw new AppError('Only PK hosts can update the wish', 403);
    battle.wish = wish ? { ...wish, targetCount: Math.max(1, Math.floor(wish.targetCount)), receivedCount: 0, status: 'active' } : undefined;
    await battle.save();
    const payload = { battleId, wish: battle.wish || null, eventId: `${battleId}:wish:${Date.now()}` };
    const io = getIO();
    io.to(`stream:${battle.streamIdA}`).emit('pk:wish:update', payload);
    io.to(`stream:${battle.streamIdB}`).emit('pk:wish:update', payload);
    return payload;
  },

  async updatePkGuests(battleId: string, userId: string, coGuests: any[]) {
    const battle = await PkBattle.findById(battleId);
    if (!battle) throw new AppError('PK battle not found', 404);
    const isHost = [battle.teamA[0], battle.teamB[0]].some((id) => id?.toString() === userId);
    if (!isHost) throw new AppError('Only PK hosts can update guests', 403);
    battle.coGuests = coGuests.slice(0, 3).map((guest) => ({ userId: guest.userId, nickname: String(guest.nickname || 'Guest'), avatar: guest.avatar || '', muted: Boolean(guest.muted) })) as any;
    await battle.save();
    const payload = { battleId, coGuests: battle.coGuests, eventId: `${battleId}:guest:${Date.now()}` };
    const io = getIO();
    io.to(`stream:${battle.streamIdA}`).emit('pk:guest:update', payload);
    io.to(`stream:${battle.streamIdB}`).emit('pk:guest:update', payload);
    return payload;
  },

  async claimPkReward(battleId: string, userId: string) {
    const battle = await PkBattle.findById(battleId);
    if (!battle) throw new AppError('PK battle not found', 404);
    if (!battle.rewardEndsAt || battle.rewardEndsAt.getTime() < Date.now()) throw new AppError('PK reward expired', 400);
    if ((battle.rewardClaimedBy || []).some((id) => id.toString() === userId)) throw new AppError('Reward already claimed', 409);
    battle.rewardClaimedBy = [...(battle.rewardClaimedBy || []), userId as any];
    await battle.save();
    const payload = { battleId, claimedBy: userId, eventId: `${battleId}:reward:${userId}` };
    const io = getIO();
    io.to(`stream:${battle.streamIdA}`).emit('pk:reward:claimed', payload);
    io.to(`stream:${battle.streamIdB}`).emit('pk:reward:claimed', payload);
    return payload;
  },
  /** Type A: Send a PK Battle Player Challenge Invite via Messenger (joins as active PK player) */
  async sendPlayerPkInvite({
    inviterId,
    targetUserId,
    roomId,
    roomType = 'live',
    pkMode = 'single',
    maxParticipants,
    durationMinutes = 3,
    battleId: existingBattleId,
  }: {
    inviterId: string;
    targetUserId: string;
    roomId: string;
    roomType?: 'live' | 'party';
    pkMode?: 'single' | 'team_3' | 'team_4';
    maxParticipants?: number;
    durationMinutes?: number;
    battleId?: string;
  }) {
    if (!targetUserId || targetUserId === inviterId) {
      throw new AppError('Valid target friend is required', 400);
    }

    const resolvedMode: 'single' | 'team_3' | 'team_4' =
      pkMode === 'team_3' || pkMode === 'team_4' ? pkMode : 'single';
    const resolvedMax =
      maxParticipants === 3 || resolvedMode === 'team_3'
        ? 3
        : maxParticipants === 4 || resolvedMode === 'team_4'
        ? 4
        : 2;

    const inviter = await User.findById(inviterId).select('nickname avatar level uid').lean();
    if (!inviter) throw new AppError('Inviter not found', 404);

    let roomTitle = 'PK Battle';
    let coverImage = inviter.avatar || '';
    let agoraChannel = '';

    if (roomType === 'party' && mongoose.Types.ObjectId.isValid(roomId)) {
      const partyDoc: any = await Room.findById(roomId).select('name title coverImage agoraChannel').lean();
      if (partyDoc) {
        roomTitle = partyDoc.title || partyDoc.name || 'Party PK';
        coverImage = partyDoc.coverImage || coverImage;
        agoraChannel = partyDoc.agoraChannel || `party_${roomId}`;
      }
    } else if (mongoose.Types.ObjectId.isValid(roomId)) {
      const streamDoc: any = await LiveStream.findById(roomId).select('title cover agoraChannel').lean();
      if (streamDoc) {
        roomTitle = streamDoc.title || 'Live PK';
        coverImage = streamDoc.cover || coverImage;
        agoraChannel = streamDoc.agoraChannel || `stream_${roomId}`;
      }
    }

    let battle: any = null;
    if (existingBattleId && mongoose.Types.ObjectId.isValid(existingBattleId)) {
      battle = await PkBattle.findById(existingBattleId);
    }
    if (!battle) {
      battle = await PkBattle.findOne({
        status: { $in: ['pending', 'active'] },
        $or: [
          { streamIdA: mongoose.Types.ObjectId.isValid(roomId) ? roomId : undefined },
          { partyRoomId: mongoose.Types.ObjectId.isValid(roomId) ? roomId : undefined },
        ].filter((q) => Object.values(q)[0] !== undefined),
      });
    }

    if (battle && battle.status === 'ended') {
      battle = null;
    }

    if (!battle) {
      const durationSeconds = Math.max(60, Math.min(600, durationMinutes * 60));
      battle = await PkBattle.create({
        type: resolvedMax > 2 ? 'team' : 'friend',
        pkMode: resolvedMode,
        maxParticipants: resolvedMax,
        roomType,
        partyRoomId: roomType === 'party' && mongoose.Types.ObjectId.isValid(roomId) ? new mongoose.Types.ObjectId(roomId) : undefined,
        streamIdA: roomType === 'live' && mongoose.Types.ObjectId.isValid(roomId) ? new mongoose.Types.ObjectId(roomId) : undefined,
        teamA: [inviterId as any],
        teamB: [],
        participants: [
          {
            userId: inviterId as any,
            streamId: roomId,
            roomId,
            roomType,
            side: 'A',
            slotIndex: 0,
            nickname: inviter.nickname || 'Host',
            avatar: inviter.avatar || '',
            level: inviter.level || 1,
            agoraChannel,
            score: 0,
            type: 'video',
          },
        ],
        scoreA: 0,
        scoreB: 0,
        durationSeconds,
        status: 'pending',
        endsAt: new Date(Date.now() + durationSeconds * 1000),
      });
    } else if ((battle.participants?.length || 1) >= (battle.maxParticipants || 2)) {
      throw new AppError('This PK battle is already full or has ended', 400);
    }

    // Upsert 1:1 Messenger chat & send structured pk_battle_invite card
    const chat = await chatService.getOrCreateChat(inviterId, targetUserId);
    const modeLabel =
      resolvedMode === 'team_4' ? '4-Player Team PK' : resolvedMode === 'team_3' ? '3-Player Team PK' : '1v1 Single PK';

    const sentMsg = await chatService.sendMessage(
      chat._id.toString(),
      inviterId,
      `${inviter.nickname} challenged you to a ${modeLabel}!`,
      {
        kind: 'pk_battle_invite',
        pkInvite: {
          inviteType: 'player',
          pkId: battle._id.toString(),
          roomId,
          roomType,
          pkMode: resolvedMode,
          maxParticipants: resolvedMax,
          hostName: inviter.nickname || 'Host',
          title: roomTitle,
          thumbnail: coverImage,
        },
      }
    );

    // Also emit real-time pk:live:invite if recipient is online
    try {
      const io = getIO();
      const invitePayload = {
        battleId: battle._id,
        inviterId,
        inviterNickname: inviter.nickname || 'Host',
        inviterAvatar: inviter.avatar || '',
        inviterLevel: inviter.level || 1,
        inviterStreamId: roomId,
        pkMode: resolvedMode,
        maxParticipants: resolvedMax,
        roomType,
        durationSeconds: battle.durationSeconds || 180,
        durationMinutes,
      };
      io.to(targetUserId.toString()).emit('pk:live:invite', invitePayload);
      io.to(`user:${targetUserId}`).emit('pk:live:invite', invitePayload);
    } catch {}

    return {
      battleId: battle._id.toString(),
      chatId: chat._id.toString(),
      message: sentMsg,
    };
  },

  /** Accept & Join an active/pending PK Battle directly as an active PK player (2, 3, or 4-player grid) */
  async joinPlayerPk({
    battleId,
    userId,
    streamId: providedStreamId,
  }: {
    battleId: string;
    userId: string;
    streamId?: string;
  }) {
    const battle = await PkBattle.findById(battleId);
    if (!battle || battle.status === 'ended') {
      throw new AppError('This PK battle is already full or has ended', 400);
    }

    const maxP = battle.maxParticipants || (battle.pkMode === 'team_4' ? 4 : battle.pkMode === 'team_3' ? 3 : 2);
    const existingList = Array.isArray(battle.participants) ? [...battle.participants] : [];
    const alreadyIn = existingList.find((p: any) => p.userId?.toString() === String(userId));

    if (!alreadyIn && existingList.length >= maxP) {
      throw new AppError('This PK battle is already full or has ended', 400);
    }

    const userDoc = await User.findById(userId).select('nickname avatar level uid').lean();
    if (!userDoc) throw new AppError('User not found', 404);

    // Ensure the joining player has an active live stream
    let playerStream: any = null;
    if (providedStreamId && mongoose.Types.ObjectId.isValid(providedStreamId)) {
      playerStream = await LiveStream.findById(providedStreamId).lean();
    }
    if (!playerStream) {
      playerStream = await LiveStream.findOne({ hostId: userId, status: 'live' }).lean();
    }
    if (!playerStream) {
      const channelName = `stream_${userId}_${Date.now()}`;
      const created = await LiveStream.create({
        hostId: userId,
        title: `${userDoc.nickname || 'Host'}'s PK Live`,
        cover: userDoc.avatar || '',
        type: 'video',
        status: 'live',
        agoraChannel: channelName,
        agoraToken: generateAgoraToken(channelName, 0, 'publisher'),
        heartbeatAt: new Date(),
      });
      playerStream = created.toObject();
    }

    const playerStreamId = playerStream._id.toString();
    const playerChannel = playerStream.agoraChannel || `stream_${playerStreamId}`;

    if (!alreadyIn) {
      const slotIndex = existingList.length;
      // Team balance: slot 0 -> A, slot 1 -> B, slot 2 -> A (for 3/4p) or B, slot 3 -> B
      const side: 'A' | 'B' = maxP === 3 ? (slotIndex === 0 ? 'A' : 'B') : slotIndex % 2 === 0 ? 'A' : 'B';

      existingList.push({
        userId: userId as any,
        streamId: playerStreamId,
        roomId: playerStreamId,
        roomType: 'live',
        side,
        slotIndex,
        nickname: userDoc.nickname || 'Host',
        avatar: userDoc.avatar || '',
        level: userDoc.level || 1,
        agoraChannel: playerChannel,
        score: 0,
        type: (playerStream.type as 'video' | 'voice') || 'video',
      });

      battle.participants = existingList as any;
      if (side === 'A') {
        if (!battle.teamA.some((id: any) => id.toString() === String(userId))) {
          battle.teamA.push(userId as any);
        }
      } else {
        if (!battle.teamB.some((id: any) => id.toString() === String(userId))) {
          battle.teamB.push(userId as any);
        }
        if (!battle.streamIdB) {
          battle.streamIdB = new mongoose.Types.ObjectId(playerStreamId) as any;
        }
      }
    }

    const durationSeconds = battle.durationSeconds || 180;
    if (battle.status === 'pending') {
      battle.status = 'active';
      battle.startedAt = new Date();
      battle.endsAt = new Date(Date.now() + durationSeconds * 1000);
    }
    await battle.save();

    const participantsWithTokens = (battle.participants || []).map((p: any) => {
      const ch = p.agoraChannel || (p.streamId ? `stream_${p.streamId}` : '');
      return {
        userId: p.userId?.toString(),
        streamId: p.streamId || '',
        roomId: p.roomId || p.streamId || '',
        roomType: p.roomType || 'live',
        side: p.side || 'A',
        slotIndex: p.slotIndex ?? 0,
        nickname: p.nickname || 'Host',
        avatar: p.avatar || '',
        level: p.level || 1,
        agoraChannel: ch,
        agoraToken: ch ? generateAgoraToken(ch, 0, 'subscriber') : '',
        score: p.score || 0,
        type: p.type || 'video',
      };
    });

    const p0 = participantsWithTokens[0];
    const p1 = participantsWithTokens[1] || p0;

    const startPayload = {
      battleId: battle._id,
      pkMode: battle.pkMode || 'single',
      maxParticipants: maxP,
      roomType: battle.roomType || 'live',
      partyRoomId: battle.partyRoomId?.toString(),
      streamIdA: battle.streamIdA?.toString() || p0?.streamId || '',
      streamIdB: battle.streamIdB?.toString() || p1?.streamId || '',
      agoraChannelA: p0?.agoraChannel || '',
      agoraTokenA: p0?.agoraToken || '',
      agoraChannelB: p1?.agoraChannel || '',
      agoraTokenB: p1?.agoraToken || '',
      durationSeconds,
      endsAt: battle.endsAt,
      scoreA: battle.scoreA,
      scoreB: battle.scoreB,
      participants: participantsWithTokens,
      hostA: {
        _id: p0?.userId,
        userId: p0?.userId,
        nickname: p0?.nickname || 'Host A',
        avatar: p0?.avatar || '',
        level: p0?.level || 1,
        type: p0?.type || 'video',
        agoraChannel: p0?.agoraChannel || '',
        agoraToken: p0?.agoraToken || '',
      },
      hostB: {
        _id: p1?.userId,
        userId: p1?.userId,
        nickname: p1?.nickname || 'Host B',
        avatar: p1?.avatar || '',
        level: p1?.level || 1,
        type: p1?.type || 'video',
        agoraChannel: p1?.agoraChannel || '',
        agoraToken: p1?.agoraToken || '',
      },
    };

    const io = getIO();
    for (const p of participantsWithTokens) {
      if (p.streamId) {
        io.to(`stream:${p.streamId}`).emit('pk:live:start', startPayload);
        io.to(`room:${p.streamId}`).emit('pk:live:start', startPayload);
      }
      if (p.userId) {
        io.to(p.userId).emit('pk:live:start', startPayload);
        io.to(`user:${p.userId}`).emit('pk:live:start', startPayload);
      }
    }
    if (battle.partyRoomId) {
      io.to(`room:${battle.partyRoomId}`).emit('pk:live:start', startPayload);
    }

    return {
      battleId: battle._id.toString(),
      streamId: playerStreamId,
      roomId: battle.roomType === 'party' && battle.partyRoomId ? battle.partyRoomId.toString() : playerStreamId,
      roomType: 'live' as const,
      pkBattle: startPayload,
    };
  },

  /** Return the authoritative live battle snapshot for reconnects and late joins. */
  async getLivePkSnapshot(battleId: string) {
    const battle = await PkBattle.findById(battleId).lean();
    if (!battle) throw new AppError('PK battle not found', 404);
    return {
      battleId: battle._id.toString(),
      streamIdA: battle.streamIdA?.toString() || '',
      streamIdB: battle.streamIdB?.toString() || '',
      status: battle.status,
      durationSeconds: battle.durationSeconds || 180,
      startedAt: battle.startedAt,
      endsAt: battle.endsAt,
      scoreA: Math.max(0, battle.scoreA || 0),
      scoreB: Math.max(0, battle.scoreB || 0),
      winnerSide: battle.winnerSide || null,
      forfeitedBy: battle.forfeitedBy?.toString() || null,
      bonusPoints: battle.bonusPoints || 0,
      wish: battle.wish || null,
      topGifters: battle.topGifters || [],
      coGuests: battle.coGuests || [],
      rewardEndsAt: battle.rewardEndsAt || null,
      rewardClaimedBy: battle.rewardClaimedBy || [],
    };
  },
  /** Add score when a gift is sent during active live PK */
  async addLivePkScore({
    battleId,
    targetSide,
    amount,
    senderName,
    senderAvatar,
    giftName,
    giftIcon,
  }: {
    battleId: string;
    targetSide: 'A' | 'B';
    amount: number;
    senderName?: string;
    senderAvatar?: string;
    giftName?: string;
    giftIcon?: string;
  }) {
    const battle = await PkBattle.findById(battleId);
    if (!battle || battle.status !== 'active') return null;

    if (targetSide === 'A') {
      battle.scoreA += amount;
    } else {
      battle.scoreB += amount;
    }
    await battle.save();

    const leadDiff = Math.abs(battle.scoreA - battle.scoreB);
    const leadSide = battle.scoreA > battle.scoreB ? 'A' : battle.scoreB > battle.scoreA ? 'B' : 'draw';

    const scorePayload = {
      battleId,
      scoreA: battle.scoreA,
      scoreB: battle.scoreB,
      leadSide,
      leadDiff,
      recentGift: {
        senderName: senderName || 'Audience',
        senderAvatar: senderAvatar || '',
        giftName: giftName || 'Gift',
        giftIcon: giftIcon || 'Ã°Å¸Å½Â',
        points: amount,
        targetSide,
      },
    };

    const io = getIO();
    const streamA = battle.streamIdA?.toString();
    const streamB = battle.streamIdB?.toString();
    const emittedRooms = new Set<string>();
    const emitScoreTo = (roomKey: string) => {
      if (emittedRooms.has(roomKey)) return;
      emittedRooms.add(roomKey);
      io.to(roomKey).emit('pk:live:score', scorePayload);
    };
    if (streamA) emitScoreTo(`stream:${streamA}`);
    if (streamB) emitScoreTo(`stream:${streamB}`);
    if (battle.partyRoomId) emitScoreTo(`room:${battle.partyRoomId}`);
    for (const p of battle.participants || []) {
      const pRoom = (p as any).roomId;
      const pStream = (p as any).streamId;
      if (pRoom) emitScoreTo(`room:${pRoom}`);
      if (pStream) {
        emitScoreTo(`stream:${pStream}`);
        emitScoreTo(`room:${pStream}`);
      }
    }

    return scorePayload;
  },

  /** End a live PK battle and emit settlement to both rooms */
  async endLivePk(battleId: string, forfeitedByUserId?: string) {
    const battle = await PkBattle.findById(battleId);
    if (!battle || battle.status === 'ended') return null;

    const userA = battle.teamA[0]?.toString();
    const userB = battle.teamB[0]?.toString();

    let winnerSide: 'A' | 'B' | 'draw' = 'draw';
    let bonusPoints = 0;
    let forfeitedBy: string | undefined = undefined;

    if (forfeitedByUserId) {
      const forfeitedStr = forfeitedByUserId.toString();
      if (forfeitedStr === userA) {
        // Host A left early -> Host B wins + 300 points!
        winnerSide = 'B';
        bonusPoints = 300;
        battle.scoreB = (battle.scoreB || 0) + 300;
        forfeitedBy = userA;
      } else if (forfeitedStr === userB) {
        // Host B left early -> Host A wins + 300 points!
        winnerSide = 'A';
        bonusPoints = 300;
        battle.scoreA = (battle.scoreA || 0) + 300;
        forfeitedBy = userB;
      }
    }

    if (!forfeitedBy) {
      winnerSide =
        battle.scoreA > battle.scoreB ? 'A'
        : battle.scoreB > battle.scoreA ? 'B'
        : 'draw';
    }

    battle.status = 'ended';
    battle.winnerSide = winnerSide;
    battle.settledAt = new Date();
    if (forfeitedBy) {
      battle.forfeitedBy = forfeitedBy as any;
      battle.bonusPoints = bonusPoints;
    }
    await battle.save();

    // Fetch nicknames for display
    const hostADoc = userA ? await User.findById(userA).select('nickname avatar').lean() : null;
    const hostBDoc = userB ? await User.findById(userB).select('nickname avatar').lean() : null;

    const endPayload = {
      battleId,
      winnerSide,
      winnerNickname: winnerSide === 'A' ? hostADoc?.nickname : winnerSide === 'B' ? hostBDoc?.nickname : 'Tie',
      scoreA: battle.scoreA,
      scoreB: battle.scoreB,
      forfeit: Boolean(forfeitedBy),
      forfeitedBy,
      forfeitedNickname: forfeitedBy === userA ? hostADoc?.nickname : forfeitedBy === userB ? hostBDoc?.nickname : undefined,
      bonusPoints,
    };

    const io = getIO();
    const streamA = battle.streamIdA?.toString();
    const streamB = battle.streamIdB?.toString();
    if (streamA) io.to(`stream:${streamA}`).emit('pk:live:end', endPayload);
    if (streamB) io.to(`stream:${streamB}`).emit('pk:live:end', endPayload);
    if (battle.partyRoomId) io.to(`room:${battle.partyRoomId}`).emit('pk:live:end', endPayload);
    for (const p of battle.participants || []) {
      const pRoom = (p as any).roomId;
      const pStream = (p as any).streamId;
      const pUid = (p as any).userId?.toString();
      if (pRoom) {
        io.to(`room:${pRoom}`).emit('pk:live:end', endPayload);
      }
      if (pStream) {
        io.to(`stream:${pStream}`).emit('pk:live:end', endPayload);
        io.to(`room:${pStream}`).emit('pk:live:end', endPayload);
      }
      if (pUid) {
        io.to(pUid).emit('pk:live:end', endPayload);
        io.to(`user:${pUid}`).emit('pk:live:end', endPayload);
      }
    }
    if (userA) {
      io.to(userA).emit('pk:live:end', endPayload);
      io.to(`user:${userA}`).emit('pk:live:end', endPayload);
    }
    if (userB) {
      io.to(userB).emit('pk:live:end', endPayload);
      io.to(`user:${userB}`).emit('pk:live:end', endPayload);
    }

    return endPayload;
  },

  /** Invite a user or group of users to a PK battle (general) */
  async invitePk(inviterId: string, targetUserId?: string, invitees?: string[], pkType: 'friend' | 'random' | 'team' = 'friend') {
    const targets = invitees && invitees.length > 0 ? invitees : targetUserId ? [targetUserId] : [];
    if (targets.length === 0) throw new AppError('Target user or invitees required', 400);

    const durationMs = pkType === 'team' ? 10 * 60_000 : 5 * 60_000;
    const endsAt = new Date(Date.now() + durationMs);

    const battle = await PkBattle.create({
      type: pkType,
      teamA: [inviterId],
      teamB: targets,
      scoreA: 0,
      scoreB: 0,
      status: 'pending',
      endsAt,
    });

    const io = getIO();
    for (const uid of targets) {
      io.to(uid).emit('pk:invite', { battleId: battle._id, from: inviterId, pkType });
    }
    return battle;
  },

  /** Quick match or accept match */
  async matchPk(userId: string, type: 'friend' | 'random' | 'team' = 'random', battleId?: string) {
    if (battleId) {
      const battle = await PkBattle.findOne({ _id: battleId, teamB: userId, status: 'pending' });
      if (!battle) throw new AppError('Invitation not found or expired', 404);
      battle.status = 'active';
      battle.startedAt = new Date();
      await battle.save();
      getIO().emit(`pk:${battleId}:start`, { battleId, endsAt: battle.endsAt });
      return battle;
    }

    // Quick match: find a pending random battle
    let battle = await PkBattle.findOne({
      type,
      status: 'pending',
      teamA: { $ne: userId as any },
    });

    if (battle) {
      battle.teamB = [userId as any];
      battle.status = 'active';
      battle.startedAt = new Date();
      await battle.save();
      getIO().emit(`pk:${battle._id}:start`, { battleId: battle._id, endsAt: battle.endsAt });
      return battle;
    }

    // Create a new pending battle looking for opponent
    const durationMs = 5 * 60_000;
    battle = await PkBattle.create({
      type,
      teamA: [userId as any],
      teamB: [],
      scoreA: 0,
      scoreB: 0,
      status: 'pending',
      endsAt: new Date(Date.now() + durationMs),
    });
    return battle;
  },

  /** Join or create a team PK */
  async teamPk(userId: string, memberIds?: string[], battleId?: string, team: 'A' | 'B' = 'A') {
    if (battleId) {
      const battle = await PkBattle.findById(battleId);
      if (!battle || battle.status !== 'active') throw new AppError('Battle not active', 400);
      const field = team === 'A' ? 'teamA' : 'teamB';
      const alreadyIn = (battle[field] as any[]).some((p: any) => p.toString() === userId);
      if (!alreadyIn) {
        await PkBattle.updateOne({ _id: battleId }, { $push: { [field]: userId } });
      }
      return battle;
    }

    const durationMs = 10 * 60_000;
    const teamA = [userId, ...(memberIds || [])].slice(0, 3);
    const battle = await PkBattle.create({
      type: 'team',
      teamA,
      teamB: [],
      scoreA: 0,
      scoreB: 0,
      status: 'pending',
      endsAt: new Date(Date.now() + durationMs),
    });
    return battle;
  },

  /** Get PK history for a user */
  async getPkHistory(userId: string, page: number, limit: number) {
    const filter = { $or: [{ teamA: userId }, { teamB: userId }], status: 'ended' };
    const total = await PkBattle.countDocuments(filter);
    const battles = await PkBattle.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();
    return { data: battles, total };
  },

  /** End a PK battle and settle results */
  async endPk(battleId: string) {
    const battle = await PkBattle.findById(battleId);
    if (!battle || battle.status === 'ended') throw new AppError('Battle not found or already ended', 400);

    const winnerSide: 'A' | 'B' | 'draw' =
      battle.scoreA > battle.scoreB ? 'A'
      : battle.scoreB > battle.scoreA ? 'B'
      : 'draw';

    battle.status = 'ended';
    battle.winnerSide = winnerSide;
    battle.settledAt = new Date();
    await battle.save();

    getIO().emit(`pk:${battleId}:end`, { battleId, winnerSide, scoreA: battle.scoreA, scoreB: battle.scoreB });
    return battle;
  },

  /** Add score to side during active PK */
  async addScore(battleId: string, side: 'A' | 'B', amount: number) {
    const field = side === 'A' ? 'scoreA' : 'scoreB';
    await PkBattle.updateOne({ _id: battleId, status: 'active' }, { $inc: { [field]: amount } });
  },
};
