import { z } from 'zod';

export const updateProfileSchema = z.object({
  nickname: z.string().min(2).max(30).optional(),
  avatar: z.string().optional(),
  cover: z.string().optional(),
  gender: z.enum(['male', 'female', 'other', 'unspecified']).optional(),
  /** ISO date string; empty string clears it. */
  birthday: z.string().datetime().or(z.string().date()).or(z.literal('')).optional(),
  bio: z.string().max(200).optional(),
  tags: z.array(z.string().min(1).max(20)).max(10).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(6),
  newPassword: z.string().min(6),
});
