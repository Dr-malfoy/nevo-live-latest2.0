import { Schema, model, Document, Model } from 'mongoose';

export interface IRevenueSplitConfig {
  hostPercent: number;
  agencyPercent: number;
  platformPercent: number;
  noAgencyFallback: 'platform' | 'host';
}

export interface IRoomLevelThreshold {
  level: number;
  xpRequired: number;
}

export interface IGiftEconomyConfigDocument extends Document {
  key: string;
  revenueSplit: IRevenueSplitConfig;
  quantityPresets: number[];
  maxComboBurst: number;
  roomLevel: {
    resetMode: 'never' | 'daily' | 'per_session';
    thresholds: IRoomLevelThreshold[];
  };
  globalFeed: {
    enabled: boolean;
    luckyGiftWinThreshold: number;
    luckySpinWinThreshold: number;
    gameWinThreshold: number;
    hostOnFireEnabled: boolean;
    throttleMs: number;
  };
  updatedAt: Date;
}

interface IGiftEconomyConfigModel extends Model<IGiftEconomyConfigDocument> {
  getConfig(): Promise<IGiftEconomyConfigDocument>;
}

export function buildDefaultRoomLevelThresholds(): IRoomLevelThreshold[] {
  const thresholds: IRoomLevelThreshold[] = [];
  for (let lvl = 1; lvl <= 50; lvl++) {
    // Smooth curve: Lv 1 starts at 0 XP, Lv 2 needs 1,000 XP, scaling polynomially
    const xpRequired = lvl === 1 ? 0 : Math.round(1000 * Math.pow(lvl - 1, 1.8));
    thresholds.push({ level: lvl, xpRequired });
  }
  return thresholds;
}

const giftEconomyConfigSchema = new Schema<IGiftEconomyConfigDocument>(
  {
    key: { type: String, required: true, unique: true, default: 'default' },
    revenueSplit: {
      hostPercent: { type: Number, default: 70, min: 0, max: 100 },
      agencyPercent: { type: Number, default: 20, min: 0, max: 100 },
      platformPercent: { type: Number, default: 10, min: 0, max: 100 },
      noAgencyFallback: { type: String, enum: ['platform', 'host'], default: 'platform' },
    },
    quantityPresets: { type: [Number], default: [1, 10, 55, 99] },
    maxComboBurst: { type: Number, default: 50, min: 1, max: 200 },
    roomLevel: {
      resetMode: { type: String, enum: ['never', 'daily', 'per_session'], default: 'never' },
      thresholds: {
        type: [
          {
            level: { type: Number, required: true },
            xpRequired: { type: Number, required: true },
          },
        ],
        default: buildDefaultRoomLevelThresholds,
      },
    },
    globalFeed: {
      enabled: { type: Boolean, default: true },
      luckyGiftWinThreshold: { type: Number, default: 1, min: 0 },
      luckySpinWinThreshold: { type: Number, default: 500, min: 0 },
      gameWinThreshold: { type: Number, default: 1000, min: 0 },
      hostOnFireEnabled: { type: Boolean, default: true },
      throttleMs: { type: Number, default: 1200, min: 0 },
    },
  },
  { timestamps: true }
);

giftEconomyConfigSchema.statics.getConfig = async function (): Promise<IGiftEconomyConfigDocument> {
  let doc = await this.findOne({ key: 'default' });
  if (!doc) {
    doc = await this.create({ key: 'default' });
  }
  return doc;
};

export const GiftEconomyConfig = model<IGiftEconomyConfigDocument, IGiftEconomyConfigModel>(
  'GiftEconomyConfig',
  giftEconomyConfigSchema
);
