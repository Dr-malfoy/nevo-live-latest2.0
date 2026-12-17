import { Request, Response, NextFunction } from 'express';
import { sendError } from '../utils/response';

const requestCounts = new Map<string, { count: number; resetTime: number }>();

export const rateLimiter = (maxRequests: number = 600, windowMs: number = 60000) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    // Bypass in local development or test mode to avoid blocking client apps
    if (process.env.NODE_ENV !== 'production') {
      next();
      return;
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const record = requestCounts.get(ip);

    if (!record || now > record.resetTime) {
      requestCounts.set(ip, { count: 1, resetTime: now + windowMs });
      next();
      return;
    }

    if (record.count >= maxRequests) {
      sendError(res, 'Too many requests, please try again later', 429);
      return;
    }

    record.count++;
    next();
  };
};

// Dedicated login rate limiter (brute-force protection for /api/auth/login)
const loginAttempts = new Map<string, { count: number; resetTime: number }>();

export const loginRateLimiter = (maxAttempts: number = 30, windowMs: number = 15 * 60 * 1000) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (process.env.NODE_ENV === 'test') {
      next();
      return;
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const identifier = String(req.body?.email || req.body?.phone || req.body?.identifier || '')
      .trim()
      .toLowerCase();
    const key = `${ip}:${identifier}`;
    const now = Date.now();
    const record = loginAttempts.get(key);

    if (!record || now > record.resetTime) {
      loginAttempts.set(key, { count: 1, resetTime: now + windowMs });
      next();
      return;
    }

    if (record.count >= maxAttempts) {
      sendError(res, 'Too many login attempts. Please try again later.', 429);
      return;
    }

    record.count++;
    next();
  };
};

// Dedicated rate limiter for sensitive admin user actions (password reset, reveal contact, reset link)
const adminSensitiveAttempts = new Map<string, { count: number; resetTime: number }>();

export const adminSensitiveRateLimiter = (
  actionKey: string,
  maxAttempts: number = 15,
  windowMs: number = 15 * 60 * 1000
) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (process.env.NODE_ENV === 'test') {
      next();
      return;
    }

    const actor = req.user?.userId || req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${actionKey}:${actor}`;
    const now = Date.now();
    const record = adminSensitiveAttempts.get(key);

    if (!record || now > record.resetTime) {
      adminSensitiveAttempts.set(key, { count: 1, resetTime: now + windowMs });
      next();
      return;
    }

    if (record.count >= maxAttempts) {
      sendError(res, 'Too many sensitive requests. Please wait a few minutes and try again.', 429);
      return;
    }

    record.count++;
    next();
  };
};

// Per-user gift send rate limiter (protects against abusive flooding while allowing rapid combos)
const giftSendAttempts = new Map<string, { count: number; resetTime: number }>();

export const giftSendLimiter = (maxRequests: number = 60, windowMs: number = 10000) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (process.env.NODE_ENV === 'test') {
      next();
      return;
    }
    const actor = req.user?.userId || req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const record = giftSendAttempts.get(actor);
    if (!record || now > record.resetTime) {
      giftSendAttempts.set(actor, { count: 1, resetTime: now + windowMs });
      next();
      return;
    }
    if (record.count >= maxRequests) {
      sendError(res, 'Sending gifts too fast. Please pause briefly.', 429);
      return;
    }
    record.count++;
    next();
  };
};

// Cleanup old entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, value] of requestCounts.entries()) {
    if (now > value.resetTime) {
      requestCounts.delete(key);
    }
  }
  for (const [key, value] of loginAttempts.entries()) {
    if (now > value.resetTime) {
      loginAttempts.delete(key);
    }
  }
  for (const [key, value] of adminSensitiveAttempts.entries()) {
    if (now > value.resetTime) {
      adminSensitiveAttempts.delete(key);
    }
  }
  for (const [key, value] of giftSendAttempts.entries()) {
    if (now > value.resetTime) {
      giftSendAttempts.delete(key);
    }
  }
}, 300000);
