import { Schema, model, Document } from 'mongoose';

export interface IAuditLogDocument extends Document {
  actorId?: Schema.Types.ObjectId;
  actorName?: string;
  actorEmail?: string;
  module?: string;
  action: string;
  targetType?: string;
  targetId?: string;
  details?: Record<string, any>;
  before?: Record<string, any> | null;
  after?: Record<string, any> | null;
  method?: string;
  path?: string;
  statusCode?: number;
  ip?: string;
  userAgent?: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLogDocument>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: false, index: true },
    actorName: { type: String, default: '' },
    actorEmail: { type: String, default: '' },
    module: { type: String, default: 'general', index: true },
    action: { type: String, required: true, index: true },
    targetType: { type: String, index: true },
    targetId: { type: String },
    details: { type: Schema.Types.Mixed },
    before: { type: Schema.Types.Mixed },
    after: { type: Schema.Types.Mixed },
    method: { type: String },
    path: { type: String },
    statusCode: { type: Number },
    ip: { type: String },
    userAgent: { type: String },
  },
  { timestamps: true }
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });
auditLogSchema.index({ module: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ targetType: 1, targetId: 1 });

export const AuditLog = model<IAuditLogDocument>('AuditLog', auditLogSchema);
