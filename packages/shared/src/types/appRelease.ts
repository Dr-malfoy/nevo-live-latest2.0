export interface AppReleaseDTO {
  id: string;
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
  uploadedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LatestReleaseResponse {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  sha256: string;
  fileSize: number;
  changelog: string;
  forceUpdate: boolean;
  minSupportedVersionCode: number;
  createdAt: string;
}

export interface ReleaseNotificationStatus {
  fcm: {
    attempted: boolean;
    sentCount: number;
    failedCount: number;
    skippedReason?: string;
    error?: string;
  };
  inApp: {
    attempted: boolean;
    notificationId?: string;
    error?: string;
  };
  socket: {
    attempted: boolean;
    error?: string;
  };
}
