import { Schema, model, Document, Types } from 'mongoose';

export interface IRoomWishDocument extends Document {
  roomType: 'live' | 'party';
  roomId: string;
  hostId: Types.ObjectId;
  giftId: Types.ObjectId;
  targetCount: number;
  receivedCount: number;
  status: 'active' | 'completed' | 'cleared';
  createdAt: Date;
  updatedAt: Date;
}

const roomWishSchema = new Schema<IRoomWishDocument>(
  {
    roomType: { type: String, enum: ['live', 'party'], required: true },
    roomId: { type: String, required: true },
    hostId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    giftId: { type: Schema.Types.ObjectId, ref: 'Gift', required: true },
    targetCount: { type: Number, required: true, min: 1 },
    receivedCount: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['active', 'completed', 'cleared'], default: 'active' },
  },
  { timestamps: true }
);

roomWishSchema.index({ roomType: 1, roomId: 1, status: 1 });

export const RoomWish = model<IRoomWishDocument>('RoomWish', roomWishSchema);
