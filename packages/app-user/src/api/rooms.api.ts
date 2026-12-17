import client from './client';
import type { ApiResponse, Room } from '../types';

export const roomsApi = {
  list: (page = 1) =>
    client.get<ApiResponse<Room[]>>('/rooms', { params: { page } }),

  get: (id: string) =>
    client.get<ApiResponse<Room>>(`/rooms/${id}`),

  create: (data: {
    name: string;
    description?: string;
    seatCount?: number;
    layout?: '4' | '9' | 'featured' | '16';
    mode?: 'video' | 'voice';
    cover?: string;
    category?: string;
    isPrivate?: boolean;
    password?: string;
  }) =>
    client.post<ApiResponse<Room>>('/rooms', data),

  join: (id: string, seatIndex?: number) =>
    client.post<ApiResponse<Room>>(`/rooms/${id}/join`, { seatIndex }),

  leave: (id: string) =>
    client.post(`/rooms/${id}/leave`),
};
