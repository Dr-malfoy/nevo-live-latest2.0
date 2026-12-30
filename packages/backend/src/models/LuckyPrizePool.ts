import { Schema, model, Document } from 'mongoose';

export interface ILuckyPrizePoolDocument extends Document {
  key: string;
  balance: number;
  totalWagered: number;
  totalContributed: number;
  totalPaidOut: number;
  jackpotCount: number;
  updatedAt: Date;
}

const luckyPrizePoolSchema = new Schema<ILuckyPrizePoolDocument>(
  {
    key: { type: String, required: true, unique: true, default: 'global' },
    balance: { type: Number, default: 0, min: 0 },
    totalWagered: { type: Number, default: 0, min: 0 },
    totalContributed: { type: Number, default: 0, min: 0 },
    totalPaidOut: { type: Number, default: 0, min: 0 },
    jackpotCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

export const LuckyPrizePool = model<ILuckyPrizePoolDocument>('LuckyPrizePool', luckyPrizePoolSchema);
