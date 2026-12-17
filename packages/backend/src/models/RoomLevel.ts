import { Schema, model, Document, Types } from 'mongoose';

export interface IRoomLevelDocument extends Document {
  ownerId: Types.ObjectId;
  sessionKey: string;
  level: number;
  xp: number;
  totalXp: number;
  createdAt: Date;
  updatedAt: Date;
}

const roomLevelSchema = new Schema<IRoomLevelDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    sessionKey: { type: String, required: true, default: 'lifetime' },
    level: { type: Number, default: 1, min: 1 },
    xp: { type: Number, default: 0, min: 0 },
    totalXp: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

roomLevelSchema.index({ ownerId: 1, sessionKey: 1 }, { unique: true });

export const RoomLevel = model<IRoomLevelDocument>('RoomLevel', roomLevelSchema);
