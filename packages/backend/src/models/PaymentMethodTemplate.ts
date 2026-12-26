import { Schema, model, Document } from 'mongoose';

export interface IPaymentMethodTemplateDocument extends Document {
  name: string;
  logoUrl: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const paymentMethodTemplateSchema = new Schema<IPaymentMethodTemplateDocument>(
  {
    name: { type: String, required: true, trim: true, unique: true },
    logoUrl: { type: String, default: '' },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

export const PaymentMethodTemplate = model<IPaymentMethodTemplateDocument>(
  'PaymentMethodTemplate',
  paymentMethodTemplateSchema
);
