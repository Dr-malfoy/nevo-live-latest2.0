import { Schema, model, Document } from 'mongoose';
import type { GuardianTierKey, GuardianDurationMonths } from '../constants/guardianConfig';

export interface IGuardianDocument extends Document {
  guardianUserId: Schema.Types.ObjectId;
  targetUserId: Schema.Types.ObjectId;
  tier: GuardianTierKey;
  durationMonths: GuardianDurationMonths;
  totalDiamonds: number;
  hostCoins: number;
  agencyCoins: number;
  adminCoins: number;
  status: 'active' | 'expired';
  startedAt: Date;
  expiresAt: Date;
  renewCount: number;
  idempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const guardianSchema = new Schema<IGuardianDocument>(
  {
    guardianUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    targetUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    tier: {
      type: String,
      enum: ['silver', 'gold', 'diamond'],
      required: true,
      index: true,
    },
    durationMonths: {
      type: Number,
      enum: [1, 3, 6, 12],
      required: true,
    },
    totalDiamonds: {
      type: Number,
      required: true,
      min: 0,
    },
    hostCoins: {
      type: Number,
      default: 0,
      min: 0,
    },
    agencyCoins: {
      type: Number,
      default: 0,
      min: 0,
    },
    adminCoins: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ['active', 'expired'],
      default: 'active',
      index: true,
    },
    startedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    renewCount: {
      type: Number,
      default: 0,
    },
    idempotencyKey: {
      type: String,
      sparse: true,
      unique: true,
    },
  },
  { timestamps: true }
);

guardianSchema.index({ guardianUserId: 1, targetUserId: 1, status: 1 });
guardianSchema.index({ targetUserId: 1, status: 1, expiresAt: -1 });

export const Guardian = model<IGuardianDocument>('Guardian', guardianSchema);
