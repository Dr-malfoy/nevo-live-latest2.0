import { Schema, model, Document, Types } from 'mongoose';

export interface IAppReleaseDocument extends Document {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  storageKey: string;
  sha256: string;
  fileSize: number;
  changelog: string;
  forceUpdate: boolean;
  minSupportedVersionCode: number;
  isActive: boolean;
  uploadedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const appReleaseSchema = new Schema<IAppReleaseDocument>(
  {
    versionCode: { type: Number, required: true, unique: true },
    versionName: { type: String, required: true, trim: true },
    apkUrl: { type: String, required: true, trim: true },
    storageKey: { type: String, required: true, trim: true },
    sha256: { type: String, default: '', trim: true },
    fileSize: { type: Number, required: true, min: 0 },
    changelog: { type: String, default: '', trim: true },
    forceUpdate: { type: Boolean, default: false },
    minSupportedVersionCode: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

appReleaseSchema.index({ isActive: 1, versionCode: -1 });

export const AppRelease = model<IAppReleaseDocument>('AppRelease', appReleaseSchema);
