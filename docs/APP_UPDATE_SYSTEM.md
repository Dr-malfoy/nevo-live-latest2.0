# Navo Live In-App APK Update System

## Architecture Overview

1. **Shared (`@bogolive/shared`)**:
   - `AppReleaseDTO`, `LatestReleaseResponse`, `ReleaseNotificationStatus`
   - Zod schemas `createAppReleaseSchema` & `updateAppReleaseSchema`
2. **Backend (`@bogolive/backend`)**:
   - **Storage Adapter** (`src/services/apkStorage.service.ts`):
     - `APK_STORAGE_DRIVER=local|s3`.
     - Streams uploads to `os.tmpdir()` via `multer.diskStorage` (never buffers 30–150 MB APKs in RAM).
     - Validates `.apk` extension, MIME (`application/vnd.android.package-archive` or `application/octet-stream`), ZIP magic bytes (`PK\x03\x04`), and max size (`APK_MAX_SIZE_MB`, default 300).
     - Computes SHA-256 by streaming and stores as `Navo_Live_v{versionCode}.apk` (old versions kept for rollback).
     - *Note on Cloudinary*: Cloudinary is intentionally NOT used for APKs because free/standard plans cap raw file sizes (often 10–100 MB).
   - **Database** (`src/models/AppRelease.ts`):
     - Enforces unique, strictly increasing `versionCode`.
   - **Routes**:
     - Admin (`authenticate` + `requireAdmin`): `POST /api/admin/app-releases`, `GET /api/admin/app-releases`, `PATCH /api/admin/app-releases/:id`, `DELETE /api/admin/app-releases/:id`.
     - Public (rate-limited): `GET /api/app/latest`, `GET /download/latest.apk` (302 redirect for S3, Range-capable attachment stream for local).
   - **Notifications** (`src/services/appReleaseNotification.service.ts`):
     - Sends FCM multicast push (chunked in 500s, deactivates invalid tokens), creates a single broadcast `OfficialNotification` record, and emits Socket.IO `app:update_available`. Failures are isolated and never fail the upload.
3. **Admin Panel (`@bogolive/app-admin`)**:
   - `/app-releases` page with permanent link card, upload progress bar, **Custom / External APK Link** mode, inline **Edit Link / Changelog** modal, release history table, active/force toggles, and delete confirmation.
4. **Android Native (`packages/app-user/android`)**:
   - `ApkUpdaterPlugin.java` registered in `MainActivity.java` before `super.onCreate`.
   - Uses `HttpURLConnection` with redirect & HTTP `Range` resume support, `StatFs` free-space check, SHA-256 verification before install, `FileProvider` (`${applicationId}.fileprovider`) + `REQUEST_INSTALL_PACKAGES` permission flow.
5. **User App (`@bogolive/app-user`)**:
   - Runs update logic **only** on `Capacitor.getPlatform() === 'android'`.
   - Auto-checks on launch, resume (throttled to 30 min), `app:update_available` socket event, and `app_update` push tap.
   - Profile page includes an **About** card with version info, manual check, changelog, and Terms/Privacy links.

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `APK_STORAGE_DRIVER` | `local` | `local` or `s3` |
| `APK_UPLOAD_DIR` | `./packages/backend/uploads/apks` | Must be a **persistent disk/volume** if using `local` (ephemeral disks like Render free tier wipe on redeploy!) |
| `APK_MAX_SIZE_MB` | `300` | Max APK upload size in MB |
| `PUBLIC_SITE_URL` | `https://www.navoapp.shop` | Base URL shown in Admin Panel |
| `S3_ENDPOINT` | — | S3 / Cloudflare R2 / MinIO endpoint |
| `S3_BUCKET` | — | Bucket name |
| `S3_REGION` | `auto` | Region (`auto` for R2) |
| `S3_ACCESS_KEY_ID` | — | Access key |
| `S3_SECRET_ACCESS_KEY` | — | Secret key |
| `S3_PUBLIC_BASE_URL` | — | Public CDN/bucket base URL (no trailing slash) |

---

## How to Release a New Version

1. **Bump version** in `packages/app-user/android/app/build.gradle`:
   - Increment `versionCode` (e.g. `6` -> `7`)
   - Update `versionName` (e.g. `"1.3.2"` -> `"1.3.3"`)
2. **Build & sign** with the **SAME** release keystore (`nevo-release-key.jks`):
   ```bash
   npm run build -w packages/app-user
   cd packages/app-user && npx cap sync android
   cd android && ./gradlew assembleRelease
   ```
   > **CRITICAL:** Back up `nevo-release-key.jks` and its passwords securely! Losing the keystore prevents users from updating in-place.
3. **Upload in Admin Panel**:
   - Open **App Releases** in `@bogolive/app-admin`.
   - Select the signed `Navo Live.apk`, enter `versionName`, `versionCode`, changelog, and click **Publish Release**.

---

## Rollback

- In Admin Panel → **App Releases**, toggle **Active** OFF on the broken release.
- Ensure the previous working release has **Active** ON.
- `/api/app/latest` and `/download/latest.apk` immediately serve the highest active release.

---

## Website Download Button (External HTML Snippet)

If `navoapp.shop` is hosted separately from this monorepo, use this permanent link and optional live-version script:

```html
<a id="navo-download-btn" href="https://www.navoapp.shop/download/latest.apk" download="Navo_Live.apk">
  Download Navo Live APK
</a>
<p id="navo-version-info"></p>
<script>
  fetch('https://www.navoapp.shop/api/app/latest')
    .then(r => r.json())
    .then(({ success, data }) => {
      if (success && data) {
        const mb = (data.fileSize / (1024 * 1024)).toFixed(1);
        document.getElementById('navo-version-info').textContent =
          `Version ${data.versionName} (${mb} MB)`;
      }
    })
    .catch(() => {});
</script>
```

---

## Troubleshooting

- **"App not installed" on Android**:
  1. The new APK was signed with a **different keystore** than the installed app. Always use `nevo-release-key.jks`.
  2. The new APK has a **lower or equal `versionCode`** than the currently installed app.
- **Download wiped after Render deploy**:
  - Render's default filesystem is ephemeral. Either mount a Persistent Disk at `APK_UPLOAD_DIR` or switch to `APK_STORAGE_DRIVER=s3` (Cloudflare R2 / AWS S3).
- **Production HTTPS**:
  - Keep `android:usesCleartextTraffic="false"` in production builds and serve both API and APK over HTTPS.
