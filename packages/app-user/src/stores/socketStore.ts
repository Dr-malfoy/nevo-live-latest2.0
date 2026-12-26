import { create } from 'zustand';
import { io, Socket } from 'socket.io-client';
import { Capacitor } from '@capacitor/core';
import { clearActiveAuthStorage, getDeviceId } from '../api/client';
import { useAuthStore } from './authStore';

const isNative = Capacitor.isNativePlatform();
const isLocalWeb =
  !isNative &&
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

const SOCKET_URL = isLocalWeb
  ? window.location.origin
  : (import.meta.env.VITE_SOCKET_URL || 'https://navolive-app.onrender.com');

interface SocketState {
  socket: Socket | null;
  connected: boolean;
  currentToken: string | null;
  connect: (token: string) => void;
  disconnect: () => void;
  joinRoom: (room: string, data?: any) => void;
  leaveRoom: (room: string) => void;
  joinCallRoom: (callId: string) => void;
  leaveCallRoom: (callId: string) => void;
  joinMatch: (type: string, gender?: 'male' | 'female' | 'all', ack?: (res: any) => void) => void;
  leaveMatch: () => void;
}

export const useSocketStore = create<SocketState>((set, get) => ({
  socket: null,
  connected: false,
  currentToken: null,

  connect: (token) => {
    const existing = get().socket;
    if (existing?.connected && get().currentToken === token) return;
    if (existing) {
      try {
        existing.disconnect();
      } catch {}
    }

    const socket = io(SOCKET_URL, {
      auth: { token, deviceId: getDeviceId() },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
    });

    socket.on('connect', () => set({ connected: true }));
    socket.on('disconnect', () => set({ connected: false }));
    const handleForceLogout = () => {
      try {
        socket.disconnect();
      } catch {}
      set({ socket: null, connected: false, currentToken: null });
      if (typeof window !== 'undefined') {
        clearActiveAuthStorage();
        if (window.location.pathname !== '/login' && window.location.pathname !== '/register') {
          window.location.href = '/login';
        }
      }
    };
    socket.on('account:banned', handleForceLogout);
    socket.on('account:deleted', handleForceLogout);
    socket.on('account:session-revoked', handleForceLogout);
    socket.on('force_logout', handleForceLogout);
    socket.on('security:force_logout', (payload?: { targetDeviceId?: string; deviceId?: string }) => {
      const targetId = payload?.targetDeviceId || payload?.deviceId;
      if (!targetId || targetId === getDeviceId()) {
        handleForceLogout();
      }
    });
    socket.on('balance:update', (payload: { diamonds?: number; coins?: number }) => {
      if (!payload || typeof payload !== 'object') return;
      const patch: { diamonds?: number; coins?: number } = {};
      if (typeof payload.diamonds === 'number' && Number.isFinite(payload.diamonds)) {
        patch.diamonds = payload.diamonds;
      }
      if (typeof payload.coins === 'number' && Number.isFinite(payload.coins)) {
        patch.coins = payload.coins;
      }
      if (Object.keys(patch).length > 0) {
        useAuthStore.getState().updateUser(patch);
      }
    });

    set({ socket, currentToken: token });
  },

  disconnect: () => {
    const { socket } = get();
    if (socket) {
      socket.disconnect();
      set({ socket: null, connected: false, currentToken: null });
    }
  },

  joinRoom: (room, data) => {
    // room is "stream:<id>" (or "room:<id>") — emit the FIXED "<kind>:join"
    // event the backend registers, with the payload as-is.
    const kind = room.split(':')[0];
    get().socket?.emit(`${kind}:join`, data);
  },

  leaveRoom: (room) => {
    const [kind, id] = room.split(':');
    // Backend expects { streamId } for stream rooms and { roomId } for room rooms
    get().socket?.emit(`${kind}:leave`, { [kind === 'stream' ? 'streamId' : 'roomId']: id });
  },

  joinCallRoom: (callId) => {
    get().socket?.emit('call:join-room', { callId });
  },

  leaveCallRoom: (callId) => {
    get().socket?.emit('call:leave-room', { callId });
  },

  joinMatch: (type, gender = 'all', ack) => {
    get().socket?.emit('match:join', { type, gender }, ack);
  },

  leaveMatch: () => {
    get().socket?.emit('match:leave');
  },
}));
