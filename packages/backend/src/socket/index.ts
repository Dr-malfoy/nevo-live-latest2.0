import { Server as HTTPServer } from 'http';
import { Server } from 'socket.io';
import { env } from '../config/env';
import { verifyToken } from '../utils/jwt';
import { User } from '../models';
import { registerStreamHandlers, cleanupStreamUser } from './streamHandlers';
import { registerRoomHandlers, broadcastViewerCount } from './roomHandlers';
import { registerChatHandlers } from './chatHandlers';
import { registerCallHandlers } from './callHandlers';
import { registerMatchHandlers } from './matchHandlers';
import { registerTeenPattiHandlers, registerTeenPattiSocket } from './teenpattiHandlers';
import { registerRouletteHandlers, registerRouletteSocket } from './rouletteHandlers';
import { registerAviatorHandlers, registerAviatorSocket } from './aviatorHandlers';
import { streamService } from '../services/stream.service';
import { matchService } from '../services/match.service';

let io: Server;


const clintURLs: (string | RegExp)[] = [
  "capacitor://localhost",
  "http://localhost",
  "https://localhost",
  "https://navolive-app.onrender.com",
  "https://navolive-app-user-jq5o.onrender.com",
  "https://navolive-app-admin.onrender.com",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  /^http:\/\/localhost:\d+$/,
  /^http:\/\/127\.0\.0\.1:\d+$/,
  /^https:\/\/.*\.onrender\.com$/,
];

