import type { ReleaseNotificationStatus } from '@bogolive/shared';
import { OfficialNotification, IAppReleaseDocument } from '../models';
import { getIO } from '../socket';
import { pushNotificationService } from './pushNotification.service';

export const appReleaseNotificationService = {
  async notifyNewRelease(release: IAppReleaseDocument): Promise<ReleaseNotificationStatus> {
    const status: ReleaseNotificationStatus = {
      fcm: { attempted: false, sentCount: 0, failedCount: 0 },
      inApp: { attempted: false },
      socket: { attempted: false },
    };

    if (!release.isActive) {
      status.fcm.skippedReason = 'Release is inactive';
      return status;
    }

    // 1. FCM push notification (chunked multicast over active Android tokens)
    try {
      status.fcm = await pushNotificationService.sendBroadcastUpdatePush({
        versionCode: release.versionCode,
        versionName: release.versionName,
        forceUpdate: release.forceUpdate,
      });
    } catch (err: any) {
      console.error('[AppReleaseNotification] FCM broadcast failed:', err?.message || err);
      status.fcm = {
        attempted: true,
        sentCount: 0,
        failedCount: 0,
        error: err?.message || 'FCM broadcast failed',
      };
    }

    // 2. Broadcast in-app notification record (single OfficialNotification document)
    try {
      status.inApp.attempted = true;
      const summary = release.changelog
        ? `Navo Live ${release.versionName} is ready. ${release.changelog.slice(0, 180)}`
        : `Navo Live ${release.versionName} is ready to install.`;
      const doc = await OfficialNotification.create({
        title: 'Update available',
        message: summary,
        icon: '🚀',
        active: true,
      });
      status.inApp.notificationId = doc._id.toString();

      try {
        getIO().emit('official:new', doc.toObject());
      } catch {
        // Socket may not be initialized in scripts/tests
      }
    } catch (err: any) {
      console.error('[AppReleaseNotification] In-app notification failed:', err?.message || err);
      status.inApp.error = err?.message || 'In-app notification failed';
    }

    // 3. Socket.IO broadcast event for online users
    try {
      status.socket.attempted = true;
      getIO().emit('app:update_available', {
        versionCode: release.versionCode,
        versionName: release.versionName,
        apkUrl: release.apkUrl,
        sha256: release.sha256,
        fileSize: release.fileSize,
        changelog: release.changelog,
        forceUpdate: release.forceUpdate,
        minSupportedVersionCode: release.minSupportedVersionCode,
        createdAt: release.createdAt.toISOString(),
      });
    } catch (err: any) {
      console.warn('[AppReleaseNotification] Socket broadcast skipped/failed:', err?.message || err);
      status.socket.error = err?.message || 'Socket broadcast failed';
    }

    return status;
  },
};
