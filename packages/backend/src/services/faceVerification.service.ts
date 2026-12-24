import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request } from 'express';
import jwt from 'jsonwebtoken';
import { User, Notification } from '../models';
import { env } from '../config/env';
import { AppError } from '../middleware/errorHandler';
import { auditService } from './audit.service';
import { uploadService } from './upload.service';
import { extractClientIp } from '../utils/requestInfo';
import { getIO } from '../socket';

export const EMBEDDING_DIM = 128;
const MIN_L2_NORM = 0.95;
const MAX_L2_NORM = 1.05;
const PENDING_TTL_MS = 15 * 60 * 1000; // 15 minutes
const BACKEND_TMP_DIR = path.resolve(__dirname, '../../.tmp');

interface CachedFaceRecord {
  userId: string;
  uid: string;
  embedding: Float32Array;
  rawArray: number[];
  norm: number;
}

interface PendingFaceVerification {
  verificationId: string;
  embedding: number[];
  embeddingHash: string;
  facePhotoUrl: string;
  createdAt: number;
}

interface DuplicateSearchResult {
  isDuplicate: boolean;
  similarity: number;
  matchedUserId?: string;
  matchedUid?: string;
}

const embeddingCache = new Map<string, CachedFaceRecord>();
const pendingVerifications = new Map<string, PendingFaceVerification>();
let cacheLoaded = false;
let cacheLoadPromise: Promise<void> | null = null;

function ensureTmpDir(): void {
  if (!fs.existsSync(BACKEND_TMP_DIR)) {
    fs.mkdirSync(BACKEND_TMP_DIR, { recursive: true });
  }
}

function prunePendingVerifications(): void {
  const cutoff = Date.now() - PENDING_TTL_MS;
  for (const [key, value] of pendingVerifications.entries()) {
    if (value.createdAt < cutoff) {
      pendingVerifications.delete(key);
    }
  }
}

function computeNorm(vec: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) {
    sum += vec[i] * vec[i];
  }
  return Math.sqrt(sum);
}

export function validateAndNormalizeEmbedding(raw: number[], requireUnitNorm = true): number[] {
  if (!Array.isArray(raw) || raw.length !== EMBEDDING_DIM) {
    throw new AppError(
      `Invalid face embedding vector length (expected ${EMBEDDING_DIM})`,
      400,
      'INVALID_EMBEDDING'
    );
  }
  for (let i = 0; i < raw.length; i++) {
    if (typeof raw[i] !== 'number' || !Number.isFinite(raw[i])) {
      throw new AppError('Face embedding contains invalid numeric values', 400, 'INVALID_EMBEDDING');
    }
  }
  const norm = computeNorm(raw);
  if (norm <= 1e-12) {
    throw new AppError('Face embedding vector has zero magnitude', 400, 'INVALID_EMBEDDING');
  }
  if (requireUnitNorm && (norm < MIN_L2_NORM || norm > MAX_L2_NORM)) {
    throw new AppError(
      `Face embedding integrity validation failed (L2 norm ${norm.toFixed(3)} out of bounds)`,
      400,
      'INVALID_EMBEDDING_NORM'
    );
  }
  return raw.map((v) => v / norm);
}

export const normalizeEmbedding = (raw: number[]): number[] => validateAndNormalizeEmbedding(raw, false);

export function hashEmbedding(embedding: number[]): string {
  const canonical = embedding.map((v) => Number(v.toFixed(6))).join(',');
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function cosineSimilarity(
  a: ArrayLike<number>,
  normA: number,
  b: ArrayLike<number>,
  normB: number
): number {
  if (a.length !== b.length || normA <= 1e-12 || normB <= 1e-12) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
  }
  return dot / (normA * normB);
}

