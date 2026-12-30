import client from './client';

export interface DailyPkHost {
  rank: number;
  userId: string;
  nickname: string;
  avatar: string;
  uid: string;
  level: number;
  gender?: string;
  totalScore: number;
  wins: number;
  battlesCount: number;
  winRate: number;
}

export interface LiveOpponentHost {
  userId?: string;
  hostId: string;
  streamId: string;
  partyRoomId?: string;
  roomType?: 'live' | 'party';
  nickname: string;
  avatar: string;
  level: number;
  uid: string;
  streamTitle?: string;
  title?: string;
  cover?: string;
  viewerCount?: number;
  isOnline?: boolean;
  online?: boolean;
  isLive?: boolean;
}

export type PkModeType = 'single' | 'team_3' | 'team_4';

export interface PkParticipantInfo {
  userId: string;
  streamId?: string;
  roomId?: string;
  roomType?: 'live' | 'party';
  side: 'A' | 'B';
  slotIndex: number;
  nickname: string;
  avatar?: string;
  level?: number;
  agoraChannel?: string;
  agoraToken?: string;
  rtcUid?: number;
  rtcToken?: string;
  isMuted?: boolean;
  isCameraOn?: boolean;
  score?: number;
  type?: 'video' | 'voice';
}

export interface PkPendingInviteeInfo {
  userId: string;
  streamId?: string;
  roomId?: string;
  nickname: string;
  avatar?: string;
  level?: number;
  status: 'pending' | 'accepted' | 'declined' | 'timed_out';
}

export interface PkLobbyState {
  battleId: string | null;
  noOpponentFound?: boolean;
  pkMode?: PkModeType;
  maxParticipants?: number;
  pkChannelName?: string;
  pkViewerToken?: string;
  status?: 'pending' | 'active' | 'ended';
  filledSlots: number;
  totalSlots: number;
  remainingSlots?: number;
  searchingSlots?: number;
  isFull?: boolean;
  participants: PkParticipantInfo[];
  pendingInvitees: PkPendingInviteeInfo[];
}

export interface LivePkBattleState {
  battleId: string;
  pkMode?: PkModeType;
  maxParticipants?: number;
  pkChannelName?: string;
  pkViewerToken?: string;
  filledSlots?: number;
  totalSlots?: number;
  roomType?: 'live' | 'party';
  partyRoomId?: string;
  streamIdA: string;
  streamIdB: string;
  durationSeconds: number | null;
  isUnlimitedTime?: boolean;
  endsAt: string | Date | null;
  scoreA: number;
  scoreB: number;
  participants?: PkParticipantInfo[];
  pendingInvitees?: PkPendingInviteeInfo[];
  hostA: {
    _id: string;
    nickname: string;
    avatar: string;
    level: number;
    uid: string;
  };
  hostB: {
    _id: string;
    nickname: string;
    avatar: string;
    level: number;
    uid: string;
  };
}

