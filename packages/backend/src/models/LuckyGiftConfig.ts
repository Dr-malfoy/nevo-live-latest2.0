import { Schema, model, Document, Types } from 'mongoose';

export interface ILuckyPrizeTier {
  multiplier: number;
  weight: number;
}

export interface ILuckyGiftConfigDocument extends Document {
  scope: 'global' | 'gift';
  giftId?: Types.ObjectId | null;
  enabled: boolean;
  killSwitch: boolean;
  rtpPercent: number;
  minMultiplier: number;
  maxMultiplier: number;
  dropCountMin: number;
  dropCountMax: number;
  bigWinThreshold: number;
  prizeTiers: ILuckyPrizeTier[];
  streakBoostEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export const DEFAULT_LUCKY_PRIZE_TIERS: ILuckyPrizeTier[] = [
  { multiplier: 0, weight: 40 },
  { multiplier: 0.1, weight: 22 },
  { multiplier: 0.25, weight: 16 },
  { multiplier: 0.5, weight: 12 },
  { multiplier: 0.75, weight: 6 },
  { multiplier: 1.0, weight: 4 },
];

const luckyGiftConfigSchema = new Schema<ILuckyGiftConfigDocument>(
  {
    scope: { type: String, enum: ['global', 'gift'], required: true, index: true },
    giftId: { type: Schema.Types.ObjectId, ref: 'Gift', default: null },
    enabled: { type: Boolean, default: true },
    killSwitch: { type: Boolean, default: false },
    rtpPercent: { type: Number, default: 96, min: 1, max: 99 },
    minMultiplier: { type: Number, default: 0.05, min: 0, max: 1 },
    maxMultiplier: { type: Number, default: 1.0, min: 0, max: 1 },
    dropCountMin: { type: Number, default: 1, min: 1, max: 5 },
    dropCountMax: { type: Number, default: 1, min: 1, max: 5 },
    bigWinThreshold: { type: Number, default: 1, min: 0 },
    prizeTiers: {
      type: [
        {
          multiplier: { type: Number, required: true, min: 0, max: 1 },
          weight: { type: Number, required: true, min: 0 },
        },
      ],
      default: () => DEFAULT_LUCKY_PRIZE_TIERS,
    },
    streakBoostEnabled: { type: Boolean, default: true },
  },
  { timestamps: true }
);

luckyGiftConfigSchema.index(
  { scope: 1, giftId: 1 },
  { unique: true, partialFilterExpression: { scope: 'gift', giftId: { $type: 'objectId' } } }
);

export const LuckyGiftConfig = model<ILuckyGiftConfigDocument>('LuckyGiftConfig', luckyGiftConfigSchema);
