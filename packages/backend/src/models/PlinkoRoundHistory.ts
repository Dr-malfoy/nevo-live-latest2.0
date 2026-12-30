import { Schema, model, Document } from 'mongoose';

export interface IPlinkoRoundHistoryDocument extends Document {
  userId: Schema.Types.ObjectId;
  username: string;
  avatar?: string;
  betAmount: number;
  multiplier: number;
  winAmount: number;
  createdAt: Date;
  updatedAt: Date;
}

const plinkoRoundHistorySchema = new Schema<IPlinkoRoundHistoryDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    username: { type: String, required: true },
    avatar: { type: String },
    betAmount: { type: Number, required: true },
    multiplier: { type: Number, required: true },
    winAmount: { type: Number, required: true },
  },
  { timestamps: true }
);

plinkoRoundHistorySchema.index({ createdAt: -1 });

export const PlinkoRoundHistory = model<IPlinkoRoundHistoryDocument>(
  'PlinkoRoundHistory',
  plinkoRoundHistorySchema
);
