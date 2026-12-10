import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { requirePermission } from '../middleware/adminRbac';
import { authenticate } from '../middleware/auth';
import { sanitizeAuditData } from '../middleware/adminAudit';
import { signToken } from '../utils/jwt';
import {
  adminUserService,
  assertNotProtectedTarget,
  maskEmail,
  maskPhone,
  validateStrongPassword,
} from '../services/adminUser.service';
import {
  User,
  LiveStream,
  Room,
  Agency,
  WithdrawalRequest,
  SellRequest,
  PurchaseOrder,
  AgentPurchaseOrder,
} from '../models';
import { auditService } from '../services/audit.service';

function createMockRes() {
  const res: any = {
    statusCode: 200,
    headersSent: false,
    body: null,
    locals: {},
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      this.headersSent = true;
      return this;
    },
  };
  return res;
}

function stubUserFindByIdChain(doc: any) {
  const original = User.findById;
  (User as any).findById = () => ({
    select() {
      return this;
    },
    populate() {
      return this;
    },
    async lean() {
      return doc;
    },
    then(resolve: any, reject: any) {
      return Promise.resolve(doc).then(resolve, reject);
    },
  });
  return () => {
    (User as any).findById = original;
  };
}

// ── 1. Permission Denial Tests ────────────────────────────────────────
test('employee with only users.view is denied edit, ban, delete, and resetPassword (403)', async () => {
  const empId = new mongoose.Types.ObjectId().toString();
  const restore = stubUserFindByIdChain({
    _id: empId,
    uid: '168900',
    nickname: 'Support Agent',
    role: 'admin',
    isAdmin: true,
    adminLevel: 'employee',
    adminPermissions: ['users.view'],
    isBanned: false,
    adminDisabled: false,
  });

  try {
    // Allowed: users.view
    const resView = createMockRes();
    let viewNext = false;
    await requirePermission(['users', 'users.view'])(
      { user: { userId: empId } } as any,
      resView,
      () => {
        viewNext = true;
      }
    );
    assert.equal(viewNext, true);

    // Denied: edit, ban, delete, resetPassword
    for (const perm of ['users.edit', 'users.ban', 'users.delete', 'users.resetPassword']) {
      const res = createMockRes();
      let called = false;
      await requirePermission(perm)(
        { user: { userId: empId } } as any,
        res,
        () => {
          called = true;
        }
      );
      assert.equal(called, false, `Expected employee to be denied ${perm}`);
      assert.equal(res.statusCode, 403);
    }
  } finally {
    restore();
  }
});

test('Super Admin passes all granular user action permissions', async () => {
  const superId = new mongoose.Types.ObjectId().toString();
  const restore = stubUserFindByIdChain({
    _id: superId,
    uid: '168000',
    nickname: 'Super Admin',
    role: 'admin',
    isAdmin: true,
    adminLevel: 'super_admin',
    isBanned: false,
    adminDisabled: false,
  });

  try {
    for (const perm of ['users.view', 'users.edit', 'users.ban', 'users.delete', 'users.resetPassword']) {
      const res = createMockRes();
      let called = false;
      await requirePermission(perm)(
        { user: { userId: superId } } as any,
        res,
        () => {
          called = true;
        }
      );
      assert.equal(called, true, `Expected Super Admin to pass ${perm}`);
    }
  } finally {
    restore();
  }
});

// ── 2. Protecting Super Admin, Admin Accounts & Self ──────────────────
test('assertNotProtectedTarget blocks self, Super Admin, and employee admin accounts', () => {
  const actor = { userId: '65f000000000000000000001', isSuperAdmin: true };

  // Self
  assert.throws(
    () => assertNotProtectedTarget(actor, { _id: '65f000000000000000000001', role: 'user', isAdmin: false }),
    /own account/i
  );

  // Super Admin
  assert.throws(
    () =>
      assertNotProtectedTarget(actor, {
        _id: '65f000000000000000000002',
        role: 'admin',
        isAdmin: true,
        adminLevel: 'super_admin',
      }),
    /Protected admin/i
  );

  // Admin employee
  assert.throws(
    () =>
      assertNotProtectedTarget(actor, {
        _id: '65f000000000000000000003',
        role: 'admin',
        isAdmin: false,
        adminLevel: 'employee',
      }),
    /Protected admin/i
  );

  // Normal user passes
  assert.doesNotThrow(() =>
    assertNotProtectedTarget(actor, {
      _id: '65f000000000000000000004',
      role: 'user',
      isAdmin: false,
    })
  );
});