async function saveBufferAsImageUrl(
  buffer: Buffer,
  originalname?: string,
  mimetype?: string
): Promise<string> {
  ensureTmpDir();
  const ext = mimetype?.includes('png') ? '.png' : '.jpg';
  const tempPath = path.join(
    BACKEND_TMP_DIR,
    `face_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`
  );
  fs.writeFileSync(tempPath, buffer);
  try {
    return await uploadService.uploadImage(
      tempPath,
      'verification',
      originalname || `face${ext}`,
      mimetype || 'image/jpeg'
    );
  } catch {
    if (fs.existsSync(tempPath)) {
      return await uploadService.saveLocal(tempPath, originalname || `face${ext}`, mimetype || 'image/jpeg');
    }
    return '';
  }
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

export const faceVerificationService = {
  async ensureCacheLoaded(forceReload = false): Promise<void> {
    if (cacheLoaded && !forceReload) return;
    if (cacheLoadPromise && !forceReload) return cacheLoadPromise;

    cacheLoadPromise = (async () => {
      try {
        const users = await User.find({
          isDeleted: { $ne: true },
          faceEmbedding: { $exists: true, $size: EMBEDDING_DIM },
        })
          .select('_id uid faceEmbedding')
          .lean();

        embeddingCache.clear();
        for (const u of users as any[]) {
          if (Array.isArray(u.faceEmbedding) && u.faceEmbedding.length === EMBEDDING_DIM) {
            const vec = Float32Array.from(u.faceEmbedding);
            const norm = computeNorm(vec);
            if (norm > 1e-12) {
              const userId = String(u._id);
              embeddingCache.set(userId, {
                userId,
                uid: u.uid || '',
                embedding: vec,
                rawArray: u.faceEmbedding,
                norm,
              });
            }
          }
        }
        cacheLoaded = true;
        console.log(`[FaceService] Loaded ${embeddingCache.size} SFace (128D) embeddings into memory cache`);
      } finally {
        cacheLoadPromise = null;
      }
    })();

    return cacheLoadPromise;
  },

  upsertCache(userId: string, uid: string, embedding: number[]): void {
    if (!Array.isArray(embedding) || embedding.length !== EMBEDDING_DIM) return;
    const vec = Float32Array.from(embedding);
    const norm = computeNorm(vec);
    if (norm <= 1e-12) return;
    embeddingCache.set(String(userId), {
      userId: String(userId),
      uid: uid || '',
      embedding: vec,
      rawArray: embedding,
      norm,
    });
    cacheLoaded = true;
  },

  removeFromCache(userId: string): void {
    embeddingCache.delete(String(userId));
  },

  async findDuplicate(embedding: number[], excludeUserId?: string): Promise<DuplicateSearchResult> {
    await this.ensureCacheLoaded();
    const target = Float32Array.from(embedding);
    const targetNorm = computeNorm(target);
    const threshold = env.faceService.similarityThreshold;

    let bestSim = -1;
    let matchedUserId: string | undefined;
    let matchedUid: string | undefined;

    for (const record of embeddingCache.values()) {
      if (excludeUserId && record.userId === String(excludeUserId)) {
        continue;
      }
      const sim = cosineSimilarity(target, targetNorm, record.embedding, record.norm);
      if (sim > bestSim) {
        bestSim = sim;
        matchedUserId = record.userId;
        matchedUid = record.uid;
      }
    }

    const isDuplicate = bestSim >= threshold;
    return {
      isDuplicate,
      similarity: Math.max(0, bestSim),
      matchedUserId: isDuplicate ? matchedUserId : undefined,
      matchedUid: isDuplicate ? matchedUid : undefined,
    };
  },

  async logDuplicateAttempt(params: {
    matchedUserId?: string;
    matchedUid?: string;
    similarity: number;
    identifierHint?: string;
    source: 'face_scan' | 'register' | 'profile_verification';
    req?: Request;
  }): Promise<void> {
    const ip = extractClientIp(params.req);
    const ua = String(params.req?.headers['user-agent'] || '').slice(0, 300);
    const simRounded = Number((params.similarity || 0).toFixed(4));

    console.warn(
      `[Security] Blocked duplicate face attempt (source=${params.source}, matchedUid=${params.matchedUid || 'unknown'}, sim=${simRounded}, ip=${ip})`
    );

    await auditService.logRichAudit({
      actorId: params.matchedUserId,
      module: 'security',
      action: 'duplicate_face_blocked',
      targetType: 'User',
      targetId: params.matchedUserId,
      details: {
        source: params.source,
        similarity: simRounded,
        matchedUid: params.matchedUid || null,
        identifierHint: params.identifierHint || null,
      },
      method: params.req?.method || 'POST',
      path: params.req?.originalUrl || '/api/auth/register',
      statusCode: 409,
      ip,
      userAgent: ua,
    });

    try {
      const admins = await User.find({ role: 'admin', isDeleted: { $ne: true } }).select('_id').lean();
      if (admins.length > 0) {
        const message = `Blocked duplicate face registration/verification attempt matching UID ${params.matchedUid || params.matchedUserId || 'unknown'} (SFace similarity: ${(simRounded * 100).toFixed(1)}%, IP: ${ip || 'unknown'}).`;
        await Promise.all(
          admins.map((admin: any) =>
            Notification.create({
              userId: admin._id,
              type: 'system',
              category: 'system',
              title: 'Security Alert: Duplicate Face Blocked',
              message,
              data: {
                event: 'duplicate_face_blocked',
                matchedUserId: params.matchedUserId,
                matchedUid: params.matchedUid,
                similarity: simRounded,
                ip,
              },
            }).catch(() => {})
          )
        );
      }

      try {
        getIO().emit('security:duplicate-face', {
          matchedUserId: params.matchedUserId,
          matchedUid: params.matchedUid,
          similarity: simRounded,
          source: params.source,
          ip,
          timestamp: new Date().toISOString(),
        });
      } catch {
        // socket not initialized
      }
    } catch {
      // non-fatal admin notification failure
    }
  },

  /**
   * Calls the lightweight Python OpenCV YuNet + SFace microservice (/extract-embedding)
   * with a 30-second timeout and automatic cold-start retry.
   */
  async extractEmbeddingFromSFace(
    imageBuffer: Buffer,
    originalname?: string,
    mimetype?: string
  ): Promise<number[]> {
    if (!imageBuffer || imageBuffer.length < 100) {
      throw new AppError('A clear front-facing selfie image is required.', 400, 'INVALID_IMAGE');
    }

    const mime = mimetype || 'image/jpeg';
    const fileName = originalname || 'selfie.jpg';
    const timeoutMs = env.faceService.timeoutMs || 30_000;
    const maxAttempts = 2;

    let lastError: any = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const form = new FormData();
      const blob = new Blob([new Uint8Array(imageBuffer)], { type: mime });
      form.append('file', blob, fileName);

      try {
        const response = await fetch(`${env.faceService.url}/extract-embedding`, {
          method: 'POST',
          body: form,
          signal: AbortSignal.timeout(timeoutMs),
        });
        const payload: any = await response.json().catch(() => null);

        if (response.ok && payload?.status === 'ok' && Array.isArray(payload?.embedding)) {
          return validateAndNormalizeEmbedding(payload.embedding, true);
        }

        if (isTransientStatus(response.status) && attempt < maxAttempts) {
          console.warn(
            `[FaceService] Transient HTTP ${response.status} from SFace service (attempt ${attempt}/${maxAttempts}), retrying after cold-start warmup...`
          );
          await fetch(`${env.faceService.url}/health`, {
            signal: AbortSignal.timeout(8_000),
          }).catch(() => {});
          await sleep(1500);
          continue;
        }

        if (response.status >= 400 && response.status < 500) {
          const msg =
            payload?.message ||
            payload?.detail ||
            'Face verification failed. Please ensure exactly one clear face is visible.';
          throw new AppError(msg, response.status, payload?.code || 'INVALID_FACE');
        }

        throw new AppError(
          payload?.message || 'Face AI service returned an unexpected error.',
          503,
          'FACE_SERVICE_UNAVAILABLE'
        );
      } catch (err: any) {
        if (err instanceof AppError && err.statusCode >= 400 && err.statusCode < 500) {
          throw err;
        }
        lastError = err;
        if (attempt < maxAttempts) {
          console.warn(
            `[FaceService] SFace call attempt ${attempt}/${maxAttempts} failed (${err?.message || err}), warming /health & retrying...`
          );
          await fetch(`${env.faceService.url}/health`, {
            signal: AbortSignal.timeout(8_000),
          }).catch(() => {});
          await sleep(1500);
          continue;
        }
      }
    }

    console.error('[FaceService] SFace microservice unreachable after retry:', lastError?.message || lastError);
    throw new AppError(
      'Face verification AI service is currently unavailable. Please try again in a few seconds.',
      503,
      'FACE_SERVICE_UNAVAILABLE'
    );
  },

  async verifyLiveSelfie(params: {
    imageBuffer: Buffer;
    originalname?: string;
    mimetype?: string;
    excludeUserId?: string;
    identifierHint?: string;
    req?: Request;
    source?: 'face_scan' | 'profile_verification';
  }): Promise<{
    status: 'unique';
    verified: true;
    faceVerificationToken: string;
    faceEmbedding: number[];
    facePhotoUrl: string;
  }> {
    const normalizedEmbedding = await this.extractEmbeddingFromSFace(
      params.imageBuffer,
      params.originalname,
      params.mimetype
    );

    const dupCheck = await this.findDuplicate(normalizedEmbedding, params.excludeUserId);
    if (dupCheck.isDuplicate) {
      await this.logDuplicateAttempt({
        matchedUserId: dupCheck.matchedUserId,
        matchedUid: dupCheck.matchedUid,
        similarity: dupCheck.similarity,
        identifierHint: params.identifierHint,
        source: params.source || 'face_scan',
        req: params.req,
      });
      throw new AppError(
        'Duplicate account detected. Only one account is allowed per person.',
        409,
        'DUPLICATE_FACE'
      );
    }

    const facePhotoUrl = await saveBufferAsImageUrl(
      params.imageBuffer,
      params.originalname,
      params.mimetype
    );

    prunePendingVerifications();
    const verificationId = crypto.randomUUID();
    const embeddingHash = hashEmbedding(normalizedEmbedding);

    pendingVerifications.set(verificationId, {
      verificationId,
      embedding: normalizedEmbedding,
      embeddingHash,
      facePhotoUrl,
      createdAt: Date.now(),
    });

    const faceVerificationToken = jwt.sign(
      {
        scope: 'face_signup',
        verificationId,
        embeddingHash,
      },
      env.jwtSecret,
      { expiresIn: '15m' }
    );

    return {
      status: 'unique',
      verified: true,
      faceVerificationToken,
      faceEmbedding: normalizedEmbedding,
      facePhotoUrl,
    };
  },

  /**
   * Fail-closed gatekeeper called during account signup (/api/auth/register).
   * Accepts a newly captured selfie image buffer (preferred) or a short-lived verified token,
   * validates the 128D SFace vector & L2 norm (~1.0), and blocks duplicates (>= 0.45) with HTTP 409.
   */
  async verifyAndLockSignupFace(params: {
    imageBuffer?: Buffer;
    originalname?: string;
    mimetype?: string;
    faceVerificationToken?: string;
    faceEmbedding?: number[];
    identifierHint?: string;
    req?: Request;
  }): Promise<{ verificationId?: string; embedding: number[]; facePhotoUrl: string }> {
    if (params.imageBuffer && params.imageBuffer.length >= 100) {
      const normalizedEmbedding = await this.extractEmbeddingFromSFace(
        params.imageBuffer,
        params.originalname,
        params.mimetype
      );

      await this.ensureCacheLoaded();
      const dupCheck = await this.findDuplicate(normalizedEmbedding);
      if (dupCheck.isDuplicate) {
        await this.logDuplicateAttempt({
          matchedUserId: dupCheck.matchedUserId,
          matchedUid: dupCheck.matchedUid,
          similarity: dupCheck.similarity,
          identifierHint: params.identifierHint,
          source: 'register',
          req: params.req,
        });
        throw new AppError(
          'Duplicate account detected. Only one account is allowed per person.',
          409,
          'DUPLICATE_FACE'
        );
      }

      const facePhotoUrl = await saveBufferAsImageUrl(
        params.imageBuffer,
        params.originalname,
        params.mimetype
      );

      return {
        embedding: normalizedEmbedding,
        facePhotoUrl,
      };
    }

    return this.validateSignupFaceVerification({
      faceVerificationToken: params.faceVerificationToken,
      faceEmbedding: params.faceEmbedding,
      identifierHint: params.identifierHint,
      req: params.req,
    });
  },

  async validateSignupFaceVerification(params: {
    faceVerificationToken?: string;
    faceEmbedding?: number[];
    identifierHint?: string;
    req?: Request;
  }): Promise<{ verificationId?: string; embedding: number[]; facePhotoUrl: string }> {
    const { faceVerificationToken, faceEmbedding } = params;

    if (!faceVerificationToken) {
      throw new AppError(
        'Live face verification is required before creating an account.',
        400,
        'FACE_VERIFICATION_REQUIRED'
      );
    }

    let decoded: any;
    try {
      decoded = jwt.verify(faceVerificationToken, env.jwtSecret);
    } catch {
      throw new AppError(
        'Live face verification expired. Please complete the live face scan again.',
        401,
        'FACE_VERIFICATION_EXPIRED'
      );
    }

    if (!decoded || decoded.scope !== 'face_signup' || !decoded.verificationId || !decoded.embeddingHash) {
      throw new AppError('Invalid face verification token.', 401, 'INVALID_FACE_TOKEN');
    }

    prunePendingVerifications();
    const pending = pendingVerifications.get(decoded.verificationId);
    let resolvedEmbedding: number[];
    let facePhotoUrl = '';

    if (pending) {
      resolvedEmbedding = validateAndNormalizeEmbedding(pending.embedding, true);
      facePhotoUrl = pending.facePhotoUrl;
    } else if (Array.isArray(faceEmbedding) && faceEmbedding.length === EMBEDDING_DIM) {
      const normalized = validateAndNormalizeEmbedding(faceEmbedding, true);
      if (hashEmbedding(normalized) !== decoded.embeddingHash) {
        throw new AppError(
          'Face verification integrity check failed. Please scan your face again.',
          401,
          'INVALID_FACE_TOKEN'
        );
      }
      resolvedEmbedding = normalized;
    } else {
      throw new AppError(
        'Face verification session expired. Please scan your face again.',
        401,
        'FACE_VERIFICATION_EXPIRED'
      );
    }

    await this.ensureCacheLoaded();
    const dupCheck = await this.findDuplicate(resolvedEmbedding);
    if (dupCheck.isDuplicate) {
      await this.logDuplicateAttempt({
        matchedUserId: dupCheck.matchedUserId,
        matchedUid: dupCheck.matchedUid,
        similarity: dupCheck.similarity,
        identifierHint: params.identifierHint,
        source: 'register',
        req: params.req,
      });
      throw new AppError(
        'Duplicate account detected. Only one account is allowed per person.',
        409,
        'DUPLICATE_FACE'
      );
    }

    return {
      verificationId: decoded.verificationId,
      embedding: resolvedEmbedding,
      facePhotoUrl,
    };
  },

  consumePendingVerification(verificationId?: string): void {
    if (verificationId) {
      pendingVerifications.delete(verificationId);
    }
  },
};
