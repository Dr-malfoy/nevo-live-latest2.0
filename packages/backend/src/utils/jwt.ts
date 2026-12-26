import jwt from 'jsonwebtoken';
import { env } from '../config/env';

export interface JwtPayload {
  userId: string;
  uid: string;
  role: 'admin' | 'agent' | 'host' | 'user' | 'diamond_seller';
  isAgent: boolean;
  isAdmin: boolean;
  deviceId?: string;
  iat?: number;
  exp?: number;
}

export const signToken = (payload: JwtPayload): string => {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: '7d' });
};

export const verifyToken = (token: string): JwtPayload => {
  return jwt.verify(token, env.jwtSecret) as JwtPayload;
};
