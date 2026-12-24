import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import {
  EMBEDDING_DIM,
  validateAndNormalizeEmbedding,
  normalizeEmbedding,
  cosineSimilarity,
  faceVerificationService,
} from '../services/faceVerification.service';
import { isFaceVerified } from '../services/verification.service';
import { env } from '../config/env';

function makeUnitVector(seed: number): number[] {
  const vec = new Array<number>(EMBEDDING_DIM).fill(0);
  for (let i = 0; i < EMBEDDING_DIM; i++) {
    vec[i] = Math.sin(seed * (i + 1) * 0.13) + Math.cos((seed + 3) * (i + 1) * 0.07);
  }
  return normalizeEmbedding(vec);
}

test('validateAndNormalizeEmbedding produces unit-norm 128D SFace vector and rejects spoofed norms or wrong dims', () => {
  const vec = makeUnitVector(1);
  assert.equal(vec.length, 128);
  const norm = Math.sqrt(vec.reduce((s, x) => s + x * x, 0));
  assert.ok(Math.abs(norm - 1.0) < 1e-5);

  const unitValidated = validateAndNormalizeEmbedding(vec, true);
  assert.equal(unitValidated.length, 128);

  // Reject wrong dimension (e.g. 512 or 3)
  assert.throws(() => validateAndNormalizeEmbedding(new Array(512).fill(0.05), true), /128/);
  assert.throws(() => validateAndNormalizeEmbedding([1, 2, 3], true), /128/);

  // Reject non-unit norm spoofed vector when requireUnitNorm = true
  const spoofed = new Array<number>(128).fill(1);
  assert.throws(() => validateAndNormalizeEmbedding(spoofed, true), /L2 norm/);
});

test('cosineSimilarity accurately detects identical and orthogonal SFace embeddings', () => {
  const a = new Array<number>(128).fill(0);
  a[0] = 1;
  const b = new Array<number>(128).fill(0);
  b[1] = 1;

  assert.ok(Math.abs(cosineSimilarity(a, 1, a, 1) - 1.0) < 1e-6);
  assert.ok(Math.abs(cosineSimilarity(a, 1, b, 1) - 0.0) < 1e-6);
});

test('1:N duplicate cache blocks duplicate faces (>= 0.45 SFace threshold) and honors excludeUserId', async () => {
  const user1Emb = makeUnitVector(42);
  const nearlySameEmb = normalizeEmbedding(
    user1Emb.map((v, idx) => (idx < 8 ? v + 0.01 : v))
  );
  const orthogonalEmb = new Array<number>(128).fill(0);
  const rawOther = makeUnitVector(999);
  const dot = rawOther.reduce((acc, v, i) => acc + v * user1Emb[i], 0);
  for (let i = 0; i < 128; i++) {
    orthogonalEmb[i] = rawOther[i] - dot * user1Emb[i];
  }
  const distinctEmb = normalizeEmbedding(orthogonalEmb);

  faceVerificationService.upsertCache('test_user_1', '168001', user1Emb);

  const dupRes = await faceVerificationService.findDuplicate(nearlySameEmb);
  assert.equal(dupRes.isDuplicate, true);
  assert.equal(dupRes.matchedUserId, 'test_user_1');
  assert.ok(dupRes.similarity >= 0.45);

  const selfRes = await faceVerificationService.findDuplicate(nearlySameEmb, 'test_user_1');
  assert.equal(selfRes.isDuplicate, false);

  const uniqueRes = await faceVerificationService.findDuplicate(distinctEmb);
  assert.equal(uniqueRes.isDuplicate, false);

  faceVerificationService.removeFromCache('test_user_1');
});

test('fail-closed signup gatekeeper rejects missing selfie/token and expired tokens', async () => {
  await assert.rejects(
    () => faceVerificationService.verifyAndLockSignupFace({}),
    (err: any) => err?.statusCode === 400 && err?.code === 'FACE_VERIFICATION_REQUIRED'
  );

  const expiredToken = jwt.sign(
    { scope: 'face_signup', verificationId: 'v1', embeddingHash: 'abc' },
    env.jwtSecret,
    { expiresIn: -10 }
  );
  await assert.rejects(
    () => faceVerificationService.verifyAndLockSignupFace({ faceVerificationToken: expiredToken }),
    (err: any) => err?.statusCode === 401 && err?.code === 'FACE_VERIFICATION_EXPIRED'
  );
});

test('isFaceVerified preserves legacy verification flags while supporting new isFaceVerified boolean', () => {
  assert.equal(isFaceVerified({ role: 'user', isFaceVerified: true }), true);
  assert.equal(isFaceVerified({ role: 'user', verification: { faceVerified: true } }), true);
  assert.equal(isFaceVerified({ role: 'user', verification: { verified: true } }), true);
  assert.equal(isFaceVerified({ role: 'user', isFaceVerified: false, verification: { verified: false } }), false);
});
