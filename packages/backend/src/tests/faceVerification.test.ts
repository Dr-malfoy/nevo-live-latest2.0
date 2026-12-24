import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import {
  normalizeEmbedding,
  cosineSimilarity,
  faceVerificationService,
} from '../services/faceVerification.service';
import { isFaceVerified } from '../services/verification.service';
import { env } from '../config/env';

function makeUnitVector(seed: number): number[] {
  const vec = new Array<number>(512).fill(0);
  for (let i = 0; i < 512; i++) {
    vec[i] = Math.sin(seed * (i + 1) * 0.13) + Math.cos((seed + 3) * (i + 1) * 0.07);
  }
  return normalizeEmbedding(vec);
}

test('normalizeEmbedding produces unit-norm 512D vector and rejects malformed dimensions', () => {
  const vec = makeUnitVector(1);
  assert.equal(vec.length, 512);
  const norm = Math.sqrt(vec.reduce((s, x) => s + x * x, 0));
  assert.ok(Math.abs(norm - 1.0) < 1e-5);

  assert.throws(() => normalizeEmbedding([1, 2, 3]), /512/);
});

test('cosineSimilarity accurately detects identical and distinct embeddings', () => {
  const a = new Array<number>(512).fill(0);
  a[0] = 1;
  const b = new Array<number>(512).fill(0);
  b[1] = 1;

  assert.ok(Math.abs(cosineSimilarity(a, 1, a, 1) - 1.0) < 1e-6);
  assert.ok(Math.abs(cosineSimilarity(a, 1, b, 1) - 0.0) < 1e-6);
});

test('1:N duplicate cache blocks duplicate faces (> 0.60) and honors excludeUserId', async () => {
  const user1Emb = makeUnitVector(42);
  const nearlySameEmb = normalizeEmbedding(
    user1Emb.map((v, idx) => (idx < 10 ? v + 0.01 : v))
  );
  const orthogonalEmb = new Array<number>(512).fill(0);
  // Construct vector orthogonal to user1Emb via Gram-Schmidt on index 0..511
  const rawOther = makeUnitVector(999);
  const dot = rawOther.reduce((acc, v, i) => acc + v * user1Emb[i], 0);
  for (let i = 0; i < 512; i++) {
    orthogonalEmb[i] = rawOther[i] - dot * user1Emb[i];
  }
  const distinctEmb = normalizeEmbedding(orthogonalEmb);

  faceVerificationService.upsertCache('test_user_1', '168001', user1Emb);

  const dupRes = await faceVerificationService.findDuplicate(nearlySameEmb);
  assert.equal(dupRes.isDuplicate, true);
  assert.equal(dupRes.matchedUserId, 'test_user_1');
  assert.ok(dupRes.similarity > 0.60);

  const selfRes = await faceVerificationService.findDuplicate(nearlySameEmb, 'test_user_1');
  assert.equal(selfRes.isDuplicate, false);

  const uniqueRes = await faceVerificationService.findDuplicate(distinctEmb);
  assert.equal(uniqueRes.isDuplicate, false);

  faceVerificationService.removeFromCache('test_user_1');
});

test('validateSignupFaceVerification rejects missing or expired tokens', async () => {
  await assert.rejects(
    () => faceVerificationService.validateSignupFaceVerification({}),
    (err: any) => err?.statusCode === 400 && err?.code === 'FACE_VERIFICATION_REQUIRED'
  );

  const expiredToken = jwt.sign(
    { scope: 'face_signup', verificationId: 'v1', embeddingHash: 'abc' },
    env.jwtSecret,
    { expiresIn: -10 }
  );
  await assert.rejects(
    () => faceVerificationService.validateSignupFaceVerification({ faceVerificationToken: expiredToken }),
    (err: any) => err?.statusCode === 401 && err?.code === 'FACE_VERIFICATION_EXPIRED'
  );
});

test('isFaceVerified preserves legacy verification flags while supporting new isFaceVerified boolean', () => {
  assert.equal(isFaceVerified({ role: 'user', isFaceVerified: true }), true);
  assert.equal(isFaceVerified({ role: 'user', verification: { faceVerified: true } }), true);
  assert.equal(isFaceVerified({ role: 'user', verification: { verified: true } }), true);
  assert.equal(isFaceVerified({ role: 'user', isFaceVerified: false, verification: { verified: false } }), false);
});
