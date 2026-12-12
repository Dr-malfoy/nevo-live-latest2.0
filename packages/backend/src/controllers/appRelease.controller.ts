import fs from 'fs';
import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import {
  createAppReleaseSchema,
  createExternalAppReleaseSchema,
  updateAppReleaseSchema,
  type AppReleaseDTO,
  type LatestReleaseResponse,
} from '@bogolive/shared';
import { AppRelease, type IAppReleaseDocument } from '../models';
import { apkStorageService } from '../services/apkStorage.service';
import { appReleaseNotificationService } from '../services/appReleaseNotification.service';
import { inspectApkManifest } from '../utils/apkManifest';
import { getIO } from '../socket';
import { sendError, sendPaginated, sendSuccess } from '../utils/response';

const EXPECTED_PACKAGE_NAME = process.env.ANDROID_APP_ID || 'com.navolive.app';

function toDTO(doc: IAppReleaseDocument): AppReleaseDTO {
  return {
    id: doc._id.toString(),
    versionCode: doc.versionCode,
    versionName: doc.versionName,
    apkUrl: doc.apkUrl,
    storageKey: doc.storageKey,
    sha256: doc.sha256,
    fileSize: doc.fileSize,
    changelog: doc.changelog || '',
    forceUpdate: Boolean(doc.forceUpdate),
    minSupportedVersionCode: doc.minSupportedVersionCode || 0,
    isActive: Boolean(doc.isActive),
    uploadedBy: doc.uploadedBy ? doc.uploadedBy.toString() : undefined,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt),
  };
}

