import { Schema, model, Document, Types } from 'mongoose';

export interface IHostWageCycleDocument extends Document {
  userId: Types.ObjectId;
  cycleStart: Date;
  cycleEnd: Date;
  cycleKey: string;
  countedCoins: number;
  createdAt: Date;
  updatedAt: Date;
}

const hostWageCycleSchema = new Schema<IHostWageCycleDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    cycleStart: { type: Date, required: true },
    cycleEnd: { type: Date, required: true },
    cycleKey: { type: String, required: true },
    countedCoins: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

hostWageCycleSchema.index({ userId: 1, cycleStart: 1 }, { unique: true });
hostWageCycleSchema.index({ userId: 1, cycleEnd: -1 });

export const HostWageCycle = model<IHostWageCycleDocument>('HostWageCycle', hostWageCycleSchema);
