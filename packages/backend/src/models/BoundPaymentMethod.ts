import { Schema, model, Document } from 'mongoose';

export interface IBoundPaymentMethodDocument extends Document {
  templateId: Schema.Types.ObjectId;
  ownerType: 'official' | 'agent' | 'user';
  ownerId: Schema.Types.ObjectId | null;
  accountNumber: string;
  accountHolderName: string;
  accountType: string;
  instructions: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const boundPaymentMethodSchema = new Schema<IBoundPaymentMethodDocument>(
  {
    templateId: {
      type: Schema.Types.ObjectId,
      ref: 'PaymentMethodTemplate',
      required: true,
      index: true,
    },
    ownerType: {
      type: String,
      enum: ['official', 'agent', 'user'],
      required: true,
      index: true,
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    accountNumber: { type: String, required: true, trim: true },
    accountHolderName: { type: String, default: '', trim: true },
    accountType: { type: String, default: '', trim: true },
    instructions: { type: String, default: '', trim: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

boundPaymentMethodSchema.index({ ownerType: 1, ownerId: 1, isActive: 1 });
boundPaymentMethodSchema.index({ templateId: 1, ownerType: 1, ownerId: 1 });

export const BoundPaymentMethod = model<IBoundPaymentMethodDocument>(
  'BoundPaymentMethod',
  boundPaymentMethodSchema
);
