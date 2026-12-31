import mongoose from 'mongoose';
import { PkBattle, User, LiveStream, Room, Chat } from '../models';
import { AppError } from '../middleware/errorHandler';
import { getIO, isUserSocketOnline } from '../socket';
import { generateAgoraToken } from '../config/agora';
import { chatService } from './chat.service';

export const hashUserIdToAgoraUid = (userId: string, usedUids?: Set<number>): number => {
  let salt = 0;
  let uid = 0;
  while (true) {
    const input = salt === 0 ? userId : `${userId}:${salt}`;
    let hash = 2166136261;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    // Host range 100_001..999_000 (strictly disjoint from co-speakers 2M..9.99M and PK audience 10M..2.1B)
    uid = 100001 + (Math.abs(hash) % 899000);
    if (!usedUids || !usedUids.has(uid)) break;
    salt += 1;
  }
  usedUids?.add(uid);
  return uid;
};

const assignTeamSide = (maxP: number, slotIndex: number): 'A' | 'B' => {
  if (maxP === 4) {
    // 4-Host Team PK (2x2 Sketch): slots 0 & 1 = Left Column (Team A), slots 2 & 3 = Right Column (Team B)
    return slotIndex === 0 || slotIndex === 1 ? 'A' : 'B';
  }
  if (maxP === 3) {
    // 3-Host Team PK (1 + 2 Sketch): slot 0 = Left Full-Height (Team A), slots 1 & 2 = Right Stack (Team B)
    return slotIndex === 0 ? 'A' : 'B';
  }
  return slotIndex % 2 === 0 ? 'A' : 'B';
};

const getBattleMaxParticipants = (battle: any): number =>
  battle?.maxParticipants || (battle?.pkMode === 'team_4' ? 4 : battle?.pkMode === 'team_3' ? 3 : 2);

const buildLobbyPayload = (battle: any, participantsWithTokens?: any[]) => {
  const maxP = getBattleMaxParticipants(battle);
  const pkChannelName =
    battle.pkChannelName || (maxP >= 3 ? `team_pk_${battle._id.toString()}` : `pk_${battle._id.toString()}`);
  const pkViewerToken = pkChannelName ? generateAgoraToken(pkChannelName, 0, 'subscriber') : undefined;
  const rawParts =
    participantsWithTokens ||
    (battle.participants || []).map((p: any, idx: number) => {
      const slotIdx = p.slotIndex ?? idx;
      const uidStr = p.userId?.toString() || '';
      const rtcUid = p.rtcUid || hashUserIdToAgoraUid(uidStr || `slot_${slotIdx}`);
      return {
        userId: uidStr,
        username: p.nickname || 'Host',
        streamId: p.streamId || '',
        roomId: p.roomId || p.streamId || '',
        roomType: p.roomType || 'live',
        side: p.side || 'A',
        slotIndex: slotIdx,
        nickname: p.nickname || 'Host',
        avatar: p.avatar || '',
        level: p.level || 1,
        agoraChannel: p.agoraChannel || '',
        rtcUid,
        agoraUid: rtcUid,
        rtcToken: pkChannelName ? generateAgoraToken(pkChannelName, rtcUid, 'publisher') : undefined,
        isMuted: Boolean(p.isMuted),
        score: p.score || 0,
        type: p.type || 'video',
        isCameraOn: (p.type || 'video') !== 'voice',
      };
    });
  const seenUids = new Set<string>();
  const usedAgoraUids = new Set<number>();
  const sortedParts = [...rawParts]
    .sort((a, b) => (a.slotIndex ?? 0) - (b.slotIndex ?? 0))
    .filter((p) => {
      if (!p.userId || seenUids.has(p.userId)) return false;
      seenUids.add(p.userId);
      return true;
    })
    .map((p) => {
      let uidNum = Number(p.rtcUid || p.agoraUid || 0);
      if (!uidNum || usedAgoraUids.has(uidNum)) {
        uidNum = hashUserIdToAgoraUid(String(p.userId), usedAgoraUids);
      } else {
        usedAgoraUids.add(uidNum);
      }
      return {
        ...p,
        rtcUid: uidNum,
        agoraUid: uidNum,
        rtcToken: pkChannelName ? generateAgoraToken(pkChannelName, uidNum, 'publisher') : p.rtcToken,
      };
    });
  const pending = (battle.pendingInvitees || [])
    .filter((pi: any) => pi.status === 'pending')
    .map((pi: any) => ({
      userId: pi.userId?.toString(),
      streamId: pi.streamId || '',
      roomId: pi.roomId || pi.streamId || '',
      nickname: pi.nickname || 'Host',
      avatar: pi.avatar || '',
      level: pi.level || 1,
      status: pi.status || 'pending',
    }));

  return {
    battleId: battle._id.toString(),
    pkMode: battle.pkMode || (maxP === 4 ? 'team_4' : maxP === 3 ? 'team_3' : 'single'),
    maxParticipants: maxP,
    pkChannelName,
    pkViewerToken,
    status: battle.status,
    filledSlots: sortedParts.length,
    totalSlots: maxP,
    remainingSlots: Math.max(0, maxP - sortedParts.length),
    searchingSlots: Math.max(0, maxP - sortedParts.length),
    isFull: sortedParts.length >= maxP,
    participants: sortedParts,
    pendingInvitees: pending,
  };
};

