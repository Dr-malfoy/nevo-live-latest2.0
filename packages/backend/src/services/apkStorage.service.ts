import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { env } from '../config/env';
import { AppError } from '../middleware/errorHandler';

const ALLOWED_APK_MIMES = new Set([
  'application/vnd.android.package-archive',
  'application/octet-stream',
]);

// Standard ZIP local file header magic bytes: PK\x03\x04
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

export interface StoredApkResult {
  storageKey: string;
  apkUrl: string;
  sha256: string;
  fileSize: number;
  driver: 'local' | 's3';
}

export function buildApkFileName(versionCode: number): string {
  const safeCode = Math.floor(Number(versionCode));
  if (!Number.isFinite(safeCode) || safeCode <= 0) {
    throw new AppError('Invalid versionCode for APK filename', 400);
  }
  return `Navo_Live_v${safeCode}.apk`;
}

export function validateApkUploadMeta(originalname?: string, mimetype?: string): void {
  const ext = path.extname(originalname || '').toLowerCase();
  if (ext !== '.apk') {
    throw new AppError('Invalid file extension. Only .apk files are allowed.', 400);
  }

  const mime = (mimetype || '').toLowerCase().split(';')[0].trim();
  if (!ALLOWED_APK_MIMES.has(mime)) {
    throw new AppError(
      `Invalid MIME type (${mime || 'unknown'}). Expected application/vnd.android.package-archive or application/octet-stream.`,
      400
    );
  }
}

export async function verifyApkMagicBytes(filePath: string): Promise<void> {
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(4);
    const { bytesRead } = await handle.read(buffer, 0, 4, 0);
    if (bytesRead < 4 || !buffer.equals(ZIP_MAGIC)) {
      throw new AppError('Invalid APK file: missing ZIP/APK magic header (PK\\x03\\x04).', 400);
    }
  } finally {
    await handle.close();
  }
}

export async function computeFileSha256(filePath: string): Promise<{ sha256: string; fileSize: number }> {
  const stat = await fs.promises.stat(filePath);
  const sha256 = await new Promise<string>((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', (err) => reject(err));
  });
  return { sha256, fileSize: stat.size };
}

function getS3Client(): S3Client {
  const { endpoint, region, accessKeyId, secretAccessKey, bucket, publicBaseUrl } = env.apkStorage.s3;
  if (!bucket || !accessKeyId || !secretAccessKey || !publicBaseUrl) {
    throw new AppError(
      'S3 APK storage is selected (APK_STORAGE_DRIVER=s3) but S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, or S3_PUBLIC_BASE_URL is missing.',
      500
    );
  }

  return new S3Client({
    region: region || 'auto',
    ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
}

async function moveFileToDestination(srcPath: string, destPath: string): Promise<void> {
  try {
    await fs.promises.rename(srcPath, destPath);
  } catch (err: any) {
    if (err?.code === 'EXDEV') {
      await new Promise<void>((resolve, reject) => {
        const readStream = fs.createReadStream(srcPath);
        const writeStream = fs.createWriteStream(destPath);
        readStream.on('error', reject);
        writeStream.on('error', reject);
        writeStream.on('finish', resolve);
        readStream.pipe(writeStream);
      });
      await fs.promises.unlink(srcPath).catch(() => {});
    } else {
      throw err;
    }
  }
}

export const apkStorageService = {
  getDriver(): 'local' | 's3' {
    return env.apkStorage.driver;
  },

  getLocalDir(): string {
    return env.apkStorage.uploadDir;
  },

  getSafeLocalPath(storageKey: string): string {
    const safeName = path.basename(storageKey);
    if (!safeName || safeName !== storageKey || !/^Navo_Live_v\d+\.apk$/.test(safeName)) {
      throw new AppError('Invalid APK storage key', 400);
    }
    return path.join(env.apkStorage.uploadDir, safeName);
  },

  async storeApk(
    tempFilePath: string,
    versionCode: number,
    originalname?: string,
    mimetype?: string
  ): Promise<StoredApkResult> {
    try {
      validateApkUploadMeta(originalname, mimetype);
      await verifyApkMagicBytes(tempFilePath);
      const { sha256, fileSize } = await computeFileSha256(tempFilePath);

      const maxBytes = env.apkStorage.maxSizeMb * 1024 * 1024;
      if (fileSize > maxBytes) {
        throw new AppError(`APK exceeds maximum allowed size of ${env.apkStorage.maxSizeMb} MB.`, 400);
      }

      const fileName = buildApkFileName(versionCode);
      const driver = env.apkStorage.driver;

      if (driver === 's3') {
        const s3 = getS3Client();
        const storageKey = `apks/${fileName}`;
        const stream = fs.createReadStream(tempFilePath);
        await s3.send(
          new PutObjectCommand({
            Bucket: env.apkStorage.s3.bucket,
            Key: storageKey,
            Body: stream,
            ContentLength: fileSize,
            ContentType: 'application/vnd.android.package-archive',
            ContentDisposition: 'attachment; filename="Navo_Live.apk"',
          })
        );
        await fs.promises.unlink(tempFilePath).catch(() => {});
        const apkUrl = `${env.apkStorage.s3.publicBaseUrl}/${storageKey}`;
        return { storageKey, apkUrl, sha256, fileSize, driver: 's3' };
      }

      // Local persistent disk driver
      await fs.promises.mkdir(env.apkStorage.uploadDir, { recursive: true });
      const destPath = path.join(env.apkStorage.uploadDir, fileName);
      await moveFileToDestination(tempFilePath, destPath);
      const apkUrl = `/uploads/apks/${fileName}`;
      return { storageKey: fileName, apkUrl, sha256, fileSize, driver: 'local' };
    } catch (error) {
      await fs.promises.unlink(tempFilePath).catch(() => {});
      throw error;
    }
  },

  async deleteApk(storageKey: string): Promise<void> {
    if (!storageKey || storageKey === 'external') return;
    if (env.apkStorage.driver === 's3' || storageKey.startsWith('apks/')) {
      try {
        const s3 = getS3Client();
        await s3.send(
          new DeleteObjectCommand({
            Bucket: env.apkStorage.s3.bucket,
            Key: storageKey,
          })
        );
      } catch (err) {
        console.warn('[ApkStorage] Failed to delete S3 object:', storageKey, (err as Error).message);
      }
      return;
    }

    try {
      const localPath = this.getSafeLocalPath(storageKey);
      if (fs.existsSync(localPath)) {
        await fs.promises.unlink(localPath);
      }
    } catch (err) {
      console.warn('[ApkStorage] Failed to delete local APK:', storageKey, (err as Error).message);
    }
  },
};
