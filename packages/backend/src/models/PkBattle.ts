import { Schema, model, Document } from 'mongoose';

/**
 * Party-room PK battle (BACKEND-GUIDE.md Ãƒâ€šÃ‚Â§4.9 ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â #19).
 *
 * Score = gift value received during the battle window, settled server-side on
 * `endsAt` so a losing client can never decide the result.
 */
export interface IPkBattleDocument extends Document {
  type: 'friend' | 'random' | 'team';
  roomId?: Schema.Types.ObjectId;
  streamIdA?: Schema.Types.ObjectId;
  streamIdB?: Schema.Types.ObjectId;
  teamA: Schema.Types.ObjectId[];
  teamB: Schema.Types.ObjectId[];
  scoreA: number;
  scoreB: number;
  durationSeconds?: number;
  startedAt: Date;
  endsAt: Date;
  status: 'pending' | 'active' | 'ended';
  winnerSide?: 'A' | 'B' | 'draw' | null;
  forfeitedBy?: Schema.Types.ObjectId | null;
  bonusPoints?: number;
  wish?: { name: string; icon?: string; targetCount: number; receivedCount: number; status: 'active' | 'completed' | 'cleared' };
  topGifters?: { userId: Schema.Types.ObjectId; nickname: string; avatar?: string; amount: number }[];
  coGuests?: { userId: Schema.Types.ObjectId; nickname: string; avatar?: string; muted: boolean }[];
  rewardEndsAt?: Date | null;
  rewardClaimedBy?: Schema.Types.ObjectId[];
  settledAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const pkBattleSchema = new Schema<IPkBattleDocument>(
  {
    type: { type: String, enum: ['friend', 'random', 'team'], required: true },
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', index: true },
    streamIdA: { type: Schema.Types.ObjectId, ref: 'LiveStream', index: true },
    streamIdB: { type: Schema.Types.ObjectId, ref: 'LiveStream', index: true },
    teamA: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    teamB: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    scoreA: { type: Number, default: 0 },
    scoreB: { type: Number, default: 0 },
    durationSeconds: { type: Number, default: 180 },
    startedAt: { type: Date, default: Date.now },
    endsAt: { type: Date, required: true },
    status: {
      type: String,
      enum: ['pending', 'active', 'ended'],
      default: 'active',
      index: true,
    },
    winnerSide: { type: String, enum: ['A', 'B', 'draw', null], default: null },
    forfeitedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    bonusPoints: { type: Number, default: 0 },    wish: { name: String, icon: String, targetCount: Number, receivedCount: { type: Number, default: 0 }, status: { type: String, enum: ['active', 'completed', 'cleared'], default: 'active' } },
    topGifters: [{ userId: { type: Schema.Types.ObjectId, ref: 'User' }, nickname: String, avatar: String, amount: { type: Number, default: 0 } }],
    coGuests: [{ userId: { type: Schema.Types.ObjectId, ref: 'User' }, nickname: String, avatar: String, muted: { type: Boolean, default: false } }],
    rewardEndsAt: { type: Date, default: () => new Date(Date.now() + 10 * 60_000) },
    rewardClaimedBy: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    settledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

pkBattleSchema.index({ status: 1, endsAt: 1 });
pkBattleSchema.index({ roomId: 1, status: 1 });

export const PkBattle = model<IPkBattleDocument>('PkBattle', pkBattleSchema);
