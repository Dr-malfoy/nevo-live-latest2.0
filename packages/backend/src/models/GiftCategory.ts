import { Schema, model, Document } from 'mongoose';

export interface IGiftCategoryDocument extends Document {
  slug: string;
  name: string;
  icon?: string;
  bannerText?: string;
  isLuckyCategory: boolean;
  isSystem: boolean;
  sortOrder: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const giftCategorySchema = new Schema<IGiftCategoryDocument>(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    name: { type: String, required: true, trim: true },
    icon: { type: String, default: '' },
    bannerText: { type: String, default: '' },
    isLuckyCategory: { type: Boolean, default: false },
    isSystem: { type: Boolean, default: false },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

giftCategorySchema.index({ isActive: 1, sortOrder: 1 });

export const GiftCategory = model<IGiftCategoryDocument>('GiftCategory', giftCategorySchema);
