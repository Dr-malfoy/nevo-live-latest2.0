import { create } from 'zustand';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import type { LatestReleaseResponse } from '@bogolive/shared';
import { ApkUpdater, type DownloadProgressEvent } from '../plugins/apkUpdater';
import { appUpdateApi } from '../api';

export type AppUpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'verifying'
  | 'readyToInstall'
  | 'needsPermission'
  | 'installing'
  | 'error'
  | 'upToDate';

const CHECK_THROTTLE_MS = 30 * 60 * 1000; // 30 minutes
const PENDING_VC_KEY = 'nevo_pending_update_vc';
const LAST_CHECKED_KEY = 'nevo_last_update_check';

interface AppUpdateState {
  currentVersionCode: number;
  currentVersionName: string;
  latest: LatestReleaseResponse | null;
  status: AppUpdateStatus;
  progress: DownloadProgressEvent;
  lastCheckedAt: number | null;
  errorMessage: string | null;
  modalOpen: boolean;
  dismissedVersionCode: number | null;
  downloadedFileName: string | null;

  isAndroid: () => boolean;
  hasUpdate: () => boolean;
  isForceRequired: () => boolean;
  initAppInfo: () => Promise<void>;
  checkForUpdate: (opts?: { force?: boolean; silent?: boolean; openModalIfAvailable?: boolean }) => Promise<LatestReleaseResponse | null>;
  startUpdate: () => Promise<void>;
  cancelDownload: () => Promise<void>;
  openPermissionSettings: () => Promise<void>;
  retryInstall: () => Promise<void>;
  onAppResume: () => Promise<void>;
  dismissModal: () => void;
  openModal: () => void;
}

let progressListener: PluginListenerHandle | null = null;
let inFlightCheck: Promise<LatestReleaseResponse | null> | null = null;

