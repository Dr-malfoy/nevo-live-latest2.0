import { Schema, model, Document } from 'mongoose';

export interface IChatMessageDocument extends Document {
  chatId: Schema.Types.ObjectId;
  senderId: Schema.Types.ObjectId;
  message: string;
  kind: 'text' | 'gift' | 'voice' | 'image' | 'call' | 'room_invite' | 'pk_battle_invite' | 'pk_audience_invite' | 'live_mic_invite';
  roomInvite?: {
    roomType: 'live' | 'party' | 'pk';
    roomId: string;
    title: string;
    coverImage?: string;
    hostName: string;
    joinUrl?: string;
  };
  pkInvite?: {
    inviteType: 'player' | 'audience';
    pkId: string;
    roomId: string;
    roomType?: 'live' | 'party' | 'pk';
    pkMode?: 'single' | 'team_3' | 'team_4';
    maxParticipants?: number;
    isUnlimitedTime?: boolean;
    durationSeconds?: number | null;
    hostName: string;
    title: string;
    thumbnail?: string;
  };
  callType?: 'audio' | 'video';
  callDuration?: number;
  callStatus?: 'completed' | 'missed' | 'rejected' | 'cancelled';
  giftId?: Schema.Types.ObjectId | string;
  giftName?: string;
  giftIcon?: string;
  giftAnimation?: string;
  giftCount?: number;
  voiceUrl?: string;
  voiceDuration?: number;
  imageUrl?: string;
  read: boolean;
  readAt?: Date;
  delivered: boolean;
  deliveredAt?: Date;
  status: 'sent' | 'delivered' | 'seen';
  edited?: boolean;
  editedAt?: Date;
  isDeleted?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const chatMessageSchema = new Schema<IChatMessageDocument>(
  {
    chatId: { type: Schema.Types.ObjectId, ref: 'Chat', required: true, index: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    message: { type: String, default: '', trim: true, maxlength: 2000 },
    kind: {
      type: String,
      enum: ['text', 'gift', 'voice', 'image', 'call', 'room_invite', 'pk_battle_invite', 'pk_audience_invite', 'live_mic_invite'],
      default: 'text',
    },
    roomInvite: { roomType: { type: String, enum: ['live', 'party', 'pk'] }, roomId: String, title: String, coverImage: String, hostName: String, joinUrl: String },
    pkInvite: {
      inviteType: { type: String, enum: ['player', 'audience'] },
      pkId: String,
      roomId: String,
      roomType: { type: String, enum: ['live', 'party', 'pk'] },
      pkMode: { type: String, enum: ['single', 'team_3', 'team_4'] },
      maxParticipants: Number,
      isUnlimitedTime: Boolean,
      durationSeconds: Number,
      hostName: String,
      title: String,
      thumbnail: String,
    },
    callType: { type: String, enum: ['audio', 'video'] },
    callDuration: { type: Number, default: 0 },
    callStatus: { type: String, enum: ['completed', 'missed', 'rejected', 'cancelled'] },
    giftId: { type: Schema.Types.Mixed },
    giftName: { type: String },
    giftIcon: { type: String },
    giftAnimation: { type: String },
    giftCount: { type: Number },
    voiceUrl: { type: String },
    voiceDuration: { type: Number },
    imageUrl: { type: String },
    read: { type: Boolean, default: false },
    readAt: { type: Date },
    delivered: { type: Boolean, default: false },
    deliveredAt: { type: Date },
    status: { type: String, enum: ['sent', 'delivered', 'seen'], default: 'sent' },
    edited: { type: Boolean, default: false },
    editedAt: { type: Date },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

chatMessageSchema.index({ chatId: 1, createdAt: 1 });

export const ChatMessage = model<IChatMessageDocument>('ChatMessage', chatMessageSchema);