// ── 3. Main-App Auth Middleware Blocks Banned, Deleted & Revoked Tokens ─
test('authenticate middleware rejects banned users (403), deleted users (401), and revoked JWTs (401)', async () => {
  const userId = new mongoose.Types.ObjectId().toString();
  const token = signToken({
    userId,
    uid: '168555',
    role: 'user',
    isAgent: false,
    isAdmin: false,
  });

  // Banned user -> 403
  let restore = stubUserFindByIdChain({ _id: userId, isBanned: true, isDeleted: false });
  try {
    const res = createMockRes();
    let passed = false;
    await authenticate(
      { headers: { authorization: `Bearer ${token}` } } as any,
      res,
      () => {
        passed = true;
      }
    );
    assert.equal(passed, false);
    assert.equal(res.statusCode, 403);
    assert.match(String(res.body?.error), /banned/i);
  } finally {
    restore();
  }

  // Soft-deleted user -> 401
  restore = stubUserFindByIdChain({ _id: userId, isBanned: false, isDeleted: true });
  try {
    const res = createMockRes();
    let passed = false;
    await authenticate(
      { headers: { authorization: `Bearer ${token}` } } as any,
      res,
      () => {
        passed = true;
      }
    );
    assert.equal(passed, false);
    assert.equal(res.statusCode, 401);
  } finally {
    restore();
  }

  // Token revoked via tokenValidAfter (future timestamp after iat) -> 401
  restore = stubUserFindByIdChain({
    _id: userId,
    isBanned: false,
    isDeleted: false,
    tokenValidAfter: new Date(Date.now() + 60_000),
  });
  try {
    const res = createMockRes();
    let passed = false;
    await authenticate(
      { headers: { authorization: `Bearer ${token}` } } as any,
      res,
      () => {
        passed = true;
      }
    );
    assert.equal(passed, false);
    assert.equal(res.statusCode, 401);
  } finally {
    restore();
  }

  // Active non-banned user -> passes
  const origUpdateOne = User.updateOne;
  (User as any).updateOne = () => Promise.resolve({ modifiedCount: 1 });
  restore = stubUserFindByIdChain({ _id: userId, isBanned: false, isDeleted: false });
  try {
    const res = createMockRes();
    let passed = false;
    await authenticate(
      { headers: { authorization: `Bearer ${token}` } } as any,
      res,
      () => {
        passed = true;
      }
    );
    assert.equal(passed, true);
  } finally {
    restore();
    (User as any).updateOne = origUpdateOne;
  }
});

// ── 4. Delete Blocked with Pending Withdrawal & Confirmation Mismatch ──
test('softDeleteUser blocks on confirmation mismatch and on pending withdrawal without forceConfirm', async () => {
  const targetId = new mongoose.Types.ObjectId();
  const actor = { userId: new mongoose.Types.ObjectId().toString(), name: 'Admin', isSuperAdmin: true };

  const fakeUser: any = {
    _id: targetId,
    uid: '168777',
    nickname: 'Alice',
    phone: '+8801712345678',
    email: 'alice@example.com',
    diamonds: 5000,
    coins: 0,
    tickets: 0,
    role: 'user',
    isAdmin: false,
    isBanned: false,
    isDeleted: false,
    async save() {
      return this;
    },
  };

  const restoreFind = stubUserFindByIdChain(fakeUser);
  const origWdFind = WithdrawalRequest.find;
  const origSellFind = SellRequest.find;
  const origPoCount = PurchaseOrder.countDocuments;
  const origApoCount = AgentPurchaseOrder.countDocuments;
  const origStreamCount = LiveStream.countDocuments;
  const origAgencyFind = Agency.findOne;

  (WithdrawalRequest as any).find = () => ({
    select: () => ({
      lean: async () => [{ amount: 10000, amountBdt: 500, currency: 'coin', status: 'pending' }],
    }),
  });
  (SellRequest as any).find = () => ({ select: () => ({ lean: async () => [] }) });
  (PurchaseOrder as any).countDocuments = async () => 0;
  (AgentPurchaseOrder as any).countDocuments = async () => 0;
  (LiveStream as any).countDocuments = async () => 0;
  (Agency as any).findOne = () => ({ select: () => ({ lean: async () => null }) });

  try {
    // Confirmation mismatch
    await assert.rejects(
      () =>
        adminUserService.softDeleteUser(
          actor,
          String(targetId),
          { confirmText: 'wrong-name', forceConfirm: true },
          { ip: '127.0.0.1' }
        ),
      /Confirmation mismatch/i
    );

    // Pending withdrawal + balance without forceConfirm -> blocked (409)
    await assert.rejects(
      () =>
        adminUserService.softDeleteUser(
          actor,
          String(targetId),
          { confirmText: '168777', forceConfirm: false },
          { ip: '127.0.0.1' }
        ),
      (err: any) => err.statusCode === 409 && err.code === 'PENDING_FINANCIAL_ITEMS'
    );
  } finally {
    restoreFind();
    (WithdrawalRequest as any).find = origWdFind;
    (SellRequest as any).find = origSellFind;
    (PurchaseOrder as any).countDocuments = origPoCount;
    (AgentPurchaseOrder as any).countDocuments = origApoCount;
    (LiveStream as any).countDocuments = origStreamCount;
    (Agency as any).findOne = origAgencyFind;
  }
});

