import { Schema, model, Document, Types } from 'mongoose';

export interface IHostWageClaimEntry {
  hourIndex: number;
  rate: number;
  tierThreshold: number;
  claimedAt: Date;
  transactionId?: Types.ObjectId;
}

export interface IHostWageDailyDocument extends Document {
  userId: Types.ObjectId;
  date: string; // 'YYYY-MM-DD' in Asia/Dhaka
  cycleId: Types.ObjectId;
  liveMinutes: number;
  claimedHours: number;
  rewardEarned: number;
  claims: IHostWageClaimEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const hostWageClaimEntrySchema = new Schema<IHostWageClaimEntry>(
  {
    hourIndex: { type: Number, required: true },
    rate: { type: Number, required: true },
    tierThreshold: { type: Number, required: true },
    claimedAt: { type: Date, default: Date.now },
    transactionId: { type: Schema.Types.ObjectId, ref: 'Transaction' },
  },
  { _id: false }
);

const hostWageDailySchema = new Schema<IHostWageDailyDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    date: { type: String, required: true },
    cycleId: { type: Schema.Types.ObjectId, ref: 'HostWageCycle', required: true, index: true },
    liveMinutes: { type: Number, default: 0, min: 0 },
    claimedHours: { type: Number, default: 0, min: 0 },
    rewardEarned: { type: Number, default: 0, min: 0 },
    claims: { type: [hostWageClaimEntrySchema], default: [] },
  },
  { timestamps: true }
);

// One daily progress document per user per Bangladesh day
hostWageDailySchema.index({ userId: 1, date: 1 }, { unique: true });

export const HostWageDaily = model<IHostWageDailyDocument>('HostWageDaily', hostWageDailySchema);
