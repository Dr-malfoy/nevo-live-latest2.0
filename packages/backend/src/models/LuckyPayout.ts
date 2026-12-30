import { Schema, model, Document, Types } from 'mongoose';

export interface ILuckyPayoutDocument extends Document {
  idempotencyKey: string;
  giftTransactionId?: Types.ObjectId;
  senderId: Types.ObjectId;
  receiverId: Types.ObjectId;
  giftId: Types.ObjectId;
  roomType?: 'live' | 'party' | 'pk' | 'other';
  roomId?: string;
  quantity: number;
  wagerAmount: number;
  drops: number[];
  totalPayout: number;
  payoutCurrency: 'coin' | 'diamond';
  targetRtpPercent: number;
  isBigWin: boolean;
  dateKey: string;
  createdAt: Date;
}

const luckyPayoutSchema = new Schema<ILuckyPayoutDocument>(
  {
    idempotencyKey: { type: String, required: true, unique: true, index: true },
    giftTransactionId: { type: Schema.Types.ObjectId, ref: 'Transaction' },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    receiverId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    giftId: { type: Schema.Types.ObjectId, ref: 'Gift', required: true, index: true },
    roomType: { type: String, enum: ['live', 'party', 'pk', 'other'] },
    roomId: { type: String },
    quantity: { type: Number, required: true, min: 1 },
    wagerAmount: { type: Number, required: true, min: 1 },
    drops: { type: [Number], default: [] },
    totalPayout: { type: Number, required: true, min: 0 },
    payoutCurrency: { type: String, enum: ['coin', 'diamond'], default: 'diamond' },
    targetRtpPercent: { type: Number, required: true },
    isBigWin: { type: Boolean, default: false },
    dateKey: { type: String, required: true, index: true },
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);

luckyPayoutSchema.index({ dateKey: 1, giftId: 1 });
luckyPayoutSchema.index({ giftId: 1, createdAt: -1 });
luckyPayoutSchema.index({ senderId: 1, createdAt: -1 });

export const LuckyPayout = model<ILuckyPayoutDocument>('LuckyPayout', luckyPayoutSchema);