const emitLobbyUpdate = (battle: any, participantsWithTokens?: any[]) => {
  try {
    const io = getIO();
    const lobbyPayload = buildLobbyPayload(battle, participantsWithTokens);
    const targets = new Set<string>();
    targets.add(`pk:${battle._id.toString()}`);
    if (battle.streamIdA) targets.add(`stream:${battle.streamIdA.toString()}`);
    if (battle.streamIdB) targets.add(`stream:${battle.streamIdB.toString()}`);
    if (battle.partyRoomId) targets.add(`room:${battle.partyRoomId.toString()}`);
    for (const p of lobbyPayload.participants) {
      if (p.streamId) targets.add(`stream:${p.streamId}`);
      if (p.roomId) targets.add(`room:${p.roomId}`);
      if (p.userId) {
        targets.add(p.userId);
        targets.add(`user:${p.userId}`);
      }
    }
    for (const u of [...(battle.teamA || []), ...(battle.teamB || [])]) {
      const uid = u?.toString();
      if (uid) {
        targets.add(uid);
        targets.add(`user:${uid}`);
      }
    }
    targets.forEach((room) => io.to(room).emit('pk:lobby_updated', lobbyPayload));
    return lobbyPayload;
  } catch {
    return buildLobbyPayload(battle, participantsWithTokens);
  }
};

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
          isOnline: isUserSocketOnline(hId),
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
          isOnline: isUserSocketOnline(hId),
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
    durationSeconds: providedDurationSeconds,
    isUnlimitedTime = false,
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
    durationSeconds?: number | null;
    isUnlimitedTime?: boolean;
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

    if (!streamBId || !mongoose.Types.ObjectId.isValid(streamBId)) {
      const activePartyB: any = await Room.findOne({ ownerId: targetHostId, status: 'active' })
        .select('_id name cover mode viewerCount')
        .lean();
      if (activePartyB) {
        targetRoomType = 'party';
        streamBId = activePartyB._id.toString();
      } else {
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
    }

    const unlimited = Boolean(isUnlimitedTime || providedDurationSeconds === null);
    const durationSeconds = unlimited
      ? 0
      : Math.max(60, Math.min(600, providedDurationSeconds ? Number(providedDurationSeconds) : durationMinutes * 60));
    const endsAt = unlimited ? null : new Date(Date.now() + durationSeconds * 1000);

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
      const initialParticipants: any[] = [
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
          rtcUid: hashUserIdToAgoraUid(String(inviterId)),
          score: 0,
          type: 'video',
        },
      ];

      if (resolvedMax <= 2) {
        initialParticipants.push({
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
        });
      }

      const initialPending =
        resolvedMax > 2
          ? [
              {
                userId: targetHostId as any,
                streamId: streamBId,
                roomId: streamBId,
                roomType: targetRoomType,
                nickname: targetDoc?.nickname || 'Opponent',
                avatar: targetDoc?.avatar || '',
                level: targetDoc?.level || 1,
                agoraChannel: channelB,
                type: targetRoomType === 'party' ? ((targetPartyDoc?.mode as 'video' | 'voice') || 'voice') : ((docB?.type as 'video' | 'voice') || 'video'),
                status: 'pending' as const,
                invitedAt: new Date(),
              },
            ]
          : [];

      battle = await PkBattle.create({
        type: resolvedMax > 2 ? 'team' : 'friend',
        pkMode: resolvedMode,
        maxParticipants: resolvedMax,
        roomType,
        partyRoomId: roomType === 'party' && mongoose.Types.ObjectId.isValid(streamAId)
          ? new mongoose.Types.ObjectId(streamAId)
          : undefined,
        streamIdA: sIdA,
        streamIdB: resolvedMax <= 2 ? sIdB : undefined,
        teamA: [inviterId as any],
        teamB: resolvedMax <= 2 ? [targetHostId as any] : [],
        participants: initialParticipants,
        pendingInvitees: initialPending,
        scoreA: 0,
        scoreB: 0,
        durationSeconds,
        isUnlimitedTime: unlimited,
        status: 'pending',
        endsAt,
        expiresAt: endsAt,
      });
    } else if (resolvedMax > 2) {
      // Multi-slot Team PK: add targetHost to pendingInvitees if not already participating or pending
      const alreadyParticipant = (battle.participants || []).some(
        (p: any) => p.userId?.toString() === String(targetHostId)
      );
      if (!alreadyParticipant) {
        const pendingList = Array.isArray(battle.pendingInvitees) ? [...battle.pendingInvitees] : [];
        const existingPendingIdx = pendingList.findIndex(
          (pi: any) => pi.userId?.toString() === String(targetHostId)
        );
        const pendingEntry = {
          userId: targetHostId as any,
          streamId: streamBId,
          roomId: streamBId,
          roomType: targetRoomType,
          nickname: targetDoc?.nickname || 'Opponent',
          avatar: targetDoc?.avatar || '',
          level: targetDoc?.level || 1,
          agoraChannel: channelB,
          type: targetRoomType === 'party' ? ((targetPartyDoc?.mode as 'video' | 'voice') || 'voice') : ((docB?.type as 'video' | 'voice') || 'video'),
          status: 'pending' as const,
          invitedAt: new Date(),
        };
        if (existingPendingIdx >= 0) {
          pendingList[existingPendingIdx] = pendingEntry as any;
        } else {
          pendingList.push(pendingEntry as any);
        }
        battle.pendingInvitees = pendingList as any;
        await battle.save();
      }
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
      isUnlimitedTime: unlimited,
      durationSeconds: unlimited ? null : durationSeconds,
      durationMinutes: unlimited ? 0 : durationMinutes,
    };

    // Emit to target host's personal socket room, stream room, and party room
    const io = getIO();
    io.to(targetHostId.toString()).emit('pk:live:invite', invitePayload);
    io.to(`user:${targetHostId}`).emit('pk:live:invite', invitePayload);
    if (streamBId) {
      io.to(`stream:${streamBId}`).emit('pk:live:invite', invitePayload);
      io.to(`room:${streamBId}`).emit('pk:live:invite', invitePayload);
    }

    if (resolvedMax > 2) {
      emitLobbyUpdate(battle);
      // 15s timeout auto-rotation if target doesn't respond in Team PK mode
      setTimeout(() => {
        void pkService.handleTeamInviteTimeout(battle._id.toString(), targetHostId);
      }, 15000);
    }

    // Auto-accept for test/automated seed hosts so random matchmaking works seamlessly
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

  /** Progressive Multi-Slot Team PK Matchmaking (3P needs 2 opponents, 4P needs 3 opponents) */
  async startTeamMatchmaking({
    inviterId,
    inviterStreamId,
    durationMinutes = 3,
    durationSeconds: providedDurationSeconds,
    isUnlimitedTime = false,
    pkMode = 'team_3',
    maxParticipants,
    roomType = 'live',
    partyRoomId,
    targetHostIds,
  }: {
    inviterId: string;
    inviterStreamId: string;
    durationMinutes?: number;
    durationSeconds?: number | null;
    isUnlimitedTime?: boolean;
    pkMode?: 'single' | 'team_3' | 'team_4';
    maxParticipants?: number;
    roomType?: 'live' | 'party';
    partyRoomId?: string;
    targetHostIds?: string[];
  }) {
    const resolvedMax =
      maxParticipants === 4 || pkMode === 'team_4' ? 4 : maxParticipants === 3 || pkMode === 'team_3' ? 3 : 3;
    const resolvedMode: 'team_3' | 'team_4' = resolvedMax === 4 ? 'team_4' : 'team_3';

    let streamAId = inviterStreamId;
    let channelA = '';
    if (roomType === 'party' && (partyRoomId || inviterStreamId)) {
      const pId = partyRoomId || inviterStreamId;
      const partyDoc: any = mongoose.Types.ObjectId.isValid(pId)
        ? await Room.findById(pId).select('_id agoraChannel name coverImage mode').lean()
        : null;
      channelA = partyDoc?.agoraChannel || `party_${pId}`;
      streamAId = pId;
    } else if (!streamAId || !mongoose.Types.ObjectId.isValid(streamAId)) {
      let activeA: any = await LiveStream.findOne({ hostId: inviterId, status: 'live' }).select('_id agoraChannel').lean();
      if (!activeA) {
        activeA = await LiveStream.create({
          hostId: inviterId,
          title: 'Team PK Live Stream',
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

    const inviter = await User.findById(inviterId).select('nickname avatar level uid').lean();
    if (!inviter) throw new AppError('Inviter not found', 404);

    // Gather available opponents (selected friends first if provided, then online random/party hosts)
    const opponentsRes = await pkService.getLiveOpponents(inviterId, roomType);
    const allOnline = [...(opponentsRes.random || []), ...(opponentsRes.friends || [])];
    const uniqueOnlineMap = new Map<string, any>();
    for (const op of allOnline) {
      const idStr = String(op.userId || op.hostId || '');
      if (idStr && idStr !== String(inviterId) && !uniqueOnlineMap.has(idStr)) {
        uniqueOnlineMap.set(idStr, op);
      }
    }

    const selectedCandidates: any[] = [];
    const seenIds = new Set<string>([String(inviterId)]);
    if (Array.isArray(targetHostIds) && targetHostIds.length > 0) {
      for (const tid of targetHostIds) {
        const cleanTid = String(tid || '');
        if (!cleanTid || seenIds.has(cleanTid)) continue;
        seenIds.add(cleanTid);
        const onlineMatch = uniqueOnlineMap.get(cleanTid);
        if (onlineMatch) {
          selectedCandidates.push(onlineMatch);
        } else if (mongoose.Types.ObjectId.isValid(cleanTid)) {
          const uDoc = await User.findById(cleanTid).select('nickname avatar level uid').lean();
          if (uDoc) {
            selectedCandidates.push({
              userId: cleanTid,
              hostId: cleanTid,
              streamId: '',
              roomType: 'live',
              nickname: uDoc.nickname || 'Host',
              avatar: uDoc.avatar || '',
              level: uDoc.level || 1,
            });
          }
        }
      }
    }

    const neededOpponents = resolvedMax - 1;
    const shuffledPool = Array.from(uniqueOnlineMap.values()).sort(() => Math.random() - 0.5);
    for (const candidate of shuffledPool) {
      if (selectedCandidates.length >= neededOpponents) break;
      const cid = String(candidate.userId || candidate.hostId);
      if (seenIds.has(cid)) continue;
      seenIds.add(cid);
      selectedCandidates.push(candidate);
    }

    if (selectedCandidates.length === 0) {
      return {
        battleId: null,
        noOpponentFound: true,
        filledSlots: 1,
        totalSlots: resolvedMax,
        participants: [],
        pendingInvitees: [],
      };
    }

    const unlimited = Boolean(isUnlimitedTime || providedDurationSeconds === null);
    const durationSeconds = unlimited
      ? 0
      : Math.max(60, Math.min(600, providedDurationSeconds ? Number(providedDurationSeconds) : durationMinutes * 60));
    const endsAt = unlimited ? null : new Date(Date.now() + durationSeconds * 1000);

    const pendingEntries = await Promise.all(
      selectedCandidates.slice(0, neededOpponents).map(async (cand) => {
        const candId = String(cand.userId || cand.hostId);
        let candStreamId = cand.streamId || '';
        let candRoomType: 'live' | 'party' = cand.roomType === 'party' ? 'party' : 'live';
        if (!candStreamId) {
          const activeParty: any = await Room.findOne({ ownerId: candId, status: 'active' }).select('_id').lean();
          if (activeParty) {
            candStreamId = activeParty._id.toString();
            candRoomType = 'party';
          } else {
            const activeLive: any = await LiveStream.findOne({ hostId: candId, status: 'live' }).select('_id agoraChannel').lean();
            if (activeLive) {
              candStreamId = activeLive._id.toString();
              candRoomType = 'live';
            }
          }
        }
        let candChannel = candRoomType === 'party' && candStreamId ? `room_${candStreamId}` : candStreamId ? `stream_${candStreamId}` : '';
        if (candStreamId && mongoose.Types.ObjectId.isValid(candStreamId) && candRoomType !== 'party') {
          const sDoc: any = await LiveStream.findById(candStreamId).select('agoraChannel type').lean();
          if (sDoc?.agoraChannel) candChannel = sDoc.agoraChannel;
        }
        return {
          userId: candId as any,
          streamId: candStreamId,
          roomId: candStreamId,
          roomType: candRoomType,
          nickname: cand.nickname || 'Host',
          avatar: cand.avatar || '',
          level: cand.level || 1,
          agoraChannel: candChannel,
          type: 'video' as const,
          status: 'pending' as const,
          invitedAt: new Date(),
        };
      })
    );

    const battle = await PkBattle.create({
      type: 'team',
      pkMode: resolvedMode,
      maxParticipants: resolvedMax,
      roomType,
      partyRoomId: roomType === 'party' && mongoose.Types.ObjectId.isValid(streamAId)
        ? new mongoose.Types.ObjectId(streamAId)
        : undefined,
      streamIdA: roomType !== 'party' && mongoose.Types.ObjectId.isValid(streamAId)
        ? new mongoose.Types.ObjectId(streamAId)
        : undefined,
      teamA: [inviterId as any],
      teamB: [],
      participants: [
        {
          userId: inviterId as any,
          streamId: streamAId,
          roomId: streamAId,
          roomType,
          side: 'A',
          slotIndex: 0,
          nickname: inviter.nickname || 'Host',
          avatar: inviter.avatar || '',
          level: inviter.level || 1,
          agoraChannel: channelA,
          rtcUid: hashUserIdToAgoraUid(String(inviterId)),
          score: 0,
          type: 'video',
        },
      ],
      pendingInvitees: pendingEntries,
      scoreA: 0,
      scoreB: 0,
      durationSeconds,
      isUnlimitedTime: unlimited,
      status: 'pending',
      endsAt,
      expiresAt: endsAt,
    });

    const io = getIO();
    const baseInvitePayload = {
      battleId: battle._id,
      inviterId,
      inviterNickname: inviter.nickname || 'Host',
      inviterAvatar: inviter.avatar || '',
      inviterLevel: inviter.level || 1,
      inviterStreamId: streamAId,
      pkMode: resolvedMode,
      maxParticipants: resolvedMax,
      roomType,
      isUnlimitedTime: unlimited,
      durationSeconds: unlimited ? null : durationSeconds,
      durationMinutes: unlimited ? 0 : durationMinutes,
    };

    for (const pi of pendingEntries) {
      const targetIdStr = pi.userId.toString();
      io.to(targetIdStr).emit('pk:live:invite', baseInvitePayload);
      io.to(`user:${targetIdStr}`).emit('pk:live:invite', baseInvitePayload);
      if (pi.streamId) {
        io.to(`stream:${pi.streamId}`).emit('pk:live:invite', baseInvitePayload);
        io.to(`room:${pi.streamId}`).emit('pk:live:invite', baseInvitePayload);
      }
      emitLobbyUpdate(battle);

      // 15s timeout -> auto-rotate open slot to next available host
      setTimeout(() => {
        void pkService.handleTeamInviteTimeout(battle._id.toString(), targetIdStr);
      }, 15000);

      // Auto-accept for automated seed hosts
      if (
        pi.nickname?.startsWith('Host_') ||
        pi.nickname?.startsWith('Test') ||
        pi.nickname?.startsWith('CoolUser')
      ) {
        setTimeout(() => {
          void pkService.respondLivePk({
            battleId: battle._id.toString(),
            responderId: targetIdStr,
            accept: true,
          }).catch(() => {});
        }, 1800);
      }
    }

    const lobby = emitLobbyUpdate(battle);
    return {
      noOpponentFound: false,
      ...lobby,
    };
  },

  /** Handle 15s response timeout for an individual Team PK slot invite and auto-requeue */
  async handleTeamInviteTimeout(battleId: string, targetHostId: string) {
    const battleCheck = await PkBattle.findById(battleId).select('status maxParticipants participants.userId').lean();
    if (!battleCheck || battleCheck.status === 'ended') return;
    const maxP = getBattleMaxParticipants(battleCheck);
    if (maxP <= 2) return;
    if ((battleCheck.participants || []).length >= maxP) return;
    // Never time out a host who has already joined participants
    if ((battleCheck.participants || []).some((p: any) => p.userId?.toString() === String(targetHostId))) {
      return;
    }

    // Atomic update on pendingInvitees only — never overwrites concurrent participant accepts
    const updateRes = await PkBattle.updateOne(
      {
        _id: battleId,
        status: { $ne: 'ended' },
        pendingInvitees: {
          $elemMatch: { userId: targetHostId, status: 'pending' },
        },
      },
      { $set: { 'pendingInvitees.$.status': 'timed_out' } }
    );
    if (!updateRes.modifiedCount) return;

    const refreshed = await PkBattle.findById(battleId);
    if (refreshed) emitLobbyUpdate(refreshed);
    await pkService.dispatchNextTeamSlots(battleId);
  },

  /** Auto-dispatch remaining open Team PK slot requests to next available online hosts */
  async dispatchNextTeamSlots(battleId: string) {
    const battle = await PkBattle.findById(battleId);
    if (!battle || battle.status === 'ended') return;
    const maxP = getBattleMaxParticipants(battle);
    if (maxP <= 2) return;

    const participants = Array.isArray(battle.participants) ? battle.participants : [];
    const pendingList = Array.isArray(battle.pendingInvitees) ? [...battle.pendingInvitees] : [];
    const activePendingCount = pendingList.filter((pi: any) => pi.status === 'pending').length;
    const needed = maxP - participants.length - activePendingCount;
    if (needed <= 0) {
      emitLobbyUpdate(battle);
      return;
    }

    const inviterId = battle.teamA[0]?.toString() || participants[0]?.userId?.toString();
    if (!inviterId) return;

    const inviter = await User.findById(inviterId).select('nickname avatar level uid').lean();
    const opponentsRes = await pkService.getLiveOpponents(inviterId, battle.roomType);
    const allOnline = [...(opponentsRes.random || []), ...(opponentsRes.friends || [])];

    const participantIds = new Set(participants.map((p: any) => p.userId?.toString()).filter(Boolean));
    participantIds.add(inviterId);
    const blockedPendingIds = new Set(
      pendingList
        .filter((pi: any) => pi.status === 'pending' || pi.status === 'declined' || pi.status === 'accepted')
        .map((pi: any) => pi.userId?.toString())
        .filter(Boolean)
    );
    const timedOutIds = new Set(
      pendingList
        .filter((pi: any) => pi.status === 'timed_out')
        .map((pi: any) => pi.userId?.toString())
        .filter(Boolean)
    );

    // Prefer completely un-tried live hosts first, then fall back to previously timed-out hosts if needed
    const freshPool = allOnline.filter((op) => {
      const uid = String(op.userId || op.hostId || '');
      return uid && !participantIds.has(uid) && !blockedPendingIds.has(uid) && !timedOutIds.has(uid);
    });
    const retryPool = allOnline.filter((op) => {
      const uid = String(op.userId || op.hostId || '');
      return uid && !participantIds.has(uid) && !blockedPendingIds.has(uid) && timedOutIds.has(uid);
    });

    const chosen: any[] = [];
    const seen = new Set<string>();
    for (const cand of [...freshPool.sort(() => Math.random() - 0.5), ...retryPool]) {
      if (chosen.length >= needed) break;
      const uid = String(cand.userId || cand.hostId || '');
      if (!uid || seen.has(uid)) continue;
      seen.add(uid);
      chosen.push(cand);
    }

    if (chosen.length === 0) {
      emitLobbyUpdate(battle);
      return;
    }

    const unlimited = Boolean(battle.isUnlimitedTime);
    const durationSeconds = unlimited ? 0 : (battle.durationSeconds || 180);
    const durationMinutes = unlimited ? 0 : Math.round(durationSeconds / 60);
    const streamAId = battle.partyRoomId?.toString() || battle.streamIdA?.toString() || participants[0]?.streamId || '';
    const io = getIO();

    const baseInvitePayload = {
      battleId: battle._id,
      inviterId,
      inviterNickname: inviter?.nickname || 'Host',
      inviterAvatar: inviter?.avatar || '',
      inviterLevel: inviter?.level || 1,
      inviterStreamId: streamAId,
      pkMode: battle.pkMode || (maxP === 4 ? 'team_4' : 'team_3'),
      maxParticipants: maxP,
      roomType: battle.roomType || 'live',
      isUnlimitedTime: unlimited,
      durationSeconds: unlimited ? null : durationSeconds,
      durationMinutes,
    };

    for (const cand of chosen) {
      const candId = String(cand.userId || cand.hostId);
      const candStreamId = cand.streamId || '';
      const candChannel = cand.roomType === 'party' && candStreamId ? `room_${candStreamId}` : candStreamId ? `stream_${candStreamId}` : '';

      const existingIdx = pendingList.findIndex((pi: any) => pi.userId?.toString() === candId);
      const entry = {
        userId: candId as any,
        streamId: candStreamId,
        roomId: candStreamId,
        roomType: cand.roomType === 'party' ? ('party' as const) : ('live' as const),
        nickname: cand.nickname || 'Host',
        avatar: cand.avatar || '',
        level: cand.level || 1,
        agoraChannel: candChannel,
        type: 'video' as const,
        status: 'pending' as const,
        invitedAt: new Date(),
      };
      if (existingIdx >= 0) pendingList[existingIdx] = entry as any;
      else pendingList.push(entry as any);

      io.to(candId).emit('pk:live:invite', baseInvitePayload);
      io.to(`user:${candId}`).emit('pk:live:invite', baseInvitePayload);
      if (candStreamId) {
        io.to(`stream:${candStreamId}`).emit('pk:live:invite', baseInvitePayload);
        io.to(`room:${candStreamId}`).emit('pk:live:invite', baseInvitePayload);
      }

      setTimeout(() => {
        void pkService.handleTeamInviteTimeout(battle._id.toString(), candId);
      }, 15000);

      if (
        cand.nickname?.startsWith('Host_') ||
        cand.nickname?.startsWith('Test') ||
        cand.nickname?.startsWith('CoolUser')
      ) {
        setTimeout(() => {
          void pkService.respondLivePk({
            battleId: battle._id.toString(),
            responderId: candId,
            accept: true,
          }).catch(() => {});
        }, 1800);
      }
    }

    battle.pendingInvitees = pendingList as any;
    await battle.save();
    emitLobbyUpdate(battle);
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
    const maxP = getBattleMaxParticipants(battle);
    const isTeamMulti = maxP > 2;

    if (battle.status === 'ended' || (!isTeamMulti && battle.status !== 'pending')) {
      throw new AppError('PK invitation is no longer pending', 400);
    }

    const io = getIO();
    const streamA = battle.streamIdA?.toString();
    const streamB = battle.streamIdB?.toString();

    if (!accept) {
      if (isTeamMulti) {
        const pendingList = Array.isArray(battle.pendingInvitees) ? [...battle.pendingInvitees] : [];
        const pIdx = pendingList.findIndex((pi: any) => pi.userId?.toString() === String(responderId));
        if (pIdx >= 0) {
          pendingList[pIdx].status = 'declined';
          battle.pendingInvitees = pendingList as any;
        }
        await battle.save();

        const lobby = emitLobbyUpdate(battle);
        const declinePayload = {
          battleId,
          message: 'Host declined the PK invitation — searching next host...',
          targetHostId: responderId,
          autoRequeued: true,
          filledSlots: lobby.filledSlots,
          totalSlots: lobby.totalSlots,
        };
        if (streamA) io.to(`stream:${streamA}`).emit('pk:live:declined', declinePayload);
        if (battle.partyRoomId) io.to(`room:${battle.partyRoomId}`).emit('pk:live:declined', declinePayload);
        const hostAId = battle.teamA[0]?.toString();
        if (hostAId) {
          io.to(hostAId).emit('pk:live:declined', declinePayload);
          io.to(`user:${hostAId}`).emit('pk:live:declined', declinePayload);
        }

        // Auto-forward open slot to the next available online host
        await pkService.dispatchNextTeamSlots(battleId);
        return { success: true, accepted: false, autoRequeued: true, lobby };
      }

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

    const wasPending = battle.status === 'pending';

    if (isTeamMulti) {
      const existingList = Array.isArray(battle.participants) ? [...battle.participants] : [];
      const alreadyIn = existingList.some((p: any) => p.userId?.toString() === String(responderId));

      if (!alreadyIn) {
        if (existingList.length >= maxP) {
          const pendingList = Array.isArray(battle.pendingInvitees) ? [...battle.pendingInvitees] : [];
          const pIdx = pendingList.findIndex((pi: any) => pi.userId?.toString() === String(responderId));
          if (pIdx >= 0) {
            pendingList[pIdx].status = 'timed_out';
            battle.pendingInvitees = pendingList as any;
            await battle.save();
          }
          throw new AppError('This PK battle is already full or has ended', 400);
        }

        const responderDoc = await User.findById(responderId).select('nickname avatar level uid').lean();
        let responderParty: any = null;
        if (battle.roomType === 'party') {
          responderParty = await Room.findOne({ ownerId: responderId, status: 'active' })
            .select('_id agoraChannel mode')
            .lean();
        }
        let responderStream: any = null;
        if (!responderParty) {
          responderStream = await LiveStream.findOne({ hostId: responderId, status: 'live' })
            .select('_id agoraChannel type')
            .lean();
          if (!responderStream) {
            const ch = `stream_${responderId}_${Date.now()}`;
            responderStream = await LiveStream.create({
              hostId: responderId,
              title: `${responderDoc?.nickname || 'Host'}'s PK Live`,
              avatar: responderDoc?.avatar || '',
              status: 'live',
              type: 'video',
              agoraChannel: ch,
              agoraToken: generateAgoraToken(ch, 0, 'publisher'),
              heartbeatAt: new Date(),
            });
          }
        }

        const rRoomId = responderParty ? responderParty._id.toString() : responderStream._id.toString();
        const rRoomType: 'live' | 'party' = responderParty ? 'party' : 'live';
        const rChannel = responderParty
          ? responderParty.agoraChannel || `room_${rRoomId}`
          : responderStream.agoraChannel || `stream_${rRoomId}`;
        const rMediaType: 'video' | 'voice' = responderParty
          ? ((responderParty.mode as 'video' | 'voice') || 'voice')
          : ((responderStream.type as 'video' | 'voice') || 'video');

        const slotIndex = existingList.length;
        const side = assignTeamSide(maxP, slotIndex);

        const usedUids = new Set<number>(existingList.map((p: any) => Number(p?.rtcUid || 0)).filter((n) => n > 0));
        existingList.push({
          userId: responderId as any,
          streamId: rRoomId,
          roomId: rRoomId,
          roomType: rRoomType,
          side,
          slotIndex,
          nickname: responderDoc?.nickname || 'Host',
          avatar: responderDoc?.avatar || '',
          level: responderDoc?.level || 1,
          agoraChannel: rChannel,
          rtcUid: hashUserIdToAgoraUid(String(responderId), usedUids),
          isMuted: false,
          score: 0,
          type: rMediaType,
        });

        battle.participants = existingList as any;
        if (side === 'A') {
          if (!battle.teamA.some((id: any) => id.toString() === String(responderId))) {
            battle.teamA.push(responderId as any);
          }
        } else {
          if (!battle.teamB.some((id: any) => id.toString() === String(responderId))) {
            battle.teamB.push(responderId as any);
          }
          if (!battle.streamIdB && rRoomType === 'live' && mongoose.Types.ObjectId.isValid(rRoomId)) {
            battle.streamIdB = new mongoose.Types.ObjectId(rRoomId) as any;
          }
        }
      }

      // Mark responder accepted in pendingInvitees; expire leftover pending slots if now full
      const pendingList = Array.isArray(battle.pendingInvitees) ? [...battle.pendingInvitees] : [];
      for (const pi of pendingList as any[]) {
        if (pi.userId?.toString() === String(responderId)) {
          pi.status = 'accepted';
        } else if ((battle.participants || []).length >= maxP && pi.status === 'pending') {
          pi.status = 'timed_out';
        }
      }
      battle.pendingInvitees = pendingList as any;
    }

    // Accept battle -> make active!
    const unlimited = Boolean(battle.isUnlimitedTime);
    const durationSeconds = unlimited ? 0 : (battle.durationSeconds || 180);
    if (wasPending) {
      battle.status = 'active';
      battle.startedAt = new Date();
      battle.endsAt = unlimited ? null : new Date(Date.now() + durationSeconds * 1000);
      battle.expiresAt = battle.endsAt;
    }
    await battle.save();

    const effectiveStreamB = battle.streamIdB?.toString() || streamB;
    const hostA = await User.findById(battle.teamA[0]).select('nickname avatar level uid').lean();
    const hostB = await User.findById(battle.teamB[0]).select('nickname avatar level uid').lean();

    let streamADoc = streamA && mongoose.Types.ObjectId.isValid(streamA)
      ? await LiveStream.findById(streamA).select('viewerCount agoraChannel agoraToken hostId type').lean()
      : null;
    let streamBDoc = effectiveStreamB && mongoose.Types.ObjectId.isValid(effectiveStreamB)
      ? await LiveStream.findById(effectiveStreamB).select('viewerCount agoraChannel agoraToken hostId type').lean()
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

    const sharedPkChannel =
      battle.pkChannelName || (isTeamMulti ? `team_pk_${battle._id.toString()}` : `pk_${battle._id.toString()}`);
    if (sharedPkChannel && !battle.pkChannelName) {
      battle.pkChannelName = sharedPkChannel;
      await battle.save();
    }
    const pkViewerToken = sharedPkChannel
      ? generateAgoraToken(sharedPkChannel, 0, 'subscriber')
      : undefined;

    const seenPartUids = new Set<string>();
    const participantsWithTokens = (battle.participants && battle.participants.length > 0
      ? battle.participants
          .filter((p: any) => {
            const uid = p.userId?.toString() || '';
            if (!uid || seenPartUids.has(uid)) return false;
            seenPartUids.add(uid);
            return true;
          })
          .map((p: any, idx: number) => {
            const ch = p.agoraChannel || (p.streamId ? `stream_${p.streamId}` : channelA);
            const slotIdx = p.slotIndex ?? idx;
            const uidStr = p.userId?.toString() || '';
            const rtcUid = p.rtcUid || hashUserIdToAgoraUid(uidStr || `slot_${slotIdx}`);
            return {
              userId: uidStr,
              username: p.nickname || 'Host',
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
              rtcUid,
              agoraUid: rtcUid,
              rtcToken: sharedPkChannel ? generateAgoraToken(sharedPkChannel, rtcUid, 'publisher') : undefined,
              isMuted: Boolean(p.isMuted),
              score: p.score || 0,
              type: p.type || 'video',
              isCameraOn: (p.type || 'video') !== 'voice',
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

    const pendingSnapshot = (battle.pendingInvitees || [])
      .filter((pi: any) => pi.status === 'pending')
      .map((pi: any) => ({
        userId: pi.userId?.toString(),
        streamId: pi.streamId || '',
        roomId: pi.roomId || pi.streamId || '',
        nickname: pi.nickname || 'Host',
        avatar: pi.avatar || '',
        level: pi.level || 1,
        status: pi.status || 'pending',
      }));

    const startPayload = {
      battleId: battle._id,
      pkMode: battle.pkMode || 'single',
      maxParticipants: maxP,
      pkChannelName: sharedPkChannel,
      pkViewerToken,
      filledSlots: participantsWithTokens.length,
      totalSlots: maxP,
      pendingInvitees: pendingSnapshot,
      roomType: battle.roomType || 'live',
      partyRoomId: battle.partyRoomId?.toString(),
      streamIdA: streamA || roomAId,
      streamIdB: streamB || roomBId,
      agoraChannelA: channelA,
      agoraTokenA: tokenA,
      agoraChannelB: channelB,
      agoraTokenB: tokenB,
      isUnlimitedTime: unlimited,
      durationSeconds: unlimited ? null : durationSeconds,
      endsAt: unlimited ? null : battle.endsAt,
      expiresAt: unlimited ? null : battle.expiresAt ?? battle.endsAt,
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
        isCameraOn: (streamADoc?.type || 'video') !== 'voice',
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
        isCameraOn: (streamBDoc?.type || 'video') !== 'voice',
      },
    };

    if (isTeamMulti) {
      emitLobbyUpdate(battle, participantsWithTokens);
    }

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

    // Guaranteed backend auto-end when time expires (schedule once for timed battles only; never auto-end No Time battles)
    if (wasPending && !unlimited && durationSeconds > 0) {
      setTimeout(async () => {
        try {
          await pkService.endLivePk(battle._id.toString());
        } catch (err) {
          console.warn('[pk auto-end error]:', err);
        }
      }, (durationSeconds + 1) * 1000);
    }

    // If Team PK still has unfilled open slots, automatically dispatch remaining slot requests
    if (isTeamMulti && (battle.participants || []).length < maxP) {
      await pkService.dispatchNextTeamSlots(battleId);
    }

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
    durationSeconds: providedDurationSeconds,
    isUnlimitedTime = false,
    battleId: existingBattleId,
  }: {
    inviterId: string;
    targetUserId: string;
    roomId: string;
    roomType?: 'live' | 'party';
    pkMode?: 'single' | 'team_3' | 'team_4';
    maxParticipants?: number;
    durationMinutes?: number;
    durationSeconds?: number | null;
    isUnlimitedTime?: boolean;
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

    const unlimited = Boolean(isUnlimitedTime || providedDurationSeconds === null);
    if (!battle) {
      const durationSeconds = unlimited
        ? 0
        : Math.max(60, Math.min(600, providedDurationSeconds ? Number(providedDurationSeconds) : durationMinutes * 60));
      const endsAt = unlimited ? null : new Date(Date.now() + durationSeconds * 1000);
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
        isUnlimitedTime: unlimited,
        status: 'pending',
        endsAt,
        expiresAt: endsAt,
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
          isUnlimitedTime: Boolean(battle.isUnlimitedTime || unlimited),
          durationSeconds: Boolean(battle.isUnlimitedTime || unlimited) ? null : (battle.durationSeconds || 180),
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
        isUnlimitedTime: Boolean(battle.isUnlimitedTime || unlimited),
        durationSeconds: Boolean(battle.isUnlimitedTime || unlimited) ? null : (battle.durationSeconds || 180),
        durationMinutes: Boolean(battle.isUnlimitedTime || unlimited) ? 0 : durationMinutes,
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
      const side: 'A' | 'B' = assignTeamSide(maxP, slotIndex);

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

    const unlimited = Boolean(battle.isUnlimitedTime);
    const durationSeconds = unlimited ? 0 : (battle.durationSeconds || 180);
    if (battle.status === 'pending') {
      battle.status = 'active';
      battle.startedAt = new Date();
      battle.endsAt = unlimited ? null : new Date(Date.now() + durationSeconds * 1000);
      battle.expiresAt = battle.endsAt;
    }
    const pendingList = Array.isArray(battle.pendingInvitees) ? [...battle.pendingInvitees] : [];
    for (const pi of pendingList as any[]) {
      if (pi.userId?.toString() === String(userId)) {
        pi.status = 'accepted';
      } else if ((battle.participants || []).length >= maxP && pi.status === 'pending') {
        pi.status = 'timed_out';
      }
    }
    battle.pendingInvitees = pendingList as any;
    const sharedPkChannel = maxP >= 3
      ? (battle.pkChannelName || `team_pk_${battle._id.toString()}`)
      : undefined;
    if (sharedPkChannel && !battle.pkChannelName) {
      battle.pkChannelName = sharedPkChannel;
    }
    const pkViewerToken = sharedPkChannel
      ? generateAgoraToken(sharedPkChannel, 0, 'subscriber')
      : undefined;

    await battle.save();

    const seenSnapUids = new Set<string>();
    const usedSnapAgoraUids = new Set<number>();
    let snapNeedsPersist = false;
    const rawSnapParts = Array.isArray(battle.participants) ? battle.participants : [];
    const participantsWithTokens = rawSnapParts
      .filter((p: any) => {
        const uid = p.userId?.toString() || '';
        if (!uid || seenSnapUids.has(uid)) return false;
        seenSnapUids.add(uid);
        return true;
      })
      .map((p: any, idx: number) => {
        const ch = p.agoraChannel || (p.streamId ? `stream_${p.streamId}` : '');
        const slotIdx = p.slotIndex ?? idx;
        const uidStr = p.userId?.toString() || '';
        let rtcUid = Number(p.rtcUid || 0);
        if (!rtcUid || usedSnapAgoraUids.has(rtcUid)) {
          rtcUid = hashUserIdToAgoraUid(uidStr || `slot_${slotIdx}`, usedSnapAgoraUids);
          snapNeedsPersist = true;
        } else {
          usedSnapAgoraUids.add(rtcUid);
        }
        return {
          userId: uidStr,
          username: p.nickname || 'Host',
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
          rtcUid,
          agoraUid: rtcUid,
          rtcToken: sharedPkChannel ? generateAgoraToken(sharedPkChannel, rtcUid, 'publisher') : undefined,
          isMuted: Boolean(p.isMuted),
          score: p.score || 0,
          type: p.type || 'video',
          isCameraOn: (p.type || 'video') !== 'voice',
        };
      });
    if (snapNeedsPersist && participantsWithTokens.length > 0) {
      PkBattle.updateOne(
        { _id: battle._id },
        {
          $set: {
            participants: rawSnapParts.map((p: any) => {
              const matched = participantsWithTokens.find((pt: any) => pt.userId === p.userId?.toString());
              return matched ? { ...p, rtcUid: matched.rtcUid } : p;
            }),
          },
        }
      ).catch(() => {});
    }

    const p0 = participantsWithTokens[0];
    const p1 = participantsWithTokens[1] || p0;

    const startPayload = {
      battleId: battle._id,
      pkMode: battle.pkMode || 'single',
      maxParticipants: maxP,
      pkChannelName: sharedPkChannel,
      pkViewerToken,
      roomType: battle.roomType || 'live',
      partyRoomId: battle.partyRoomId?.toString(),
      streamIdA: battle.streamIdA?.toString() || p0?.streamId || '',
      streamIdB: battle.streamIdB?.toString() || p1?.streamId || '',
      agoraChannelA: p0?.agoraChannel || '',
      agoraTokenA: p0?.agoraToken || '',
      agoraChannelB: p1?.agoraChannel || '',
      agoraTokenB: p1?.agoraToken || '',
      isUnlimitedTime: unlimited,
      durationSeconds: unlimited ? null : durationSeconds,
      endsAt: unlimited ? null : battle.endsAt,
      expiresAt: unlimited ? null : battle.expiresAt ?? battle.endsAt,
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
        isCameraOn: (p0?.type || 'video') !== 'voice',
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
        isCameraOn: (p1?.type || 'video') !== 'voice',
      },
    };

    const io = getIO();
    if (maxP > 2) {
      emitLobbyUpdate(battle, participantsWithTokens);
    }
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
    const maxP = getBattleMaxParticipants(battle);
    const sharedPkChannel =
      (battle as any).pkChannelName ||
      (maxP >= 3 ? `team_pk_${battle._id.toString()}` : `pk_${battle._id.toString()}`);
    const pkViewerToken = sharedPkChannel
      ? generateAgoraToken(sharedPkChannel, 0, 'subscriber')
      : undefined;
    const seenSnapUids = new Set<string>();
    const usedSnapAgoraUids = new Set<number>();
    let snapNeedsPersist = false;
    const rawSnapParts = Array.isArray(battle.participants) ? battle.participants : [];
    const participantsWithTokens = rawSnapParts
      .filter((p: any) => {
        const uid = p.userId?.toString() || '';
        if (!uid || seenSnapUids.has(uid)) return false;
        seenSnapUids.add(uid);
        return true;
      })
      .map((p: any, idx: number) => {
        const ch = p.agoraChannel || (p.streamId ? `stream_${p.streamId}` : '');
        const slotIdx = p.slotIndex ?? idx;
        const uidStr = p.userId?.toString() || '';
        let rtcUid = Number(p.rtcUid || 0);
        if (!rtcUid || usedSnapAgoraUids.has(rtcUid)) {
          rtcUid = hashUserIdToAgoraUid(uidStr || `slot_${slotIdx}`, usedSnapAgoraUids);
          snapNeedsPersist = true;
        } else {
          usedSnapAgoraUids.add(rtcUid);
        }
        return {
          userId: uidStr,
          username: p.nickname || 'Host',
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
          rtcUid,
          agoraUid: rtcUid,
          rtcToken: sharedPkChannel ? generateAgoraToken(sharedPkChannel, rtcUid, 'publisher') : undefined,
          isMuted: Boolean(p.isMuted),
          score: p.score || 0,
          type: p.type || 'video',
          isCameraOn: (p.type || 'video') !== 'voice',
        };
      });
    if (snapNeedsPersist && participantsWithTokens.length > 0) {
      PkBattle.updateOne(
        { _id: battle._id },
        {
          $set: {
            participants: rawSnapParts.map((p: any) => {
              const matched = participantsWithTokens.find((pt: any) => pt.userId === p.userId?.toString());
              return matched ? { ...p, rtcUid: matched.rtcUid } : p;
            }),
          },
        }
      ).catch(() => {});
    }
    const pendingInvitees = (battle.pendingInvitees || [])
      .filter((pi: any) => pi.status === 'pending')
      .map((pi: any) => ({
        userId: pi.userId?.toString(),
        streamId: pi.streamId || '',
        roomId: pi.roomId || pi.streamId || '',
        nickname: pi.nickname || 'Host',
        avatar: pi.avatar || '',
        level: pi.level || 1,
        status: pi.status || 'pending',
      }));
    return {
      battleId: battle._id.toString(),
      pkMode: battle.pkMode || 'single',
      maxParticipants: maxP,
      pkChannelName: sharedPkChannel,
      pkViewerToken,
      filledSlots: participantsWithTokens.length,
      totalSlots: maxP,
      participants: participantsWithTokens,
      pendingInvitees,
      streamIdA: battle.streamIdA?.toString() || '',
      streamIdB: battle.streamIdB?.toString() || '',
      status: battle.status,
      isUnlimitedTime: Boolean(battle.isUnlimitedTime),
      durationSeconds: battle.isUnlimitedTime ? null : (battle.durationSeconds || 180),
      startedAt: battle.startedAt,
      endsAt: battle.isUnlimitedTime ? null : battle.endsAt,
      expiresAt: battle.isUnlimitedTime ? null : (battle.expiresAt ?? battle.endsAt),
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
