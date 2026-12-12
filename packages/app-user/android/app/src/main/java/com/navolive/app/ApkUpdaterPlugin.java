package com.navolive.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.StatFs;
import android.provider.Settings;
import android.util.Log;

import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {
    private static final String TAG = "ApkUpdaterPlugin";
    private static final String DEFAULT_FILE_NAME = "Navo_Live_update.apk";
    private static final int MAX_REDIRECTS = 5;
    private static final int BUFFER_SIZE = 32 * 1024;
    private static final long MIN_FREE_BUFFER_BYTES = 10L * 1024L * 1024L;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean cancelled = new AtomicBoolean(false);
    private final AtomicBoolean downloading = new AtomicBoolean(false);

    private File getApksDir() {
        File dir = new File(getContext().getExternalFilesDir(null), "apks");
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return dir;
    }

    private String sanitizeFileName(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return DEFAULT_FILE_NAME;
        }
        String base = new File(raw.trim()).getName();
        base = base.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!base.toLowerCase(Locale.US).endsWith(".apk")) {
            base = base + ".apk";
        }
        return base.isEmpty() ? DEFAULT_FILE_NAME : base;
    }

    private void deleteStaleApks(File apksDir, String keepPartName) {
        File[] files = apksDir.listFiles();
        if (files == null) return;
        for (File f : files) {
            if (f.isFile()) {
                if (keepPartName != null && f.getName().equals(keepPartName)) {
                    continue;
                }
                //noinspection ResultOfMethodCallIgnored
                f.delete();
            }
        }
    }

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageManager pm = ctx.getPackageManager();
            PackageInfo pInfo;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pInfo = pm.getPackageInfo(ctx.getPackageName(), PackageManager.PackageInfoFlags.of(0));
            } else {
                pInfo = pm.getPackageInfo(ctx.getPackageName(), 0);
            }
            long versionCode = PackageInfoCompat.getLongVersionCode(pInfo);
            String versionName = pInfo.versionName != null ? pInfo.versionName : "1.0.0";

            JSObject res = new JSObject();
            res.put("versionCode", versionCode);
            res.put("versionName", versionName);
            res.put("packageName", ctx.getPackageName());
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to read package info: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        boolean allowed = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            allowed = getContext().getPackageManager().canRequestPackageInstalls();
        }
        JSObject res = new JSObject();
        res.put("allowed", allowed);
        call.resolve(res);
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent intent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getContext().getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
            JSObject res = new JSObject();
            res.put("opened", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Failed to open install settings: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelled.set(true);
        JSObject res = new JSObject();
        res.put("cancelled", true);
        call.resolve(res);
    }

    @PluginMethod
    public void cleanupOldApks(PluginCall call) {
        try {
            deleteStaleApks(getApksDir(), null);
            JSObject res = new JSObject();
            res.put("cleaned", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Cleanup failed: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void download(PluginCall call) {
        String urlStr = call.getString("url");
        if (urlStr == null || urlStr.trim().isEmpty()) {
            call.reject("Download URL is required", "INVALID_URL");
            return;
        }
        boolean isDebuggable = (getContext().getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        if (!isDebuggable && urlStr.trim().toLowerCase(Locale.US).startsWith("http://")) {
            call.reject("APK updates must be served over HTTPS in production", "INSECURE_URL");
            return;
        }
        if (downloading.get()) {
            call.reject("A download is already in progress", "DOWNLOAD_IN_PROGRESS");
            return;
        }

        final String expectedSha256 = call.getString("sha256", "").trim().toLowerCase(Locale.US);
        final String fileName = sanitizeFileName(call.getString("fileName", DEFAULT_FILE_NAME));
        final String partName = fileName + ".part";

        cancelled.set(false);
        downloading.set(true);

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                File apksDir = getApksDir();
                File partFile = new File(apksDir, partName);
                File finalFile = new File(apksDir, fileName);

                // Reuse already-downloaded APK if present and SHA-256 matches
                if (finalFile.exists() && finalFile.length() > 0 && !expectedSha256.isEmpty()) {
                    String existingSha = computeSha256(finalFile);
                    if (expectedSha256.equals(existingSha)) {
                        long len = finalFile.length();
                        emitProgress(100, len, len);
                        JSObject res = new JSObject();
                        res.put("fileName", fileName);
                        res.put("filePath", finalFile.getAbsolutePath());
                        res.put("sha256", existingSha);
                        res.put("size", len);
                        call.resolve(res);
                        return;
                    }
                }

                deleteStaleApks(apksDir, partName);
                long existingBytes = partFile.exists() ? partFile.length() : 0L;

                conn = openConnectionWithRedirects(urlStr.trim(), existingBytes);
                int status = conn.getResponseCode();

                boolean append = false;
                long totalBytes;
                long downloadedBytes = 0L;

                if (status == HttpURLConnection.HTTP_PARTIAL && existingBytes > 0) {
                    append = true;
                    downloadedBytes = existingBytes;
                    long remaining = conn.getContentLengthLong();
                    totalBytes = remaining > 0 ? existingBytes + remaining : -1L;
                } else if (status >= 200 && status < 300) {
                    if (partFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        partFile.delete();
                    }
                    totalBytes = conn.getContentLengthLong();
                } else if (status == 416 && existingBytes > 0) {
                    // Range not satisfiable (possibly already complete or server changed); restart fresh
                    conn.disconnect();
                    //noinspection ResultOfMethodCallIgnored
                    partFile.delete();
                    conn = openConnectionWithRedirects(urlStr.trim(), 0L);
                    status = conn.getResponseCode();
                    if (status < 200 || status >= 300) {
                        call.reject("Server returned HTTP " + status, "NETWORK_ERROR");
                        return;
                    }
                    totalBytes = conn.getContentLengthLong();
                } else {
                    call.reject("Server returned HTTP " + status, "NETWORK_ERROR");
                    return;
                }

                // Check available storage space
                StatFs statFs = new StatFs(apksDir.getAbsolutePath());
                long availableBytes = statFs.getAvailableBytes();
                long neededBytes = totalBytes > 0 ? (totalBytes - downloadedBytes + MIN_FREE_BUFFER_BYTES) : MIN_FREE_BUFFER_BYTES;
                if (availableBytes < neededBytes) {
                    call.reject("Insufficient storage space to download update", "INSUFFICIENT_STORAGE");
                    return;
                }

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(partFile, append)) {
                    byte[] buffer = new byte[BUFFER_SIZE];
                    int read;
                    long lastEmitTime = 0L;
                    int lastPercent = -1;

                    while ((read = in.read(buffer)) != -1) {
                        if (cancelled.get()) {
                            call.reject("Download cancelled", "CANCELLED");
                            return;
                        }
                        out.write(buffer, 0, read);
                        downloadedBytes += read;

                        int percent = totalBytes > 0
                                ? (int) Math.min(100L, (downloadedBytes * 100L) / totalBytes)
                                : 0;
                        long now = System.currentTimeMillis();
                        if (percent != lastPercent || now - lastEmitTime >= 200) {
                            lastPercent = percent;
                            lastEmitTime = now;
                            emitProgress(percent, downloadedBytes, totalBytes);
                        }
                    }
                    out.flush();
                }

                emitProgress(100, downloadedBytes, totalBytes > 0 ? totalBytes : downloadedBytes);

                // Verify SHA-256 checksum
                String actualSha256 = computeSha256(partFile);
                if (!expectedSha256.isEmpty() && !expectedSha256.equals(actualSha256)) {
                    //noinspection ResultOfMethodCallIgnored
                    partFile.delete();
                    call.reject(
                            "Downloaded APK checksum mismatch. Expected " + expectedSha256 + " but got " + actualSha256,
                            "HASH_MISMATCH"
                    );
                    return;
                }

                if (finalFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    finalFile.delete();
                }
                if (!partFile.renameTo(finalFile)) {
                    call.reject("Failed to finalize downloaded APK file", "IO_ERROR");
                    return;
                }

                JSObject res = new JSObject();
                res.put("fileName", fileName);
                res.put("filePath", finalFile.getAbsolutePath());
                res.put("sha256", actualSha256);
                res.put("size", finalFile.length());
                call.resolve(res);
            } catch (Exception e) {
                if (cancelled.get()) {
                    call.reject("Download cancelled", "CANCELLED");
                    return;
                }
                Log.e(TAG, "APK download failed", e);
                call.reject("Download failed: " + e.getMessage(), "NETWORK_ERROR", e);
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
                downloading.set(false);
            }
        });
    }

    @PluginMethod
    public void install(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (!getContext().getPackageManager().canRequestPackageInstalls()) {
                    call.reject("Permission to install unknown apps is required", "PERMISSION_REQUIRED");
                    return;
                }
            }

            String fileName = sanitizeFileName(call.getString("fileName", DEFAULT_FILE_NAME));
            File apkFile = new File(getApksDir(), fileName);
            if (!apkFile.exists() || apkFile.length() == 0) {
                call.reject("Downloaded APK file not found", "FILE_NOT_FOUND");
                return;
            }

            // Verify downloaded APK's internal packageName and versionCode before installing (prevents update loops)
            try {
                Context ctx = getContext();
                PackageManager pm = ctx.getPackageManager();
                PackageInfo installedInfo;
                PackageInfo archiveInfo;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    installedInfo = pm.getPackageInfo(ctx.getPackageName(), PackageManager.PackageInfoFlags.of(0));
                    archiveInfo = pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), PackageManager.PackageInfoFlags.of(0));
                } else {
                    installedInfo = pm.getPackageInfo(ctx.getPackageName(), 0);
                    archiveInfo = pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), 0);
                }
                if (archiveInfo != null) {
                    if (!ctx.getPackageName().equals(archiveInfo.packageName)) {
                        //noinspection ResultOfMethodCallIgnored
                        apkFile.delete();
                        call.reject("Downloaded APK package mismatch (" + archiveInfo.packageName + ")", "PACKAGE_MISMATCH");
                        return;
                    }
                    long installedCode = PackageInfoCompat.getLongVersionCode(installedInfo);
                    long archiveCode = PackageInfoCompat.getLongVersionCode(archiveInfo);
                    if (archiveCode <= installedCode) {
                        //noinspection ResultOfMethodCallIgnored
                        apkFile.delete();
                        call.reject(
                                "Downloaded APK (versionCode " + archiveCode + ") is not newer than installed app (versionCode " + installedCode + ").",
                                "APK_NOT_NEWER"
                        );
                        return;
                    }
                }
            } catch (Exception verifyEx) {
                Log.w(TAG, "Archive info pre-check skipped: " + verifyEx.getMessage());
            }

            Uri apkUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    apkFile
            );

            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(installIntent);

            JSObject res = new JSObject();
            res.put("started", true);
            call.resolve(res);
        } catch (Exception e) {
            Log.e(TAG, "Failed to launch APK installer", e);
            call.reject("Failed to launch installer: " + e.getMessage(), "INSTALL_ERROR", e);
        }
    }

    private void emitProgress(int percent, long downloaded, long total) {
        JSObject data = new JSObject();
        data.put("percent", percent);
        data.put("downloaded", downloaded);
        data.put("total", total);
        notifyListeners("downloadProgress", data);
    }

    private HttpURLConnection openConnectionWithRedirects(String urlStr, long rangeStart) throws Exception {
        String currentUrl = urlStr;
        for (int i = 0; i < MAX_REDIRECTS; i++) {
            URL url = new URL(currentUrl);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestMethod("GET");
            if (rangeStart > 0) {
                conn.setRequestProperty("Range", "bytes=" + rangeStart + "-");
            }
            conn.connect();

            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                    || code == HttpURLConnection.HTTP_MOVED_TEMP
                    || code == HttpURLConnection.HTTP_SEE_OTHER
                    || code == 307
                    || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.isEmpty()) {
                    throw new IllegalStateException("Redirect with empty Location header");
                }
                currentUrl = new URL(url, location).toString();
                continue;
            }
            return conn;
        }
        throw new IllegalStateException("Too many redirects while downloading APK");
    }

    private String computeSha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new BufferedInputStream(new FileInputStream(file))) {
            byte[] buf = new byte[BUFFER_SIZE];
            int n;
            while ((n = in.read(buf)) > 0) {
                digest.update(buf, 0, n);
            }
        }
        byte[] hash = digest.digest();
        StringBuilder sb = new StringBuilder(hash.length * 2);
        for (byte b : hash) {
            sb.append(String.format(Locale.US, "%02x", b));
        }
        return sb.toString();
    }
}