function resolvePublicUrl(req: Request, url: string): string {
  if (!url) return url;
  if (/^https?:\/\//i.test(url)) return url;
  const protoHeader = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const proto = protoHeader.split(',')[0].trim();
  const host = req.get('host');
  if (!host) return url;
  return `${proto}://${host}${url.startsWith('/') ? '' : '/'}${url}`;
}

export const appReleaseController = {
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    const tempFilePath = req.file?.path;
    try {
      if (!req.file || !tempFilePath) {
        sendError(res, 'APK file is required (field name: "apk")', 400);
        return;
      }

      const parsed = createAppReleaseSchema.safeParse(req.body);
      if (!parsed.success) {
        await fs.promises.unlink(tempFilePath).catch(() => {});
        const firstIssue = parsed.error.issues[0];
        sendError(
          res,
          firstIssue ? `${firstIssue.path.join('.') || 'input'}: ${firstIssue.message}` : 'Invalid release payload',
          400,
          parsed.error.flatten()
        );
        return;
      }

      const { versionCode, versionName, changelog, forceUpdate, minSupportedVersionCode, isActive, sendNotification } =
        parsed.data;

      // Verify actual AndroidManifest.xml inside the APK so DB version NEVER mismatches APK binary (prevents infinite update loops)
      try {
        const manifest = inspectApkManifest(tempFilePath);
        if (manifest.packageName !== EXPECTED_PACKAGE_NAME) {
          await fs.promises.unlink(tempFilePath).catch(() => {});
          sendError(
            res,
            `Invalid APK package "${manifest.packageName}". Expected "${EXPECTED_PACKAGE_NAME}".`,
            400
          );
          return;
        }
        if (manifest.versionCode !== versionCode) {
          await fs.promises.unlink(tempFilePath).catch(() => {});
          sendError(
            res,
            `Version Code mismatch! This APK file was built with versionCode ${manifest.versionCode} (v${manifest.versionName}), but you entered versionCode ${versionCode}. They must match to prevent an infinite update loop.`,
            400
          );
          return;
        }
        if (manifest.versionName !== versionName) {
          await fs.promises.unlink(tempFilePath).catch(() => {});
          sendError(
            res,
            `Version Name mismatch! This APK file was built with versionName "${manifest.versionName}", but you entered "${versionName}".`,
            400
          );
          return;
        }
      } catch (manifestErr: any) {
        await fs.promises.unlink(tempFilePath).catch(() => {});
        sendError(
          res,
          `Invalid Android APK: ${manifestErr?.message || 'Could not read AndroidManifest.xml'}`,
          400
        );
        return;
      }

      const highest = await AppRelease.findOne().sort({ versionCode: -1 }).select('versionCode').lean();
      if (highest && versionCode <= highest.versionCode) {
        await fs.promises.unlink(tempFilePath).catch(() => {});
        sendError(
          res,
          `versionCode (${versionCode}) must be strictly greater than current highest (${highest.versionCode})`,
          409
        );
        return;
      }

      const stored = await apkStorageService.storeApk(
        tempFilePath,
        versionCode,
        req.file.originalname,
        req.file.mimetype
      );

      let doc: IAppReleaseDocument;
      try {
        doc = await AppRelease.create({
          versionCode,
          versionName,
          apkUrl: stored.apkUrl,
          storageKey: stored.storageKey,
          sha256: stored.sha256,
          fileSize: stored.fileSize,
          changelog,
          forceUpdate,
          minSupportedVersionCode,
          isActive,
          uploadedBy: req.user?.userId ? new mongoose.Types.ObjectId(req.user.userId) : undefined,
        });
      } catch (dbErr: any) {
        // Rollback stored file if DB insert fails so storage and DB remain consistent
        await apkStorageService.deleteApk(stored.storageKey).catch(() => {});
        if (dbErr?.code === 11000) {
          sendError(res, `Release with versionCode ${versionCode} already exists`, 409);
          return;
        }
        throw dbErr;
      }

      const notificationStatus =
        isActive && sendNotification
          ? await appReleaseNotificationService.notifyNewRelease(doc)
          : {
              fcm: { attempted: false, sentCount: 0, failedCount: 0, skippedReason: isActive ? 'Disabled by admin' : 'Release is inactive' },
              inApp: { attempted: false },
              socket: { attempted: false },
            };

      sendSuccess(
        res,
        {
          release: toDTO(doc),
          notificationStatus,
        },
        'App release uploaded successfully',
        201
      );
    } catch (err) {
      if (tempFilePath) {
        await fs.promises.unlink(tempFilePath).catch(() => {});
      }
      next(err);
    }
  },

  async createFromUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = createExternalAppReleaseSchema.safeParse(req.body);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        sendError(
          res,
          firstIssue ? `${firstIssue.path.join('.') || 'input'}: ${firstIssue.message}` : 'Invalid release payload',
          400,
          parsed.error.flatten()
        );
        return;
      }

      const {
        versionCode,
        versionName,
        apkUrl,
        sha256,
        fileSize,
        changelog,
        forceUpdate,
        minSupportedVersionCode,
        isActive,
        sendNotification,
      } = parsed.data;

      const highest = await AppRelease.findOne().sort({ versionCode: -1 }).select('versionCode').lean();
      if (highest && versionCode <= highest.versionCode) {
        sendError(
          res,
          `versionCode (${versionCode}) must be strictly greater than current highest (${highest.versionCode})`,
          409
        );
        return;
      }

      let doc: IAppReleaseDocument;
      try {
        doc = await AppRelease.create({
          versionCode,
          versionName,
          apkUrl,
          storageKey: 'external',
          sha256: (sha256 || '').toLowerCase(),
          fileSize: fileSize || 0,
          changelog,
          forceUpdate,
          minSupportedVersionCode,
          isActive,
          uploadedBy: req.user?.userId ? new mongoose.Types.ObjectId(req.user.userId) : undefined,
        });
      } catch (dbErr: any) {
        if (dbErr?.code === 11000) {
          sendError(res, `Release with versionCode ${versionCode} already exists`, 409);
          return;
        }
        throw dbErr;
      }

      const notificationStatus =
        isActive && sendNotification
          ? await appReleaseNotificationService.notifyNewRelease(doc)
          : {
              fcm: { attempted: false, sentCount: 0, failedCount: 0, skippedReason: isActive ? 'Disabled by admin' : 'Release is inactive' },
              inApp: { attempted: false },
              socket: { attempted: false },
            };

      sendSuccess(
        res,
        {
          release: toDTO(doc),
          notificationStatus,
        },
        'External APK release published successfully',
        201
      );
    } catch (err) {
      next(err);
    }
  },

  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));
      const skip = (page - 1) * limit;

      const [total, docs] = await Promise.all([
        AppRelease.countDocuments(),
        AppRelease.find().sort({ versionCode: -1 }).skip(skip).limit(limit),
      ]);

      sendPaginated(res, docs.map(toDTO), total, page, limit);
    } catch (err) {
      next(err);
    }
  },

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        sendError(res, 'Invalid release ID', 400);
        return;
      }

      const parsed = updateAppReleaseSchema.safeParse(req.body);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        sendError(
          res,
          firstIssue ? `${firstIssue.path.join('.') || 'input'}: ${firstIssue.message}` : 'Invalid update payload',
          400,
          parsed.error.flatten()
        );
        return;
      }

      const updateFields = {
        ...parsed.data,
        ...(parsed.data.sha256 !== undefined ? { sha256: parsed.data.sha256.toLowerCase() } : {}),
      };

      const updated = await AppRelease.findByIdAndUpdate(
        id,
        { $set: updateFields },
        { new: true, runValidators: true }
      );

      if (!updated) {
        sendError(res, 'App release not found', 404);
        return;
      }

      // Broadcast real-time update event whenever an active release is updated (e.g. Force toggled ON)
      if (
        updated.isActive &&
        (parsed.data.forceUpdate !== undefined ||
          parsed.data.isActive !== undefined ||
          parsed.data.apkUrl !== undefined ||
          parsed.data.minSupportedVersionCode !== undefined)
      ) {
        try {
          getIO().emit('app:update_available', {
            versionCode: updated.versionCode,
            versionName: updated.versionName,
            apkUrl: resolvePublicUrl(req, updated.apkUrl),
            sha256: updated.sha256,
            fileSize: updated.fileSize,
            changelog: updated.changelog || '',
            forceUpdate: Boolean(updated.forceUpdate),
            minSupportedVersionCode: updated.minSupportedVersionCode || 0,
            createdAt: updated.createdAt instanceof Date ? updated.createdAt.toISOString() : String(updated.createdAt),
          });
        } catch {
          // Socket may not be initialized
        }
      }

      sendSuccess(res, toDTO(updated), 'App release updated');
    } catch (err) {
      next(err);
    }
  },

  async remove(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        sendError(res, 'Invalid release ID', 400);
        return;
      }

      const doc = await AppRelease.findById(id);
      if (!doc) {
        sendError(res, 'App release not found', 404);
        return;
      }

      if (doc.isActive) {
        const activeCount = await AppRelease.countDocuments({ isActive: true });
        if (activeCount <= 1) {
          sendError(
            res,
            'Cannot delete the only active release. Upload or activate another release first.',
            409
          );
          return;
        }
      }

      await AppRelease.deleteOne({ _id: doc._id });
      await apkStorageService.deleteApk(doc.storageKey);

      sendSuccess(res, { id: doc._id.toString() }, 'App release deleted');
    } catch (err) {
      next(err);
    }
  },

  async getLatest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const release = await AppRelease.findOne({ isActive: true }).sort({ versionCode: -1 }).lean();
      if (!release) {
        sendError(res, 'No active app release found', 404);
        return;
      }

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const payload: LatestReleaseResponse = {
        versionCode: release.versionCode,
        versionName: release.versionName,
        apkUrl: resolvePublicUrl(req, release.apkUrl),
        sha256: release.sha256,
        fileSize: release.fileSize,
        changelog: release.changelog || '',
        forceUpdate: Boolean(release.forceUpdate),
        minSupportedVersionCode: release.minSupportedVersionCode || 0,
        createdAt: release.createdAt instanceof Date ? release.createdAt.toISOString() : String(release.createdAt),
      };

      sendSuccess(res, payload);
    } catch (err) {
      next(err);
    }
  },

  async downloadLatest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const release = await AppRelease.findOne({ isActive: true }).sort({ versionCode: -1 }).lean();
      if (!release) {
        sendError(res, 'No active app release found', 404);
        return;
      }

      // Remote / S3 URL -> 302 redirect
      if (apkStorageService.getDriver() === 's3' || /^https?:\/\//i.test(release.apkUrl)) {
        res.redirect(302, release.apkUrl);
        return;
      }

      // Local persistent disk -> stream with Range support
      const filePath = apkStorageService.getSafeLocalPath(release.storageKey);
      if (!fs.existsSync(filePath)) {
        sendError(res, 'Latest APK file is missing from storage', 404);
        return;
      }

      const stat = await fs.promises.stat(filePath);
      const totalSize = stat.size;

      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', 'attachment; filename="Navo_Live.apk"');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('X-App-Version-Code', String(release.versionCode));
      res.setHeader('X-App-Version-Name', release.versionName);
      res.setHeader('X-App-Sha256', release.sha256);

      const rangeHeader = req.headers.range;
      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
        if (!match) {
          res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
          return;
        }

        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(parseInt(match[2], 10), totalSize - 1) : totalSize - 1;

        if (isNaN(start) || isNaN(end) || start > end || start >= totalSize) {
          res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
          return;
        }

        const chunkSize = end - start + 1;
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
        res.setHeader('Content-Length', String(chunkSize));

        const stream = fs.createReadStream(filePath, { start, end });
        stream.on('error', next);
        stream.pipe(res);
        return;
      }

      res.status(200);
      res.setHeader('Content-Length', String(totalSize));
      const stream = fs.createReadStream(filePath);
      stream.on('error', next);
      stream.pipe(res);
    } catch (err) {
      next(err);
    }
  },
};
