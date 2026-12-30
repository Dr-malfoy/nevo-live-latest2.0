import { Schema, model, Document } from 'mongoose';

export type Lucky99Slot = 'watermelon' | '99' | 'plum';

export interface ILucky99RoundHistoryDocument extends Document {
  roundNumber: number;
  winningSlot: Lucky99Slot;
  multiplier: number;
  createdAt: Date;
  updatedAt: Date;
}

const lucky99RoundHistorySchema = new Schema<ILucky99RoundHistoryDocument>(
  {
    roundNumber: { type: Number, required: true, unique: true },
    winningSlot: { type: String, enum: ['watermelon', '99', 'plum'], required: true },
    multiplier: { type: Number, required: true },
  },
  { timestamps: true }
);

lucky99RoundHistorySchema.index({ createdAt: -1 });

export const Lucky99RoundHistory = model<ILucky99RoundHistoryDocument>(
  'Lucky99RoundHistory',
  lucky99RoundHistorySchema
);
