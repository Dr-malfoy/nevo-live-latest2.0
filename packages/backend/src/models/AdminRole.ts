import { Schema, model, Document } from 'mongoose';

export interface IAdminRoleDocument extends Document {
  name: string;
  description?: string;
  permissions: string[];
  createdBy?: Schema.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const adminRoleSchema = new Schema<IAdminRoleDocument>(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 60 },
    description: { type: String, trim: true, default: '', maxlength: 240 },
    permissions: { type: [String], default: [] },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const AdminRole = model<IAdminRoleDocument>('AdminRole', adminRoleSchema);
