import { Request, Response, NextFunction } from 'express';
import { verifyToken, JwtPayload } from '../utils/jwt';
import { sendError } from '../utils/response';
import { User } from '../models';

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}

import { referralService } from '../services/referral.service';

/**
 * Presence tracking for the online/offline dot (requirement #3)
 * and Day 2 login check for referral verification.
 */
const PRESENCE_THROTTLE_MS = 60_000;
const PRESENCE_MAP_MAX = 10_000;
const lastTouched = new Map<string, number>();

function touchPresence(userId: string, deviceId?: string): void {
  const now = Date.now();
  const previous = lastTouched.get(userId);
  if (previous && now - previous < PRESENCE_THROTTLE_MS) return;

  if (lastTouched.size >= PRESENCE_MAP_MAX) lastTouched.clear();
  lastTouched.set(userId, now);

  // Fire-and-forget — presence must never delay or fail a request.
  User.updateOne({ _id: userId }, { $set: { lastActiveAt: new Date(now) } }).catch(() => {});
  referralService.onUserLogin(userId, deviceId).catch(() => {});
}

export const authenticate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    sendError(res, 'Authentication required', 401);
    return;
  }

  const token = authHeader.split(' ')[1];

  let decoded: JwtPayload;
  try {
    decoded = verifyToken(token);
  } catch (error) {
    sendError(res, 'Invalid or expired token', 401);
    return;
  }

  try {
    const account = await User.findById(decoded.userId)
      .select('isBanned isDeleted tokenValidAfter revokedDeviceSessions')
      .lean();

    if (!account || (account as any).isDeleted) {
      sendError(res, 'Account no longer exists', 401);
      return;
    }

    if (account.isBanned) {
      sendError(res, 'Account is banned', 403);
      return;
    }

    const validAfter = (account as any).tokenValidAfter;
    if (validAfter && decoded.iat && decoded.iat * 1000 < new Date(validAfter).getTime() - 1000) {
      sendError(res, 'Session expired. Please log in again.', 401);
      return;
    }

    const tokenDeviceId = decoded.deviceId || (req.headers['x-device-id'] as string | undefined);
    const revokedList = (account as any).revokedDeviceSessions as
      | { deviceId: string; revokedAt: Date }[]
      | undefined;
    if (tokenDeviceId && Array.isArray(revokedList) && decoded.iat) {
      const revokedEntry = revokedList.find((r) => r.deviceId === tokenDeviceId);
      if (revokedEntry && decoded.iat * 1000 < new Date(revokedEntry.revokedAt).getTime() - 1000) {
        sendError(res, 'This device session has been logged out.', 401);
        return;
      }
    }
  } catch (dbErr) {
    next(dbErr);
    return;
  }

  req.user = decoded;
  const deviceId = (req.headers['x-device-id'] || '') as string;
  touchPresence(decoded.userId, deviceId);
  next();
};

export const optionalAuth = (req: Request, res: Response, next: NextFunction): void => {
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      req.user = verifyToken(token);
      touchPresence(req.user.userId);
    } catch {
      // Silently ignore invalid tokens for optional auth
    }
  }

  next();
};