// ── 5. Password Security, Masking, Google-Only Block & Audit Redaction ─
test('maskEmail, maskPhone, and validateStrongPassword behave securely', () => {
  assert.equal(maskEmail('abcdef@gmail.com'), 'ab***@gmail.com');
  assert.equal(maskEmail('a@b.com'), 'a***@b.com');
  assert.equal(maskPhone('+8801712345678'), '+880****78');
  assert.equal(maskPhone('google_abc123'), '');
  assert.equal(maskPhone('deleted_123'), '');

  assert.equal(validateStrongPassword('short').valid, false);
  assert.equal(validateStrongPassword('alllowercase1!').valid, false);
  assert.equal(validateStrongPassword('NoNumbers!!').valid, false);
  assert.equal(validateStrongPassword('NoSpecial123').valid, false);
  assert.equal(validateStrongPassword('Str0ng!Pass#99').valid, true);
});

test('resetPassword blocks Google-only user and never leaks password in response or audit logs', async () => {
  const targetId = new mongoose.Types.ObjectId();
  const actor = { userId: new mongoose.Types.ObjectId().toString(), name: 'Super Admin', isSuperAdmin: true };
  const secretPw = 'Sup3r$ecret!Pass99';

  const origResolve = adminUserService._resolveFirebaseUser;
  const origAudit = auditService.logRichAudit;
  const auditPayloads: any[] = [];
  (auditService as any).logRichAudit = async (p: any) => {
    auditPayloads.push(p);
    return p;
  };

  // Case A: Google-only user (no Firebase password provider and no local MongoDB password) -> blocked
  const googleOnlyUser: any = {
    _id: targetId,
    uid: '168801',
    nickname: 'GoogleUser',
    googleId: 'fb_google_uid',
    role: 'user',
    isAdmin: false,
    isDeleted: false,
    password: undefined,
  };
  let restoreFind = stubUserFindByIdChain(googleOnlyUser);
  (adminUserService as any)._resolveFirebaseUser = async () => ({
    firebaseUser: {
      uid: 'fb_google_uid',
      email: 'guser@gmail.com',
      providerData: [{ providerId: 'google.com' }],
    },
    firebaseAvailable: true,
  });

  try {
    await assert.rejects(
      () => adminUserService.resetPassword(actor, String(targetId), secretPw, { ip: '127.0.0.1' }),
      /not applicable|no password provider/i
    );
  } finally {
    restoreFind();
  }

  // Case B: MongoDB-only password user -> succeeds, hashes password, never returns or logs plaintext
  let savedDoc: any = null;
  const localPwUser: any = {
    _id: targetId,
    uid: '168802',
    nickname: 'LocalPwUser',
    phone: '+8801711111111',
    role: 'user',
    isAdmin: false,
    isDeleted: false,
    password: '$2a$10$oldhashedpasswordvalue',
    async save() {
      savedDoc = { ...this };
      return this;
    },
  };
  restoreFind = stubUserFindByIdChain(localPwUser);
  (adminUserService as any)._resolveFirebaseUser = async () => ({
    firebaseUser: null,
    firebaseAvailable: true,
  });

  try {
    const result = await adminUserService.resetPassword(
      actor,
      String(targetId),
      secretPw,
      { ip: '127.0.0.1' }
    );

    assert.equal(result.updatedLocalPassword, true);
    assert.equal(result.sessionsRevoked, true);
    // Plaintext password must NEVER appear in API return value
    assert.equal(JSON.stringify(result).includes(secretPw), false);
    // Saved password must be bcrypt-hashed, never plaintext
    assert.ok(savedDoc.password && savedDoc.password !== secretPw);
    assert.ok(savedDoc.password.startsWith('$2'));
    assert.ok(savedDoc.tokenValidAfter instanceof Date);
    // Plaintext password must NEVER appear in AuditLog payloads
    assert.equal(auditPayloads.length, 1);
    assert.equal(auditPayloads[0].action, 'users_reset_password');
    assert.equal(JSON.stringify(auditPayloads[0]).includes(secretPw), false);
  } finally {
    restoreFind();
    (adminUserService as any)._resolveFirebaseUser = origResolve;
    (auditService as any).logRichAudit = origAudit;
  }

  // Verify sanitizeAuditData also redacts newPassword & resetLink
  const sanitized = sanitizeAuditData({
    newPassword: secretPw,
    confirmPassword: secretPw,
    resetLink: 'https://example.com/?oobCode=secret123',
    reason: 'Admin reset',
  });
  assert.equal(sanitized.newPassword, '[REDACTED]');
  assert.equal(sanitized.confirmPassword, '[REDACTED]');
  assert.equal(sanitized.resetLink, '[REDACTED]');
  assert.equal(sanitized.reason, 'Admin reset');
});

