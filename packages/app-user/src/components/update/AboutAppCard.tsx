import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Info,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useAppUpdateStore } from '../../stores/appUpdateStore';
import { useUIStore } from '../../stores/uiStore';

function formatLastChecked(ts: number | null): string {
  if (!ts) return 'Never';
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  return new Date(ts).toLocaleString();
}

export const AboutAppCard = () => {
  const isAndroid = Capacitor.getPlatform() === 'android';
  const showToast = useUIStore((s) => s.showToast);
  const {
    currentVersionCode,
    currentVersionName,
    latest,
    status,
    lastCheckedAt,
    errorMessage,
    hasUpdate,
    initAppInfo,
    checkForUpdate,
    startUpdate,
    openModal,
  } = useAppUpdateStore();

  useEffect(() => {
    if (isAndroid) {
      initAppInfo();
    }
  }, [isAndroid, initAppInfo]);

  const [changelogOpen, setChangelogOpen] = useState(false);

  const updateAvailable = isAndroid && hasUpdate();
  const isChecking = status === 'checking';

  const handleCheck = async () => {
    if (!isAndroid) {
      showToast('In-app APK updates are available on the Android app', 'info');
      return;
    }
    const res = await checkForUpdate({ force: true, silent: false, openModalIfAvailable: false });
    const state = useAppUpdateStore.getState();
    if (state.status === 'error') {
      showToast(state.errorMessage || 'Failed to check for updates', 'error');
    } else if (res && state.currentVersionCode > 0 && res.versionCode > state.currentVersionCode) {
      showToast(`Navo Live v${res.versionName} is available!`, 'success');
    } else {
      showToast('You are on the latest version', 'success');
    }
  };

  const handleUpdateNow = () => {
    openModal();
    startUpdate();
  };

  return (
    <div className="mx-4 mt-3 bg-white rounded-2xl border border-line p-4 space-y-3 shadow-xs">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#FF3B5C] to-[#FF6A88] flex items-center justify-center text-white font-black text-lg shrink-0 shadow-sm">
            N
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-[15px] font-bold text-ink truncate">Navo Live</h3>
              <Info className="w-3.5 h-3.5 text-ink-muted shrink-0" />
            </div>
            <p className="text-xs text-ink-muted">
              {isAndroid && currentVersionName
                ? `Version ${currentVersionName}`
                : 'Web App'}
            </p>
          </div>
        </div>

        {/* Status Chip */}
        {isAndroid && (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
              updateAvailable
                ? 'bg-[#FFECEF] text-[#FF3B5C]'
                : status === 'error'
                ? 'bg-red-50 text-red-600'
                : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            {updateAvailable ? (
              <>
                <Sparkles className="w-3 h-3" />
                Update available
              </>
            ) : status === 'error' ? (
              'Check failed'
            ) : (
              <>
                <CheckCircle2 className="w-3 h-3" />
                Up to date
              </>
            )}
          </span>
        )}
      </div>

      {isAndroid && (
        <div className="text-xs text-ink-muted flex flex-wrap items-center justify-between gap-2 bg-gray-50 rounded-xl px-3 py-2">
          <span>
            Latest:{' '}
            <strong className="text-ink">
              {latest ? `v${latest.versionName}` : '—'}
            </strong>
          </span>
          <span>Last checked: {formatLastChecked(lastCheckedAt)}</span>
        </div>
      )}

      {status === 'error' && errorMessage && (
        <p className="text-xs text-red-600 px-1">{errorMessage}</p>
      )}

      {isAndroid && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCheck}
            disabled={isChecking}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-line text-xs font-semibold text-ink hover:bg-gray-50 disabled:opacity-50 transition-colors"
          >
            {isChecking ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            {isChecking ? 'Checking...' : 'Check for update'}
          </button>

          {updateAvailable && (
            <button
              type="button"
              onClick={handleUpdateNow}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-gradient-to-r from-[#FF3B5C] to-[#FF6A88] text-xs font-semibold text-white shadow-sm active:scale-[0.99]"
            >
              <Download className="w-3.5 h-3.5" />
              Update now
            </button>
          )}
        </div>
      )}

      {latest?.changelog && (
        <div className="border-t border-line pt-2">
          <button
            type="button"
            onClick={() => setChangelogOpen((o) => !o)}
            className="w-full flex items-center justify-between text-xs font-semibold text-ink-muted hover:text-ink py-1"
          >
            <span>Latest Release Notes (v{latest.versionName})</span>
            {changelogOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {changelogOpen && (
            <p className="mt-1.5 text-xs text-ink-muted whitespace-pre-line leading-relaxed bg-gray-50 rounded-xl p-2.5">
              {latest.changelog}
            </p>
          )}
        </div>
      )}

      <div className="flex items-center justify-center gap-4 pt-1 border-t border-line text-xs text-ink-muted">
        <Link to="/terms" className="hover:text-ink underline-offset-2 hover:underline">
          Terms of Service
        </Link>
        <span>&middot;</span>
        <Link to="/privacy" className="hover:text-ink underline-offset-2 hover:underline">
          Privacy Policy
        </Link>
      </div>
    </div>
  );
};