export const pkApi = {
  getDailyPkRank: async (): Promise<{
    leaderboard: DailyPkHost[];
    myRankInfo: DailyPkHost | null;
    totalParticipants: number;
  }> => {
    const res = await client.get('/pk/daily-rank');
    return res.data?.data ?? res.data ?? { leaderboard: [], myRankInfo: null, totalParticipants: 0 };
  },

  getLiveOpponents: async (
    streamId?: string,
    roomType?: 'live' | 'party'
  ): Promise<{
    friends: LiveOpponentHost[];
    random: LiveOpponentHost[];
    totalAvailable: number;
  }> => {
    const res = await client.get('/pk/live-opponents', { params: { streamId, roomType } });
    return res.data?.data ?? res.data ?? { friends: [], random: [], totalAvailable: 0 };
  },

  searchHostByUid: async (uid: string): Promise<LiveOpponentHost | null> => {
    const res = await client.get('/pk/search-host', { params: { uid } });
    const data = res.data?.data ?? res.data;
    if (!data) return null;
    return {
      userId: data.userId || data.hostId || data.host?._id || '',
      hostId: data.hostId || data.userId || data.host?._id || '',
      streamId: data.streamId || '',
      nickname: data.nickname || data.host?.nickname || 'Host',
      avatar: data.avatar || data.host?.avatar || '',
      level: data.level || data.host?.level || 1,
      uid: data.uid || data.host?.uid || uid,
      streamTitle: data.streamTitle || data.title || '',
      title: data.title || data.streamTitle || '',
      viewerCount: data.viewerCount || 0,
    };
  },

  inviteLivePk: async (data: {
    inviterStreamId?: string;
    fromStreamId?: string;
    targetHostId?: string;
    toHostId?: string;
    targetStreamId?: string;
    toStreamId?: string;
    durationMinutes?: number;
    durationSeconds?: number | null;
    isUnlimitedTime?: boolean;
    pkMode?: PkModeType;
    maxParticipants?: number;
    roomType?: 'live' | 'party';
    partyRoomId?: string;
    battleId?: string;
  }) => {
    const payload = {
      inviterStreamId: data.inviterStreamId || data.fromStreamId,
      targetHostId: data.targetHostId || data.toHostId,
      targetStreamId: data.targetStreamId || data.toStreamId,
      durationMinutes: data.isUnlimitedTime ? 0 : (data.durationMinutes || (data.durationSeconds ? Math.round(data.durationSeconds / 60) : 3)),
      durationSeconds: data.isUnlimitedTime ? null : (data.durationSeconds ?? undefined),
      isUnlimitedTime: Boolean(data.isUnlimitedTime),
      pkMode: data.pkMode || 'single',
      maxParticipants: data.maxParticipants,
      roomType: data.roomType || 'live',
      partyRoomId: data.partyRoomId,
      battleId: data.battleId,
    };
    const res = await client.post('/pk/live-invite', payload);
    return res.data?.data ?? res.data;
  },

  startTeamMatchmaking: async (data: {
    inviterStreamId?: string;
    durationMinutes?: number;
    durationSeconds?: number | null;
    isUnlimitedTime?: boolean;
    pkMode?: PkModeType;
    maxParticipants?: number;
    roomType?: 'live' | 'party';
    partyRoomId?: string;
    targetHostIds?: string[];
  }): Promise<PkLobbyState> => {
    const res = await client.post('/pk/team-matchmaking', data);
    return res.data?.data ?? res.data;
  },

  sendPlayerPkInvite: async (data: {
    targetUserId: string;
    roomId: string;
    roomType?: 'live' | 'party';
    pkMode?: PkModeType;
    maxParticipants?: number;
    durationMinutes?: number;
    durationSeconds?: number | null;
    isUnlimitedTime?: boolean;
    battleId?: string;
  }) => {
    const res = await client.post('/pk/send-player-invite', data);
    return res.data?.data ?? res.data;
  },

  joinPlayerPk: async (battleId: string, streamId?: string) => {
    const res = await client.post(`/pk/${battleId}/join-player`, { streamId });
    return res.data?.data ?? res.data;
  },

  respondLivePk: async (data: { battleId?: string; pkId?: string; accept: boolean; streamId?: string }) => {
    const battleId = data.battleId || data.pkId;
    const res = await client.post('/pk/live-respond', { battleId, accept: data.accept });
    return res.data?.data ?? res.data;
  },

  addLivePkScore: async (data: {
    battleId?: string;
    pkId?: string;
    targetSide?: 'A' | 'B';
    hostSide?: 'left' | 'right' | 'A' | 'B';
    amount?: number;
    points?: number;
    senderName?: string;
    senderAvatar?: string;
    giftName?: string;
    giftIcon?: string;
  }) => {
    const battleId = data.battleId || data.pkId;
    const targetSide = (data.targetSide || (data.hostSide === 'right' ? 'B' : 'A')) as 'A' | 'B';
    const amount = data.amount || data.points || 10;
    const res = await client.post('/pk/live-score', {
      battleId,
      targetSide,
      amount,
      senderName: data.senderName,
      senderAvatar: data.senderAvatar,
      giftName: data.giftName,
      giftIcon: data.giftIcon,
    });
    return res.data?.data ?? res.data;
  },

  updateWish: async (battleId: string, wish: { name: string; icon?: string; targetCount: number } | null) => {
    const res = await client.put(`/pk/${battleId}/wish`, { wish });
    return res.data?.data ?? res.data;
  },
  updateGuests: async (battleId: string, coGuests: unknown[]) => {
    const res = await client.put(`/pk/${battleId}/guests`, { coGuests });
    return res.data?.data ?? res.data;
  },
  claimReward: async (battleId: string) => {
    const res = await client.post(`/pk/${battleId}/reward/claim`);
    return res.data?.data ?? res.data;
  },
  getLivePkSnapshot: async (battleId: string) => {
    const res = await client.get(`/pk/${battleId}/live-snapshot`);
    return res.data?.data ?? res.data;
  },
  endLivePk: async (battleId: string) => {
    const res = await client.post(`/pk/${battleId}/end`);
    return res.data?.data ?? res.data;
  },
};
