import { Capacitor } from '@capacitor/core';
import { Download, Loader2, ShieldAlert, CheckCircle2, AlertTriangle, X, Settings } from 'lucide-react';
import { useAppUpdateStore } from '../../stores/appUpdateStore';

function formatMb(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const UpdateModal = () => {
  const {
    modalOpen,
    latest,
    status,
    progress,
    errorMessage,
    currentVersionCode,
    currentVersionName,
    isForceRequired,
    checkForUpdate,
    startUpdate,
    cancelDownload,
    openPermissionSettings,
    retryInstall,
    dismissModal,
  } = useAppUpdateStore();

  const isAndroid = Capacitor.getPlatform() === 'android';
  const hasNewer = Boolean(latest && currentVersionCode > 0 && latest.versionCode > currentVersionCode);
  const forced = hasNewer && isForceRequired();

  if (!isAndroid || !latest || (!forced && !modalOpen)) {
    return null;
  }

  const isBusy = status === 'checking' || status === 'downloading' || status === 'verifying' || status === 'installing';

  return (
    <div
      className={`fixed inset-0 z-[9999] flex items-center justify-center p-4 ${
        forced ? 'bg-gray-950/95' : 'bg-black/70 backdrop-blur-sm'
      }`}
    >
      <div className="w-full max-w-sm rounded-2xl bg-white text-gray-900 shadow-2xl overflow-hidden border border-gray-100">
        <div className="relative bg-gradient-to-r from-[#FF3B5C] to-[#FF6A88] px-5 py-4 text-white">
          {!forced && !isBusy && (
            <button
              type="button"
              onClick={dismissModal}
              aria-label="Close update modal"
              className="absolute right-3 top-3 rounded-full p-1 text-white/80 hover:bg-white/20 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
              {forced ? <ShieldAlert className="w-5 h-5" /> : <Download className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold leading-tight">
                {forced ? 'Required App Update' : 'Update Available'}
              </h3>
              <p className="text-xs text-white/90">
                Navo Live v{latest.versionName} &middot; {formatMb(latest.fileSize)}
              </p>
            </div>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {currentVersionName && (
            <div className="text-xs text-gray-500">
              Current version: <span className="font-semibold text-gray-700">v{currentVersionName}</span> &rarr; New:{' '}
              <span className="font-semibold text-[#FF3B5C]">v{latest.versionName}</span>
            </div>
          )}

          {latest.changelog && (
            <div className="rounded-xl bg-gray-50 border border-gray-100 p-3 max-h-36 overflow-y-auto">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 mb-1">
                What&apos;s New
              </p>
              <p className="text-xs text-gray-700 whitespace-pre-line leading-relaxed">
                {latest.changelog}
              </p>
            </div>
          )}

          {(status === 'downloading' || status === 'verifying') && (
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-medium text-gray-600">
                <span>
                  {status === 'verifying' ? 'Verifying SHA-256 checksum...' : 'Downloading update...'}
                </span>
                <span>{progress.percent}%</span>
              </div>
              <div className="w-full h-2.5 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#FF3B5C] to-[#FF6A88] transition-all duration-200"
                  style={{ width: `${Math.max(4, progress.percent)}%` }}
                />
              </div>
              {progress.total > 0 ? (
                <p className="text-[11px] text-gray-400 text-right">
                  {formatMb(progress.downloaded)} / {formatMb(progress.total)}
                </p>
              ) : progress.downloaded > 0 ? (
                <p className="text-[11px] text-gray-400 text-right">
                  {formatMb(progress.downloaded)} downloaded
                </p>
              ) : null}
            </div>
          )}

          {status === 'needsPermission' && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-2">
              <div className="flex items-start gap-2 text-amber-800">
                <Settings className="w-4 h-4 mt-0.5 shrink-0" />
                <div className="text-xs leading-relaxed">
                  <p className="font-semibold">Allow installs from this app</p>
                  <p className="mt-0.5 text-amber-700">
                    Enable &ldquo;Allow from this source&rdquo; in Android Settings, then return to Navo Live. Installation will continue automatically.
                  </p>
                </div>
              </div>
            </div>
          )}

          {(status === 'installing' || status === 'readyToInstall') && (
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>APK verified! Launching Android installer...</span>
            </div>
          )}

          {status === 'error' && errorMessage && (
            <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            {status === 'checking' && (
              <button
                type="button"
                disabled
                className="w-full py-2.5 rounded-xl bg-gray-100 text-sm font-semibold text-gray-500 flex items-center justify-center gap-2"
              >
                <Loader2 className="w-4 h-4 animate-spin" />
                Checking update...
              </button>
            )}

            {status === 'available' && (
              <>
                {!forced && (
                  <button
                    type="button"
                    onClick={dismissModal}
                    className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50"
                  >
                    Later
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => startUpdate()}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#FF3B5C] to-[#FF6A88] text-sm font-semibold text-white shadow-md active:scale-[0.99] flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  {forced ? 'Download & Update' : 'Update now'}
                </button>
              </>
            )}

            {status === 'downloading' && (
              forced ? (
                <button
                  type="button"
                  disabled
                  className="w-full py-2.5 rounded-xl bg-gray-100 text-sm font-semibold text-gray-500 flex items-center justify-center gap-2"
                >
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Downloading... {progress.percent}%
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => cancelDownload()}
                  className="w-full py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50"
                >
                  Cancel
                </button>
              )
            )}

            {status === 'verifying' && (
              <button
                type="button"
                disabled
                className="w-full py-2.5 rounded-xl bg-gray-100 text-sm font-semibold text-gray-500 flex items-center justify-center gap-2"
              >
                <Loader2 className="w-4 h-4 animate-spin" />
                Verifying...
              </button>
            )}

            {status === 'needsPermission' && (
              <div className="w-full space-y-2">
                <div className="flex items-center gap-2.5">
                  {!forced && (
                    <button
                      type="button"
                      onClick={dismissModal}
                      className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50"
                    >
                      Later
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openPermissionSettings()}
                    className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-sm font-semibold text-white shadow-md"
                  >
                    Open Settings
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => retryInstall()}
                  className="w-full py-1.5 text-xs font-medium text-gray-500 hover:text-gray-800"
                >
                  Already allowed? Continue install
                </button>
              </div>
            )}

            {(status === 'readyToInstall' || status === 'installing') && (
              <>
                {!forced && status === 'readyToInstall' && (
                  <button
                    type="button"
                    onClick={dismissModal}
                    className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50"
                  >
                    Later
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => retryInstall()}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#FF3B5C] to-[#FF6A88] text-sm font-semibold text-white shadow-md"
                >
                  Install Now
                </button>
              </>
            )}

            {status === 'error' && (
              <>
                {!forced && (
                  <button
                    type="button"
                    onClick={dismissModal}
                    className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50"
                  >
                    Close
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => checkForUpdate({ force: true, silent: false, openModalIfAvailable: true })}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#FF3B5C] to-[#FF6A88] text-sm font-semibold text-white shadow-md"
                >
                  Retry
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
