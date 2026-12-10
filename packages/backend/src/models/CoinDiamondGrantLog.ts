import { Schema, model, Document } from 'mongoose';

export type GrantSource =
  | 'direct_transfer'
  | 'order_confirm'
  | 'agent_order_confirm'
  | 'host_bonus';

export type GrantAction = 'give' | 'deduct';

export interface ICoinDiamondGrantLogDocument extends Document {
  adminId?: Schema.Types.ObjectId;
  adminName: string;
  adminEmail: string;
  receiverId: Schema.Types.ObjectId;
  receiverUid: string;
  receiverName: string;
  action?: GrantAction;
  currency: 'diamond' | 'coin';
  amount: number;
  reason?: string;
  source: GrantSource;
  referenceId?: string;
  idempotencyKey?: string;
  balanceBefore?: number;
  balanceAfter?: number;
  ip?: string;
  createdAt: Date;
}

const coinDiamondGrantLogSchema = new Schema<ICoinDiamondGrantLogDocument>(
  {
    adminId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    adminName: { type: String, default: 'Admin', trim: true },
    adminEmail: { type: String, default: '', trim: true, lowercase: true },
    receiverId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    receiverUid: { type: String, default: '', index: true },
    receiverName: { type: String, default: '', trim: true },
    action: { type: String, enum: ['give', 'deduct'], default: 'give', index: true },
    currency: { type: String, enum: ['diamond', 'coin'], required: true, index: true },
    amount: { type: Number, required: true, min: 1 },
    reason: { type: String, default: '', trim: true, maxlength: 500 },
    source: {
      type: String,
      enum: ['direct_transfer', 'order_confirm', 'agent_order_confirm', 'host_bonus'],
      default: 'direct_transfer',
      index: true,
    },
    referenceId: { type: String, default: '' },
    idempotencyKey: { type: String, trim: true },
    balanceBefore: { type: Number },
    balanceAfter: { type: Number },
    ip: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

coinDiamondGrantLogSchema.index({ createdAt: -1 });
coinDiamondGrantLogSchema.index({ adminId: 1, createdAt: -1 });
coinDiamondGrantLogSchema.index({ receiverId: 1, createdAt: -1 });
coinDiamondGrantLogSchema.index({ currency: 1, createdAt: -1 });
coinDiamondGrantLogSchema.index({ source: 1, createdAt: -1 });
coinDiamondGrantLogSchema.index({ action: 1, createdAt: -1 });
coinDiamondGrantLogSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });

export const CoinDiamondGrantLog = model<ICoinDiamondGrantLogDocument>(
  'CoinDiamondGrantLog',
  coinDiamondGrantLogSchema
);
