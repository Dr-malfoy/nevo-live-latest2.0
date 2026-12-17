import client from './client';
import type { ApiResponse } from '../types';
import type { GlobalFeedMessage, RoomSystemMessage } from '../components/room-overlay/RoomChatPanel';

export interface RoomLevelState {
  level: number;
  xp: number;
  nextLevelXp: number;
  progressPercent: number;
  totalXp: number;
  leveledUp?: boolean;
}

export interface RoomWishState {
  _id: string;
  roomType: 'live' | 'party';
  roomId: string;
  hostId: string;
  giftId: string;
  gift?: {
    _id: string;
    giftId: string;
    name: string;
    icon: string;
    priceDiamonds: number;
  };
  targetCount: number;
  receivedCount: number;
  status: 'active' | 'completed' | 'cleared';
}

export interface TopGifterItem {
  userId: string;
  nickname: string;
  avatar?: string;
  level?: number;
  totalDiamonds: number;
}

export interface RoomOverlayStateResponse {
  roomLevel: RoomLevelState;
  wish: RoomWishState | null;
  topGifters: TopGifterItem[];
  viewers: any[];
  viewerCount: number;
  recentGlobalFeed: GlobalFeedMessage[];
  recentRoomEvents: RoomSystemMessage[];
  recentChat: any[];
}

export const roomOverlayApi = {
  getState: (roomType: 'live' | 'party' | 'pk', roomId: string) =>
    client.get<ApiResponse<RoomOverlayStateResponse>>(`/room-overlay/${roomType}/${roomId}/state`),

  setWish: (roomType: 'live' | 'party', roomId: string, giftId: string, targetCount: number) =>
    client.put<ApiResponse<RoomWishState>>(`/room-overlay/${roomType}/${roomId}/wish`, {
      giftId,
      targetCount,
    }),

  clearWish: (roomType: 'live' | 'party', roomId: string) =>
    client.delete<ApiResponse>(`/room-overlay/${roomType}/${roomId}/wish`),

  getViewers: (roomType: 'live' | 'party' | 'pk', roomId: string, page = 1, limit = 20) =>
    client.get<ApiResponse<{ viewers: any[]; total: number; page: number; limit: number }>>(
      `/room-overlay/${roomType}/${roomId}/viewers`,
      { params: { page, limit } }
    ),
};