// ── 6. Soft delete cleanup preserves financial integrity ───────────────
test('softDeleteUser succeeds with forceConfirm and anonymizes profile', async () => {
  const targetId = new mongoose.Types.ObjectId();
  const actor = { userId: new mongoose.Types.ObjectId().toString(), name: 'Super Admin', isSuperAdmin: true };

  const fakeUser: any = {
    _id: targetId,
    uid: '168888',
    nickname: 'BobTest',
    fullName: 'Bob Full',
    email: 'bob@example.com',
    phone: '+8801700000000',
    diamonds: 100,
    coins: 0,
    tickets: 0,
    role: 'user',
    isAdmin: false,
    isBanned: false,
    isDeleted: false,
    async save() {
      return this;
    },
  };

  const restoreFind = stubUserFindByIdChain(fakeUser);
  const origResolve = adminUserService._resolveFirebaseUser;
  const origWdFind = WithdrawalRequest.find;
  const origSellFind = SellRequest.find;
  const origPoCount = PurchaseOrder.countDocuments;
  const origApoCount = AgentPurchaseOrder.countDocuments;
  const origStreamFind = LiveStream.find;
  const origStreamCount = LiveStream.countDocuments;
  const origAgencyFind = Agency.findOne;
  const origRoomUpdate = Room.updateMany;
  const origUserUpdate = User.updateMany;
  const origAudit = auditService.logRichAudit;

  (adminUserService as any)._resolveFirebaseUser = async () => ({
    firebaseUser: null,
    firebaseAvailable: true,
  });
  (WithdrawalRequest as any).find = () => ({ select: () => ({ lean: async () => [] }) });
  (SellRequest as any).find = () => ({ select: () => ({ lean: async () => [] }) });
  (PurchaseOrder as any).countDocuments = async () => 0;
  (AgentPurchaseOrder as any).countDocuments = async () => 0;
  (LiveStream as any).find = async () => [];
  (LiveStream as any).countDocuments = async () => 0;
  (Agency as any).findOne = () => ({ select: () => ({ lean: async () => null }) });
  (Room as any).updateMany = async () => ({ modifiedCount: 0 });
  (User as any).updateMany = async () => ({ modifiedCount: 0 });
  (auditService as any).logRichAudit = async () => null;

  try {
    const res = await adminUserService.softDeleteUser(
      actor,
      String(targetId),
      { confirmText: 'BobTest', reason: 'User requested', forceConfirm: true },
      { ip: '127.0.0.1' }
    );
    assert.equal(res.isDeleted, true);
    assert.equal(fakeUser.isDeleted, true);
    assert.equal(fakeUser.nickname, 'Deleted User');
    assert.equal(fakeUser.email, undefined);
    assert.equal(fakeUser.phone, `deleted_${String(targetId)}`);
    assert.ok(fakeUser.tokenValidAfter instanceof Date);
  } finally {
    restoreFind();
    (adminUserService as any)._resolveFirebaseUser = origResolve;
    (WithdrawalRequest as any).find = origWdFind;
    (SellRequest as any).find = origSellFind;
    (PurchaseOrder as any).countDocuments = origPoCount;
    (AgentPurchaseOrder as any).countDocuments = origApoCount;
    (LiveStream as any).find = origStreamFind;
    (LiveStream as any).countDocuments = origStreamCount;
    (Agency as any).findOne = origAgencyFind;
    (Room as any).updateMany = origRoomUpdate;
    (User as any).updateMany = origUserUpdate;
    (auditService as any).logRichAudit = origAudit;
  }
});