function readLastChecked(): number | null {
  try {
    const raw = localStorage.getItem(LAST_CHECKED_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export const useAppUpdateStore = create<AppUpdateState>((set, get) => ({
  currentVersionCode: 0,
  currentVersionName: '',
  latest: null,
  status: 'idle',
  progress: { percent: 0, downloaded: 0, total: 0 },
  lastCheckedAt: readLastChecked(),
  errorMessage: null,
  modalOpen: false,
  dismissedVersionCode: null,
  downloadedFileName: null,

  isAndroid: () => Capacitor.getPlatform() === 'android',

  hasUpdate: () => {
    const { latest, currentVersionCode } = get();
    return Boolean(latest && currentVersionCode > 0 && latest.versionCode > currentVersionCode);
  },

  isForceRequired: () => {
    const { latest, currentVersionCode } = get();
    if (!latest || currentVersionCode <= 0) return false;
    return Boolean(latest.forceUpdate || currentVersionCode < (latest.minSupportedVersionCode || 0));
  },

  initAppInfo: async () => {
    if (Capacitor.getPlatform() !== 'android') return;
    try {
      const info = await ApkUpdater.getAppInfo();
      set({
        currentVersionCode: Number(info.versionCode) || 0,
        currentVersionName: info.versionName || '1.0.0',
      });

      const pendingRaw = localStorage.getItem(PENDING_VC_KEY);
      if (pendingRaw && Number(info.versionCode) >= Number(pendingRaw)) {
        localStorage.removeItem(PENDING_VC_KEY);
        await ApkUpdater.cleanupOldApks().catch(() => {});
      }
    } catch {
      try {
        const info = await CapApp.getInfo();
        set({
          currentVersionCode: parseInt(info.build, 10) || 0,
          currentVersionName: info.version || '1.0.0',
        });
      } catch {
        // Ignore on unsupported platforms
      }
    }
  },

  checkForUpdate: async (opts = {}) => {
    if (Capacitor.getPlatform() !== 'android') return null;

    const { force = false, silent = false, openModalIfAvailable = true } = opts;
    const state = get();

    if (
      state.status === 'downloading' ||
      state.status === 'verifying' ||
      state.status === 'installing' ||
      state.status === 'needsPermission' ||
      state.status === 'readyToInstall'
    ) {
      return state.latest;
    }

    if (inFlightCheck && !force) {
      return inFlightCheck;
    }

    const now = Date.now();
    if (!force && state.lastCheckedAt && now - state.lastCheckedAt < CHECK_THROTTLE_MS) {
      return state.latest;
    }

    if (force && openModalIfAvailable) {
      set({ dismissedVersionCode: null });
    }

    const runCheck = (async (): Promise<LatestReleaseResponse | null> => {
      if (get().currentVersionCode <= 0) {
        await get().initAppInfo();
      }

      set({ status: 'checking', errorMessage: null });

      try {
        const { data } = await appUpdateApi.getLatest();
        const latest = data?.data || null;
        const checkedAt = Date.now();
        try {
          localStorage.setItem(LAST_CHECKED_KEY, String(checkedAt));
        } catch {}

        if (!latest) {
          set({ latest: null, status: 'upToDate', lastCheckedAt: checkedAt });
          return null;
        }

        const currentVc = get().currentVersionCode;
        const hasNewer = currentVc > 0 && latest.versionCode > currentVc;

        if (!hasNewer) {
          if (currentVc >= latest.versionCode) {
            ApkUpdater.cleanupOldApks().catch(() => {});
          }
          set({
            latest,
            status: 'upToDate',
            lastCheckedAt: checkedAt,
          });
          return latest;
        }

        const isForced = Boolean(
          latest.forceUpdate || currentVc < (latest.minSupportedVersionCode || 0)
        );
        const wasDismissed = get().dismissedVersionCode === latest.versionCode;
        const shouldOpen = openModalIfAvailable && (isForced || !wasDismissed);

        set({
          latest,
          status: 'available',
          lastCheckedAt: checkedAt,
          modalOpen: shouldOpen ? true : get().modalOpen,
        });

        const pendingVc = Number(localStorage.getItem(PENDING_VC_KEY) || 0);
        if (isForced || pendingVc === latest.versionCode) {
          await get().startUpdate();
        }

        return latest;
      } catch (err: any) {
        if (silent) {
          // Fail silently on background checks so user experience is uninterrupted
          set({ status: get().hasUpdate() ? 'available' : 'idle' });
          return null;
        }
        const msg =
          err?.response?.status === 404
            ? 'No app release published yet'
            : err?.response?.data?.error || 'Could not check for updates. Please try again.';
        set({ status: 'error', errorMessage: msg });
        return null;
      } finally {
        inFlightCheck = null;
      }
    })();

    inFlightCheck = runCheck;
    return runCheck;
  },

  startUpdate: async () => {
    if (Capacitor.getPlatform() !== 'android') return;
    const { latest, status } = get();
    if (!latest) return;
    if (status === 'downloading' || status === 'verifying') return;

    try {
      localStorage.setItem(PENDING_VC_KEY, String(latest.versionCode));
    } catch {}

    const fileName = `Navo_Live_v${latest.versionCode}.apk`;
    set({
      status: 'downloading',
      modalOpen: true,
      errorMessage: null,
      progress: { percent: 0, downloaded: 0, total: latest.fileSize || 0 },
      downloadedFileName: fileName,
    });

    if (progressListener) {
      await progressListener.remove().catch(() => {});
      progressListener = null;
    }

    try {
      progressListener = await ApkUpdater.addListener('downloadProgress', (ev) => {
        set({
          progress: ev,
          status: ev.percent >= 100 ? 'verifying' : 'downloading',
        });
      });

      const result = await ApkUpdater.download({
        url: latest.apkUrl,
        sha256: latest.sha256,
        fileName,
      });

      if (progressListener) {
        await progressListener.remove().catch(() => {});
        progressListener = null;
      }

      set({ downloadedFileName: result.fileName || fileName });

      const perm = await ApkUpdater.canInstall();
      if (!perm.allowed) {
        set({ status: 'needsPermission', modalOpen: true });
        return;
      }

      set({ status: 'installing', modalOpen: true });
      await ApkUpdater.install({ fileName: result.fileName || fileName });
      set({ status: 'readyToInstall' });
    } catch (err: any) {
      if (progressListener) {
        await progressListener.remove().catch(() => {});
        progressListener = null;
      }
      const code = err?.code || '';
      if (code === 'CANCELLED') {
        try {
          localStorage.removeItem(PENDING_VC_KEY);
        } catch {}
        set({ status: 'available', errorMessage: null });
        return;
      }
      if (code === 'HASH_MISMATCH') {
        try {
          localStorage.removeItem(PENDING_VC_KEY);
        } catch {}
      }
      set({
        status: 'error',
        errorMessage: err?.message || 'Update download failed. Please retry.',
      });
    }
  },

  cancelDownload: async () => {
    await ApkUpdater.cancelDownload().catch(() => {});
  },

  openPermissionSettings: async () => {
    await ApkUpdater.openInstallSettings().catch(() => {});
  },

  retryInstall: async () => {
    const fileName = get().downloadedFileName;
    if (!fileName) {
      await get().startUpdate();
      return;
    }
    try {
      const perm = await ApkUpdater.canInstall();
      if (!perm.allowed) {
        set({ status: 'needsPermission' });
        return;
      }
      set({ status: 'installing', errorMessage: null });
      await ApkUpdater.install({ fileName });
      set({ status: 'readyToInstall' });
    } catch (err: any) {
      if (err?.code === 'FILE_NOT_FOUND') {
        await get().startUpdate();
        return;
      }
      set({ status: 'error', errorMessage: err?.message || 'Failed to start installer' });
    }
  },

  onAppResume: async () => {
    if (Capacitor.getPlatform() !== 'android') return;
    const { status, downloadedFileName } = get();
    if (status === 'needsPermission' && downloadedFileName) {
      try {
        const perm = await ApkUpdater.canInstall();
        if (perm.allowed) {
          set({ status: 'installing', modalOpen: true });
          await ApkUpdater.install({ fileName: downloadedFileName });
          set({ status: 'readyToInstall' });
        } else {
          // Stay on needsPermission screen instead of restarting download
          set({ status: 'needsPermission', modalOpen: true });
        }
      } catch (err: any) {
        set({ status: 'error', errorMessage: err?.message || 'Install failed' });
      }
      return;
    }
    if (status === 'readyToInstall' || status === 'installing') {
      return;
    }
    await get().checkForUpdate({ silent: true });
  },

  dismissModal: () => {
    if (get().isForceRequired()) return;
    const { status } = get();
    if (status === 'needsPermission' || status === 'readyToInstall' || status === 'error') {
      try {
        localStorage.removeItem(PENDING_VC_KEY);
      } catch {}
    }
    const vc = get().latest?.versionCode || null;
    set({ modalOpen: false, dismissedVersionCode: vc });
  },

  openModal: () => {
    set({ modalOpen: true });
  },
}));
