import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Bug,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useAppUpdateStore } from '../stores/appUpdateStore';
import { useUIStore } from '../stores/uiStore';

function formatLastChecked(ts: number | null): string {
  if (!ts) return 'Never';
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  return new Date(ts).toLocaleString();
}

function formatMb(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const About = () => {
  const navigate = useNavigate();
  const isAndroid = Capacitor.getPlatform() === 'android';
  const showToast = useUIStore((s) => s.showToast);
  const [logoError, setLogoError] = useState(false);

  const {
    currentVersionCode,
    currentVersionName,
    latest,
    status,
    progress,
    lastCheckedAt,
    errorMessage,
    hasUpdate,
    checkForUpdate,
    startUpdate,
    openModal,
  } = useAppUpdateStore();

  const updateAvailable = isAndroid && hasUpdate();
  const isChecking = status === 'checking';
  const isDownloading = status === 'downloading' || status === 'verifying';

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

  const releaseNotesLines = (latest?.changelog || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•]\s*/, '').trim())
    .filter(Boolean);

  return (
    <div className="min-h-screen max-w-md mx-auto bg-gray-50 text-ink flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 flex items-center gap-3 px-4 py-3.5 bg-white/90 backdrop-blur-md border-b border-line">
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="p-1.5 -ml-1.5 rounded-full hover:bg-gray-100 active:scale-95 transition"
        >
          <ArrowLeft className="w-5 h-5 text-ink" />
        </button>
        <h1 className="text-base font-bold text-ink">About Navo Live</h1>
      </header>

      <main className="flex-1 px-4 py-6 space-y-5">
        {/* 1. Animated Logo + 2. Current Version */}
        <section className="bg-white rounded-3xl border border-line p-6 flex flex-col items-center text-center shadow-xs">
          <div className="relative flex items-center justify-center mb-4">
            {/* Soft animated glow ring */}
            <motion.div
              animate={{ scale: [1, 1.14, 1], opacity: [0.35, 0.15, 0.35] }}
              transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute w-24 h-24 rounded-3xl bg-gradient-to-br from-[#FF3B5C] to-[#FF6A88] blur-md"
            />
            <motion.div
              animate={{ y: [0, -4, 0] }}
              transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
              className="relative w-20 h-20 rounded-2xl bg-gradient-to-br from-[#FF3B5C] to-[#FF6A88] p-0.5 shadow-lg overflow-hidden"
            >
              <div className="w-full h-full rounded-[14px] bg-white flex items-center justify-center overflow-hidden">
                {!logoError ? (
                  <img
                    src="/logo.png"
                    alt="Navo Live"
                    className="w-16 h-16 object-contain"
                    onError={() => setLogoError(true)}
                  />
                ) : (
                  <span className="text-3xl font-black text-[#FF3B5C]">N</span>
                )}
              </div>
            </motion.div>
          </div>

          <h2 className="text-xl font-extrabold tracking-tight text-ink">Navo Live</h2>

          {/* Current Version */}
          <p className="text-sm font-medium text-ink-muted mt-1">
            {isAndroid && currentVersionName
              ? `Current Version: v${currentVersionName} (${currentVersionCode})`
              : 'Web Application'}
          </p>

          {/* Status Pill */}
          {isAndroid && (
            <div className="mt-3">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                  updateAvailable
                    ? 'bg-[#FFECEF] text-[#FF3B5C]'
                    : status === 'error'
                    ? 'bg-red-50 text-red-600'
                    : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {updateAvailable ? (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    Update available (v{latest?.versionName})
                  </>
                ) : status === 'error' ? (
                  <>
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Update check failed
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Up to date
                  </>
                )}
              </span>
            </div>
          )}

          {isAndroid && (
            <div className="w-full mt-4 pt-3 border-t border-line flex items-center justify-between text-xs text-ink-muted">
              <span>
                Latest:{' '}
                <strong className="text-ink">
                  {latest ? `v${latest.versionName} (${latest.versionCode})` : '—'}
                </strong>
              </span>
              <span>Checked: {formatLastChecked(lastCheckedAt)}</span>
            </div>
          )}

          {/* 3. Check for Update Button + Update Now */}
          <div className="w-full mt-4 space-y-2.5">
            {status === 'error' && errorMessage && (
              <p className="text-xs text-red-600 text-center">{errorMessage}</p>
            )}

            {isDownloading && (
              <div className="w-full bg-gray-50 rounded-xl p-3 border border-line space-y-1.5 text-left">
                <div className="flex justify-between text-xs font-medium text-ink">
                  <span>{status === 'verifying' ? 'Verifying SHA-256...' : 'Downloading APK...'}</span>
                  <span>{progress.percent}%</span>
                </div>
                <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#FF3B5C] to-[#FF6A88] transition-all duration-200"
                    style={{ width: `${Math.max(4, progress.percent)}%` }}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleCheck}
              disabled={isChecking || isDownloading}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl border border-line bg-gray-50 hover:bg-gray-100 disabled:opacity-50 text-sm font-semibold text-ink transition active:scale-[0.99]"
            >
              {isChecking ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#FF3B5C]" />
              ) : (
                <RefreshCw className="w-4 h-4 text-[#FF3B5C]" />
              )}
              {isChecking ? 'Checking for update...' : 'Check for update'}
            </button>

            {updateAvailable && (
              <button
                type="button"
                onClick={handleUpdateNow}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-gradient-to-r from-[#FF3B5C] to-[#FF6A88] text-sm font-bold text-white shadow-md active:scale-[0.99] transition"
              >
                <Download className="w-4 h-4" />
                Update now {latest?.fileSize ? `(${formatMb(latest.fileSize)})` : ''}
              </button>
            )}
          </div>
        </section>

        {/* 4. Release & Bug Fix Section */}
        <section className="bg-white rounded-3xl border border-line p-5 space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-[#FFECEF] text-[#FF3B5C] flex items-center justify-center">
                <Bug className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-ink">Release &amp; Bug Fixes</h3>
                <p className="text-[11px] text-ink-muted">
                  {latest
                    ? `Version ${latest.versionName} · ${new Date(latest.createdAt).toLocaleDateString()}`
                    : 'Latest release notes'}
                </p>
              </div>
            </div>
            {latest && (
              <span className="px-2.5 py-0.5 rounded-full bg-gray-100 text-[11px] font-semibold text-ink-muted">
                v{latest.versionName}
              </span>
            )}
          </div>

          <div className="rounded-2xl bg-gray-50 border border-line/70 p-3.5">
            {releaseNotesLines.length > 0 ? (
              <ul className="space-y-2 text-xs text-ink-muted leading-relaxed">
                {releaseNotesLines.map((line, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#FF3B5C] shrink-0" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-ink-muted leading-relaxed">
                Performance improvements, stability enhancements, and bug fixes for Navo Live.
              </p>
            )}
          </div>
        </section>
      </main>

      {/* Footer Legal Links */}
      <footer className="px-4 pb-8 pt-2 flex items-center justify-center gap-4 text-xs text-ink-muted">
        <Link to="/terms" className="hover:text-ink hover:underline underline-offset-2">
          Terms of Service
        </Link>
        <span>&middot;</span>
        <Link to="/privacy" className="hover:text-ink hover:underline underline-offset-2">
          Privacy Policy
        </Link>
        <span>&middot;</span>
        <Link to="/guidelines" className="hover:text-ink hover:underline underline-offset-2">
          Guidelines
        </Link>
      </footer>
    </div>
  );
};
