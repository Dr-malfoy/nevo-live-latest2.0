import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  Globe,
  Link2,
  Loader2,
  Pencil,
  ShieldAlert,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { adminApi } from '../api';
import client from '../api/client';
import { inspectApkInBrowser, type BrowserApkManifestInfo } from '../lib/apkInspector';

interface AppReleaseItem {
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
  createdAt: string;
}

const PUBLIC_SITE_URL = (
  import.meta.env.VITE_PUBLIC_SITE_URL || 'https://www.navoapp.shop'
).replace(/\/+$/, '');

const BACKEND_ORIGIN = (() => {
  const base = client.defaults.baseURL || '/api';
  if (base.startsWith('http')) {
    return base.replace(/\/api\/?$/, '');
  }
  return '';
})();

const PERMANENT_BACKEND_DOWNLOAD_URL = BACKEND_ORIGIN
  ? `${BACKEND_ORIGIN}/download/latest.apk`
  : '/download/latest.apk';

const PERMANENT_SITE_DOWNLOAD_URL = `${PUBLIC_SITE_URL}/download/latest.apk`;

function formatBytes(bytes: number): string {
  if (!bytes) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx >= 2 ? 2 : 0)} ${units[idx]}`;
}

export const AppReleases = () => {
  const [releases, setReleases] = useState<AppReleaseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [publishMode, setPublishMode] = useState<'file' | 'url'>('file');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [apkFile, setApkFile] = useState<File | null>(null);
  const [detectedApkMeta, setDetectedApkMeta] = useState<BrowserApkManifestInfo | null>(null);
  const [externalUrl, setExternalUrl] = useState('');
  const [externalSha256, setExternalSha256] = useState('');
  const [versionName, setVersionName] = useState('');
  const [versionCode, setVersionCode] = useState<number>(7);
  const [minSupportedVersionCode, setMinSupportedVersionCode] = useState<number>(0);
  const [changelog, setChangelog] = useState('');
  const [forceUpdate, setForceUpdate] = useState(false);
  const [sendNotification, setSendNotification] = useState(true);

  // Edit existing release modal state (allows changing download link / notes dynamically)
  const [editingRelease, setEditingRelease] = useState<AppReleaseItem | null>(null);
  const [editApkUrl, setEditApkUrl] = useState('');
  const [editSha256, setEditSha256] = useState('');
  const [editChangelog, setEditChangelog] = useState('');
  const [editMinSupported, setEditMinSupported] = useState(0);
  const [editForceUpdate, setEditForceUpdate] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const loadReleases = async () => {
    setLoading(true);
    try {
      const { data } = await adminApi.getAppReleases({ limit: 50 });
      if (data.success) {
        const list: AppReleaseItem[] = data.data || [];
        setReleases(list);
        const highest = list.reduce((max, r) => Math.max(max, r.versionCode), 0);
        if (highest > 0) {
          setVersionCode(highest + 1);
        }
      }
    } catch (err: any) {
      showToast('error', err?.response?.data?.error || 'Failed to load app releases');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReleases();
  }, []);

  const liveRelease = useMemo(
    () => releases.find((r) => r.isActive) || null,
    [releases]
  );

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      showToast('error', 'Failed to copy to clipboard');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) {
      setApkFile(null);
      setDetectedApkMeta(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith('.apk')) {
      showToast('error', 'Please select a valid .apk file');
      e.target.value = '';
      setApkFile(null);
      setDetectedApkMeta(null);
      return;
    }

    setApkFile(file);
    try {
      const meta = await inspectApkInBrowser(file);
      if (meta.packageName !== 'com.navolive.app') {
        showToast('error', `Wrong APK package "${meta.packageName}". Expected "com.navolive.app".`);
        e.target.value = '';
        setApkFile(null);
        setDetectedApkMeta(null);
        return;
      }
      setDetectedApkMeta(meta);
      setVersionName(meta.versionName);
      setVersionCode(meta.versionCode);
      showToast('success', `Detected APK: v${meta.versionName} (versionCode ${meta.versionCode})`);
    } catch {
      setDetectedApkMeta(null);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!versionName.trim()) {
      showToast('error', 'Version name is required (e.g. 1.3.3)');
      return;
    }
    if (!Number.isInteger(versionCode) || versionCode <= 0) {
      showToast('error', 'Version code must be a positive integer');
      return;
    }

    if (publishMode === 'file') {
      if (!apkFile) {
        showToast('error', 'Please select a signed APK file');
        return;
      }

      const formData = new FormData();
      formData.append('apk', apkFile);
      formData.append('versionName', versionName.trim());
      formData.append('versionCode', String(versionCode));
      formData.append('changelog', changelog.trim());
      formData.append('forceUpdate', String(forceUpdate));
      formData.append('minSupportedVersionCode', String(minSupportedVersionCode || 0));
      formData.append('isActive', 'true');
      formData.append('sendNotification', String(sendNotification));

      setUploading(true);
      setUploadProgress(0);
      try {
        const { data } = await adminApi.uploadAppRelease(formData, (pct) => setUploadProgress(pct));
        if (data.success) {
          const notif = data.data?.notificationStatus;
          const fcmNote = notif?.fcm?.attempted
            ? `FCM: ${notif.fcm.sentCount} sent${notif.fcm.skippedReason ? ` (${notif.fcm.skippedReason})` : ''}`
            : `FCM: skipped (${notif?.fcm?.skippedReason || 'disabled'})`;
          showToast('success', `Release v${versionName.trim()} (${versionCode}) uploaded! ${fcmNote}`);
          setApkFile(null);
          setDetectedApkMeta(null);
          if (fileInputRef.current) fileInputRef.current.value = '';
          setVersionName('');
          setChangelog('');
          setForceUpdate(false);
          setMinSupportedVersionCode(0);
          await loadReleases();
        }
      } catch (err: any) {
        showToast('error', err?.response?.data?.error || 'APK upload failed');
      } finally {
        setUploading(false);
        setUploadProgress(0);
      }
      return;
    }

    // External URL mode
    if (!/^https?:\/\/.+/i.test(externalUrl.trim())) {
      showToast('error', 'Please enter a valid https:// or http:// APK download URL');
      return;
    }

    setUploading(true);
    try {
      const { data } = await adminApi.createExternalAppRelease({
        versionCode,
        versionName: versionName.trim(),
        apkUrl: externalUrl.trim(),
        sha256: externalSha256.trim(),
        changelog: changelog.trim(),
        forceUpdate,
        minSupportedVersionCode: minSupportedVersionCode || 0,
        isActive: true,
        sendNotification,
      });
      if (data.success) {
        showToast('success', `External release v${versionName.trim()} (${versionCode}) published!`);
        setExternalUrl('');
        setExternalSha256('');
        setVersionName('');
        setChangelog('');
        setForceUpdate(false);
        setMinSupportedVersionCode(0);
        await loadReleases();
      }
    } catch (err: any) {
      showToast('error', err?.response?.data?.error || 'Failed to publish external APK link');
    } finally {
      setUploading(false);
    }
  };

  const handleToggleField = async (
    release: AppReleaseItem,
    field: 'isActive' | 'forceUpdate',
    nextVal: boolean
  ) => {
    try {
      const { data } = await adminApi.updateAppRelease(release.id, { [field]: nextVal });
      if (data.success) {
        setReleases((prev) => prev.map((r) => (r.id === release.id ? data.data : r)));
        showToast('success', `Updated v${release.versionName} (${release.versionCode})`);
      }
    } catch (err: any) {
      showToast('error', err?.response?.data?.error || 'Update failed');
    }
  };

  const openEditModal = (release: AppReleaseItem) => {
    setEditingRelease(release);
    setEditApkUrl(release.apkUrl);
    setEditSha256(release.sha256 || '');
    setEditChangelog(release.changelog || '');
    setEditMinSupported(release.minSupportedVersionCode || 0);
    setEditForceUpdate(release.forceUpdate);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRelease) return;
    const urlChanged = editApkUrl.trim() !== editingRelease.apkUrl;
    const nextSha =
      urlChanged && editSha256.trim() === (editingRelease.sha256 || '')
        ? ''
        : editSha256.trim();

    setSavingEdit(true);
    try {
      const { data } = await adminApi.updateAppRelease(editingRelease.id, {
        apkUrl: editApkUrl.trim(),
        sha256: nextSha,
        changelog: editChangelog.trim(),
        minSupportedVersionCode: editMinSupported || 0,
        forceUpdate: editForceUpdate,
      });
      if (data.success) {
        setReleases((prev) => prev.map((r) => (r.id === editingRelease.id ? data.data : r)));
        showToast('success', `Updated v${editingRelease.versionName} download link & settings`);
        setEditingRelease(null);
      }
    } catch (err: any) {
      showToast('error', err?.response?.data?.error || 'Failed to update release');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (release: AppReleaseItem) => {
    if (!window.confirm(`Delete release v${release.versionName} (${release.versionCode})? This removes the APK file from storage.`)) {
      return;
    }
    setDeletingId(release.id);
    try {
      const { data } = await adminApi.deleteAppRelease(release.id);
      if (data.success) {
        showToast('success', `Deleted v${release.versionName} (${release.versionCode})`);
        await loadReleases();
      }
    } catch (err: any) {
      showToast('error', err?.response?.data?.error || 'Failed to delete release');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Smartphone className="w-6 h-6 text-primary-400" />
            App Releases (APK Updates)
          </h1>
          <p className="text-sm text-dark-400 mt-1">
            Upload signed Android APKs or change the active download link dynamically. Users &amp; website links update automatically.
          </p>
        </div>
      </div>

      {toast && (
        <div
          className={`px-4 py-3 rounded-xl border text-sm font-medium ${
            toast.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-red-500/10 border-red-500/30 text-red-300'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Permanent Download Link Card */}
      <div className="bg-dark-900 border border-dark-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary-400">
            <Link2 className="w-3.5 h-3.5" />
            Permanent Download Link (Dynamic)
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-dark-400">Website URL:</span>
              <code className="text-sm font-mono text-white break-all">{PERMANENT_SITE_DOWNLOAD_URL}</code>
              <button
                type="button"
                onClick={() => copyText('perm-site', PERMANENT_SITE_DOWNLOAD_URL)}
                className="text-dark-400 hover:text-white"
                title="Copy website link"
              >
                {copiedKey === 'perm-site' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
            {BACKEND_ORIGIN && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-dark-400">Direct API URL:</span>
                <code className="text-xs font-mono text-dark-300 break-all">{PERMANENT_BACKEND_DOWNLOAD_URL}</code>
                <button
                  type="button"
                  onClick={() => copyText('perm-api', PERMANENT_BACKEND_DOWNLOAD_URL)}
                  className="text-dark-400 hover:text-white"
                  title="Copy API download link"
                >
                  {copiedKey === 'perm-api' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            )}
          </div>
          <p className="text-xs text-dark-400">
            {liveRelease ? (
              <>
                Currently live: <span className="text-emerald-400 font-semibold">v{liveRelease.versionName} (code {liveRelease.versionCode})</span>
                {liveRelease.fileSize > 0 ? ` · ${formatBytes(liveRelease.fileSize)}` : ''} &middot; Target:{' '}
                <span className="font-mono text-dark-300">{liveRelease.apkUrl}</span>
              </>
            ) : (
              <span className="text-amber-400">No active release uploaded yet.</span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => copyText('perm-main', PERMANENT_BACKEND_DOWNLOAD_URL)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-dark-800 hover:bg-dark-700 text-sm text-white transition-colors"
          >
            {copiedKey === 'perm-main' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            {copiedKey === 'perm-main' ? 'Copied' : 'Copy Link'}
          </button>
          {liveRelease && (
            <a
              href={PERMANENT_BACKEND_DOWNLOAD_URL}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary-600 hover:bg-primary-500 text-sm text-white transition-colors"
            >
              <Download className="w-4 h-4" />
              Test Download
            </a>
          )}
        </div>
      </div>

      {/* Publish Release Form */}
      <form
        onSubmit={handlePublish}
        className="bg-dark-900 border border-dark-800 rounded-xl p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            {publishMode === 'file' ? (
              <FileUp className="w-5 h-5 text-primary-400" />
            ) : (
              <Globe className="w-5 h-5 text-primary-400" />
            )}
            Publish New App Release
          </h2>

          <div className="inline-flex rounded-lg bg-dark-700/60 p-1 border border-dark-600/50 text-xs">
            <button
              type="button"
              onClick={() => setPublishMode('file')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                publishMode === 'file' ? 'bg-primary-600 text-white' : 'text-dark-400 hover:text-white'
              }`}
            >
              Upload Signed APK
            </button>
            <button
              type="button"
              onClick={() => setPublishMode('url')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                publishMode === 'url' ? 'bg-primary-600 text-white' : 'text-dark-400 hover:text-white'
              }`}
            >
              Custom / External Link
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {publishMode === 'file' ? (
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-dark-300 mb-1.5">
                Signed APK File (.apk)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept=".apk,application/vnd.android.package-archive"
                onChange={handleFileChange}
                disabled={uploading}
                className="block w-full text-sm text-dark-300 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-primary-600 file:text-white hover:file:bg-primary-500 cursor-pointer bg-dark-700/60 border border-dark-600/60 rounded-lg p-2"
              />
              {apkFile && (
                <div className="text-xs text-dark-400 mt-1 space-y-0.5">
                  <p>
                    Selected: <span className="text-white font-medium">{apkFile.name}</span> ({formatBytes(apkFile.size)})
                  </p>
                  {detectedApkMeta && (
                    <p className="text-emerald-400 font-medium">
                      Verified APK Manifest: {detectedApkMeta.packageName} &middot; v{detectedApkMeta.versionName} (versionCode {detectedApkMeta.versionCode})
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-dark-300 mb-1.5">
                  Direct APK Download URL * (https://...)
                </label>
                <input
                  type="url"
                  placeholder="https://cdn.navoapp.shop/releases/Navo_Live_v7.apk"
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  disabled={uploading}
                  required
                  className="w-full px-3 py-2 rounded-lg bg-dark-700/60 border border-dark-600/60 text-white text-sm focus:outline-none focus:border-primary-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-dark-300 mb-1.5">
                  SHA-256 Checksum (optional, 64 hex)
                </label>
                <input
                  type="text"
                  placeholder="Leave blank if unknown"
                  value={externalSha256}
                  onChange={(e) => setExternalSha256(e.target.value)}
                  disabled={uploading}
                  className="w-full px-3 py-2 rounded-lg bg-dark-700/60 border border-dark-600/60 text-white text-sm font-mono focus:outline-none focus:border-primary-500"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-dark-300 mb-1.5">
              Version Name *
            </label>
            <input
              type="text"
              placeholder="e.g. 1.3.3"
              value={versionName}
              onChange={(e) => setVersionName(e.target.value)}
              disabled={uploading}
              required
              className="w-full px-3 py-2 rounded-lg bg-dark-700/60 border border-dark-600/60 text-white text-sm focus:outline-none focus:border-primary-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-dark-300 mb-1.5">
              Version Code * (must match build.gradle &amp; be &gt; current)
            </label>
            <input
              type="number"
              min={1}
              value={versionCode}
              onChange={(e) => setVersionCode(parseInt(e.target.value || '0', 10))}
              disabled={uploading}
              required
              className="w-full px-3 py-2 rounded-lg bg-dark-700/60 border border-dark-600/60 text-white text-sm focus:outline-none focus:border-primary-500"
            />
            <p className="text-[11px] text-amber-400 mt-1">
              Must match the APK&apos;s internal versionCode in build.gradle, otherwise users will loop after installing.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-dark-300 mb-1.5">
              Min Supported Version Code
            </label>
            <input
              type="number"
              min={0}
              value={minSupportedVersionCode}
              onChange={(e) => setMinSupportedVersionCode(parseInt(e.target.value || '0', 10))}
              disabled={uploading}
              className="w-full px-3 py-2 rounded-lg bg-dark-700/60 border border-dark-600/60 text-white text-sm focus:outline-none focus:border-primary-500"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-dark-300 mb-1.5">
              Changelog / What&apos;s New
            </label>
            <textarea
              rows={3}
              placeholder="- Improved live stream stability&#10;- Bug fixes and performance improvements"
              value={changelog}
              onChange={(e) => setChangelog(e.target.value)}
              disabled={uploading}
              className="w-full px-3 py-2 rounded-lg bg-dark-700/60 border border-dark-600/60 text-white text-sm focus:outline-none focus:border-primary-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 pt-1">
          <label className="flex items-center gap-2 text-sm text-dark-200 cursor-pointer">
            <input
              type="checkbox"
              checked={forceUpdate}
              onChange={(e) => setForceUpdate(e.target.checked)}
              disabled={uploading}
              className="rounded border-dark-600 bg-dark-700 text-primary-600 focus:ring-primary-500"
            />
            <span className="flex items-center gap-1">
              <ShieldAlert className="w-4 h-4 text-amber-400" />
              Force Update (blocks app until updated)
            </span>
          </label>

          <label className="flex items-center gap-2 text-sm text-dark-200 cursor-pointer">
            <input
              type="checkbox"
              checked={sendNotification}
              onChange={(e) => setSendNotification(e.target.checked)}
              disabled={uploading}
              className="rounded border-dark-600 bg-dark-700 text-primary-600 focus:ring-primary-500"
            />
            <span>Send push, in-app &amp; live socket notification</span>
          </label>
        </div>

        {uploading && publishMode === 'file' && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-dark-300">
              <span>Uploading APK...</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="w-full h-2 bg-dark-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-primary-500 transition-all duration-200"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={uploading || (publishMode === 'file' ? !apkFile : !externalUrl.trim())}
            className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary-600 hover:bg-primary-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {uploading
              ? publishMode === 'file'
                ? `Uploading (${uploadProgress}%)`
                : 'Publishing...'
              : 'Publish Release'}
          </button>
        </div>
      </form>

      {/* Releases Table */}
      <div className="bg-dark-900 border border-dark-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-dark-800 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Release History</h2>
          <span className="text-xs text-dark-400">{releases.length} total</span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-dark-400 text-sm">Loading releases...</div>
        ) : releases.length === 0 ? (
          <div className="p-8 text-center text-dark-400 text-sm">No APK releases uploaded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="glass-table-head text-dark-400 text-xs uppercase border-b border-dark-700/60">
                <tr>
                  <th className="px-4 py-3">Version</th>
                  <th className="px-4 py-3">Download Target</th>
                  <th className="px-4 py-3">Size</th>
                  <th className="px-4 py-3">SHA-256</th>
                  <th className="px-4 py-3">Uploaded</th>
                  <th className="px-4 py-3">Active</th>
                  <th className="px-4 py-3">Force</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-dark-800">
                {releases.map((r) => (
                  <tr key={r.id} className="hover:bg-dark-800/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-white">
                        v{r.versionName}{' '}
                        <span className="text-xs font-normal text-dark-400">({r.versionCode})</span>
                      </div>
                      {r.changelog && (
                        <p className="text-xs text-dark-400 line-clamp-1 max-w-xs mt-0.5">{r.changelog}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 max-w-[200px]">
                      <div className="flex items-center gap-1.5 text-xs font-mono text-dark-300 truncate">
                        <span className="truncate" title={r.apkUrl}>{r.apkUrl}</span>
                        {r.apkUrl.startsWith('http') && (
                          <a href={r.apkUrl} target="_blank" rel="noreferrer" className="text-primary-400 shrink-0">
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-dark-300">{formatBytes(r.fileSize)}</td>
                    <td className="px-4 py-3">
                      {r.sha256 ? (
                        <div className="flex items-center gap-1.5 font-mono text-xs text-dark-300">
                          <span>{r.sha256.slice(0, 12)}...</span>
                          <button
                            type="button"
                            onClick={() => copyText(r.id, r.sha256)}
                            className="text-dark-400 hover:text-white"
                            title="Copy full SHA-256"
                          >
                            {copiedKey === r.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-dark-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-dark-400 text-xs">
                      {new Date(r.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleToggleField(r, 'isActive', !r.isActive)}
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                          r.isActive
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-dark-800 text-dark-400'
                        }`}
                      >
                        {r.isActive ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleToggleField(r, 'forceUpdate', !r.forceUpdate)}
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                          r.forceUpdate
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-dark-800 text-dark-400'
                        }`}
                      >
                        {r.forceUpdate ? 'Forced' : 'Optional'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(r)}
                          className="p-1.5 rounded-lg text-dark-300 hover:text-white hover:bg-dark-800"
                          title="Edit download link / changelog"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r)}
                          disabled={deletingId === r.id}
                          className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/10 disabled:opacity-50"
                          title="Delete release"
                        >
                          {deletingId === r.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Trash2 className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Release Modal */}
      {editingRelease && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md bg-dark-900 border border-dark-800 rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">
                Edit v{editingRelease.versionName} ({editingRelease.versionCode})
              </h3>
              <button
                type="button"
                onClick={() => setEditingRelease(null)}
                className="text-dark-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-dark-300 mb-1.5">
                Download Link (`apkUrl`)
              </label>
              <input
                type="text"
                value={editApkUrl}
                onChange={(e) => setEditApkUrl(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg bg-dark-700/60 border border-dark-600/60 text-white text-sm font-mono focus:outline-none focus:border-primary-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-dark-300 mb-1.5">
                SHA-256 Checksum (auto-cleared if link changes unless updated)
              </label>
              <input
                type="text"
                placeholder="64-char hex or blank"
                value={editSha256}
                onChange={(e) => setEditSha256(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-dark-700/60 border border-dark-600/60 text-white text-xs font-mono focus:outline-none focus:border-primary-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-dark-300 mb-1.5">
                Min Supported Version Code
              </label>
              <input
                type="number"
                min={0}
                value={editMinSupported}
                onChange={(e) => setEditMinSupported(parseInt(e.target.value || '0', 10))}
                className="w-full px-3 py-2 rounded-lg bg-dark-700/60 border border-dark-600/60 text-white text-sm focus:outline-none focus:border-primary-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-dark-300 mb-1.5">
                Changelog
              </label>
              <textarea
                rows={3}
                value={editChangelog}
                onChange={(e) => setEditChangelog(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-dark-700/60 border border-dark-600/60 text-white text-sm focus:outline-none focus:border-primary-500"
              />
            </div>

            <label className="flex items-center gap-2 text-sm text-dark-200 cursor-pointer">
              <input
                type="checkbox"
                checked={editForceUpdate}
                onChange={(e) => setEditForceUpdate(e.target.checked)}
                className="rounded border-dark-600 bg-dark-700 text-primary-600 focus:ring-primary-500"
              />
              <span>Force Update</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRelease(null)}
                className="px-4 py-2 rounded-lg bg-dark-800 text-sm text-dark-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-500 text-sm font-semibold text-white disabled:opacity-50"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
