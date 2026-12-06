import { registerPlugin, WebPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface AppVersionInfo {
  versionCode: number;
  versionName: string;
  packageName: string;
}

export interface DownloadOptions {
  url: string;
  sha256: string;
  fileName?: string;
}

export interface DownloadResult {
  fileName: string;
  filePath: string;
  sha256: string;
  size: number;
}

export interface DownloadProgressEvent {
  percent: number;
  downloaded: number;
  total: number;
}

export interface ApkUpdaterPlugin {
  getAppInfo(): Promise<AppVersionInfo>;
  download(options: DownloadOptions): Promise<DownloadResult>;
  cancelDownload(): Promise<{ cancelled: boolean }>;
  canInstall(): Promise<{ allowed: boolean }>;
  openInstallSettings(): Promise<{ opened: boolean }>;
  install(options?: { fileName?: string }): Promise<{ started: boolean }>;
  cleanupOldApks(): Promise<{ cleaned: boolean }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (event: DownloadProgressEvent) => void
  ): Promise<PluginListenerHandle>;
}

class ApkUpdaterWeb extends WebPlugin implements ApkUpdaterPlugin {
  async getAppInfo(): Promise<AppVersionInfo> {
    return { versionCode: 0, versionName: 'web', packageName: 'com.navolive.web' };
  }

  async download(): Promise<DownloadResult> {
    throw new Error('In-app APK updates are only supported on Android');
  }

  async cancelDownload(): Promise<{ cancelled: boolean }> {
    return { cancelled: true };
  }

  async canInstall(): Promise<{ allowed: boolean }> {
    return { allowed: false };
  }

  async openInstallSettings(): Promise<{ opened: boolean }> {
    return { opened: false };
  }

  async install(): Promise<{ started: boolean }> {
    return { started: false };
  }

  async cleanupOldApks(): Promise<{ cleaned: boolean }> {
    return { cleaned: true };
  }
}

export const ApkUpdater = registerPlugin<ApkUpdaterPlugin>('ApkUpdater', {
  web: () => new ApkUpdaterWeb(),
});