export const initSocket = (httpServer: HTTPServer): Server => {
  io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const allowed = clintURLs.some((pattern) =>
          typeof pattern === 'string' ? pattern === origin : pattern.test(origin)
        );
        if (
          allowed ||
          origin.startsWith('capacitor://') ||
          origin.startsWith('http://localhost') ||
          origin.startsWith('https://localhost') ||
          origin.endsWith('.onrender.com') ||
          process.env.NODE_ENV !== 'production'
        ) {
          callback(null, true);
        } else {
          callback(new Error('Not allowed by CORS'));
        }
      },
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth.token;
    if (!token) {
      return next(new Error('Authentication required'));
    }
    try {
      const decoded = verifyToken(token);
      const account = await User.findById(decoded.userId)
        .select('isBanned isDeleted tokenValidAfter revokedDeviceSessions')
        .lean();

      if (!account || (account as any).isDeleted) {
        return next(new Error('Account no longer exists'));
      }
      if (account.isBanned) {
        return next(new Error('Account is banned'));
      }
      const validAfter = (account as any).tokenValidAfter;
      if (validAfter && decoded.iat && decoded.iat * 1000 < new Date(validAfter).getTime() - 1000) {
        return next(new Error('Session expired'));
      }

      const socketDeviceId = String(
        decoded.deviceId || socket.handshake.auth?.deviceId || ''
      ).trim();
      const revokedList = (account as any).revokedDeviceSessions as
        | { deviceId: string; revokedAt: Date }[]
        | undefined;
      if (socketDeviceId && Array.isArray(revokedList) && decoded.iat) {
        const revokedEntry = revokedList.find((r) => r.deviceId === socketDeviceId);
        if (revokedEntry && decoded.iat * 1000 < new Date(revokedEntry.revokedAt).getTime() - 1000) {
          return next(new Error('Device session logged out'));
        }
      }

      socket.data.user = decoded;
      socket.data.deviceId = socketDeviceId;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`Socket connected: ${socket.data.user?.uid || 'anonymous'}`);

    // Join global feed room for app-wide "All" tab announcements
    socket.join('global:feed');

    // Join per-user room for notifications & broadcast live online status
    if (socket.data.user?.userId) {
      const uidStr = String(socket.data.user.userId);
      const wasAlreadyOnline = isUserSocketOnline(uidStr);
      socket.join(`user:${uidStr}`);
      socket.join(uidStr);
      if (socket.data.deviceId) {
        socket.join(`device:${uidStr}:${socket.data.deviceId}`);
      }
      if (!wasAlreadyOnline) {
        User.updateOne(
          { _id: uidStr },
          { $set: { online: true, isOnline: true, lastActiveAt: new Date() } }
        ).catch(() => {});
        io.emit('user:status_changed', { userId: uidStr, isOnline: true, online: true });
      }
    }

    registerStreamHandlers(socket);
    registerRoomHandlers(socket);
    registerChatHandlers(socket);
    registerCallHandlers(socket);
    registerMatchHandlers(socket);
    registerTeenPattiSocket(socket);
    registerRouletteSocket(socket);
    registerAviatorSocket(socket);

    socket.on('disconnecting', () => {
      console.log(`Socket disconnecting: ${socket.data.user?.uid || 'anonymous'}`);
      const userId = socket.data.user?.userId;

      // If host disconnects during active PK battle, wait briefly for reconnect before forfeiting
      if (userId) {
        setTimeout(() => {
          const activeSockets = io.sockets.adapter.rooms.get(`user:${userId}`)?.size || 0;
          if (activeSockets > 0) return;
          import('../models/PkBattle').then(({ PkBattle }) => {
            return PkBattle.findOne({
              status: 'active',
              $or: [{ teamA: userId }, { teamB: userId }],
            }).then((activePk) => {
              if (!activePk) return;
              // In 3P/4P Team PK, avoid killing the entire battle if other hosts are still live unless fewer than 2 remain
              return import('../services/pk.service').then(({ pkService }) => {
                return pkService.endLivePk(activePk._id.toString(), userId);
              });
            });
          }).catch(() => {});
        }, 5000);
      }
      for (const room of socket.rooms) {
        if (room.startsWith('stream:')) {
          const streamId = room.slice('stream:'.length);
          if (userId && streamId) {
            cleanupStreamUser(streamId, userId);
            streamService.leaveStream(streamId, userId).then(async () => {
              const currentStream = await import('../models').then(m => m.LiveStream.findById(streamId).select('viewerCount').lean());
              const count = Math.max(0, currentStream?.viewerCount ?? 0);
              socket.to(room).emit('stream:viewer-count', { count });
              socket.to(room).emit('stream:viewer-left', { userId, viewerCount: count });
            }).catch(() => {});
          }
        } else if (room.startsWith('room:')) {
          const roomId = room.slice('room:'.length);
          // Small timeout ensures the socket is removed from room before we fetch sockets
          setTimeout(() => {
            broadcastViewerCount(roomId).catch(() => {});
          }, 100);
        }
      }
    });

    socket.on('disconnect', () => {
      const uidStr = socket.data.user?.userId ? String(socket.data.user.userId) : '';
      if (!uidStr) return;
      // Only mark offline & broadcast when the user's last active socket has disconnected
      if (!isUserSocketOnline(uidStr)) {
        User.updateOne(
          { _id: uidStr },
          { $set: { online: false, isOnline: false, lastActiveAt: new Date() } }
        ).catch(() => {});
        io.emit('user:status_changed', { userId: uidStr, isOnline: false, online: false });
      }
    });
  });

  registerTeenPattiHandlers(io);
  registerRouletteHandlers(io);
  registerAviatorHandlers(io);

  // Start background 1:1 matchmaking queue processor
  matchService.start();

  return io;
};


export const getIO = (): Server => {
  if (!io) throw new Error('Socket.io not initialized');
  return io;
};

/** Live Socket.IO presence check — true only if the user has >= 1 active connected socket */
export const isUserSocketOnline = (userId: string): boolean => {
  if (!io || !userId) return false;
  const uidStr = String(userId).trim();
  if (!uidStr) return false;
  const directRoom = io.sockets.adapter.rooms.get(uidStr);
  const prefixedRoom = io.sockets.adapter.rooms.get(`user:${uidStr}`);
  return Boolean((directRoom && directRoom.size > 0) || (prefixedRoom && prefixedRoom.size > 0));
};
