import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveAdminContext,
  requirePermission,
  requireSuperAdmin,
  requireActiveAdmin,
} from '../middleware/adminRbac';
import { sanitizeAssignablePermissions } from '../config/adminPermissions';
import { sanitizeAuditData, inferModuleFromPath } from '../middleware/adminAudit';
import { validateAdminWalletAmount, walletService, MAX_ADMIN_WALLET_AMOUNT } from '../services/wallet.service';
import { adminBadgeService } from '../services/adminBadge.service';
import { User, CoinDiamondGrantLog, DiamondSellerApplication, Agency, LiveStream } from '../models';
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

function stubUserFindById(doc: any) {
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
  });
  return () => {
    (User as any).findById = original;
  };
}

test('sanitizeAssignablePermissions strictly strips settings and unknown keys', () => {
  const cleaned = sanitizeAssignablePermissions([
    'users',
    'settings',
    'monitor',
    'users',
    'fake_admin_page',
    'audit_logs',
  ]);
  assert.deepEqual(cleaned, ['users', 'monitor', 'audit_logs']);
  assert.equal(cleaned.includes('settings'), false);
});

test('resolveAdminContext treats legacy admin (adminLevel unset) as Super Admin', () => {
  const res = resolveAdminContext({
    _id: '507f1f77bcf86cd799439011',
    uid: 'ADM001',
    nickname: 'Founder',
    email: 'founder@navolive.com',
    role: 'admin',
    isAdmin: true,
    isBanned: false,
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.context.isSuperAdmin, true);
    assert.equal(res.context.adminLevel, 'super_admin');
    assert.equal(res.context.effectivePermissions.includes('settings'), true);
    assert.equal(res.context.effectivePermissions.includes('users'), true);
  }
});

test('resolveAdminContext merges Role Template + direct permissions for Employee and never grants settings', () => {
  const res = resolveAdminContext({
    _id: '507f1f77bcf86cd799439012',
    uid: 'EMP100001',
    nickname: 'Support Agent',
    email: 'support@navolive.com',
    role: 'admin',
    isAdmin: true,
    isBanned: false,
    adminLevel: 'employee',
    adminDisabled: false,
    adminRoleId: {
      _id: '507f1f77bcf86cd799439099',
      name: 'Support',
      permissions: ['support_tickets', 'complaints', 'settings'], // injected 'settings' must be stripped
    },
    adminPermissions: ['users', 'settings'], // injected 'settings' must be stripped
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.context.isSuperAdmin, false);
    assert.equal(res.context.adminLevel, 'employee');
    assert.equal(res.context.effectivePermissions.includes('support_tickets'), true);
    assert.equal(res.context.effectivePermissions.includes('complaints'), true);
    assert.equal(res.context.effectivePermissions.includes('users'), true);
    assert.equal(res.context.effectivePermissions.includes('settings'), false);
    assert.equal(res.context.effectivePermissions.includes('wallet'), false);
  }
});

test('resolveAdminContext rejects disabled, banned, deleted, and non-admin accounts', () => {
  const deleted = resolveAdminContext(null);
  assert.equal(deleted.ok, false);
  if (!deleted.ok) assert.equal(deleted.status, 401);

  const normalUser = resolveAdminContext({
    _id: '507f1f77bcf86cd799439013',
    role: 'user',
    isAdmin: false,
  });
  assert.equal(normalUser.ok, false);
  if (!normalUser.ok) assert.equal(normalUser.status, 403);

  const disabledEmp = resolveAdminContext({
    _id: '507f1f77bcf86cd799439014',
    role: 'admin',
    isAdmin: true,
    adminLevel: 'employee',
    adminDisabled: true,
    adminPermissions: ['users'],
  });
  assert.equal(disabledEmp.ok, false);
  if (!disabledEmp.ok) assert.equal(disabledEmp.status, 403);

  const bannedEmp = resolveAdminContext({
    _id: '507f1f77bcf86cd799439015',
    role: 'admin',
    isAdmin: true,
    adminLevel: 'employee',
    isBanned: true,
    adminPermissions: ['users'],
  });
  assert.equal(bannedEmp.ok, false);
  if (!bannedEmp.ok) assert.equal(bannedEmp.status, 403);
});

test('requirePermission middleware allows permitted employee and denies unpermitted routes', async () => {
  const employeeDoc = {
    _id: '507f1f77bcf86cd799439021',
    uid: 'EMP100002',
    nickname: 'Ops Member',
    email: 'ops@navolive.com',
    role: 'admin',
    isAdmin: true,
    isBanned: false,
    adminLevel: 'employee',
    adminDisabled: false,
    adminPermissions: ['users', 'monitor'],
  };

  const restore = stubUserFindById(employeeDoc);
  try {
    // 1. Allowed single permission
    let nextCalled = false;
    const req1: any = { user: { userId: employeeDoc._id } };
    const res1 = createMockRes();
    await requirePermission('users')(req1, res1, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(res1.headersSent, false);

    // 2. Allowed via multi-permission array (OR)
    let nextCalled2 = false;
    const req2: any = { user: { userId: employeeDoc._id } };
    const res2 = createMockRes();
    await requirePermission(['wallet', 'users'])(req2, res2, () => {
      nextCalled2 = true;
    });
    assert.equal(nextCalled2, true);

    // 3. Denied permission
    let nextCalled3 = false;
    const req3: any = { user: { userId: employeeDoc._id } };
    const res3 = createMockRes();
    await requirePermission('orders')(req3, res3, () => {
      nextCalled3 = true;
    });
    assert.equal(nextCalled3, false);
    assert.equal(res3.statusCode, 403);
  } finally {
    restore();
  }
});

test('requireSuperAdmin and requirePermission(settings) block employee privilege escalation attempts', async () => {
  const maliciousEmployeeDoc = {
    _id: '507f1f77bcf86cd799439022',
    uid: 'EMP100003',
    nickname: 'Escalator',
    email: 'esc@navolive.com',
    role: 'admin',
    isAdmin: true,
    isBanned: false,
    adminLevel: 'employee',
    adminDisabled: false,
    // Even if 'settings' was injected into DB array, middleware must refuse it
    adminPermissions: ['users', 'settings'],
  };

  const restore = stubUserFindById(maliciousEmployeeDoc);
  try {
    let nextSuper = false;
    const req1: any = { user: { userId: maliciousEmployeeDoc._id } };
    const res1 = createMockRes();
    await requireSuperAdmin(req1, res1, () => {
      nextSuper = true;
    });
    assert.equal(nextSuper, false);
    assert.equal(res1.statusCode, 403);

    let nextSettings = false;
    const req2: any = { user: { userId: maliciousEmployeeDoc._id } };
    const res2 = createMockRes();
    await requirePermission('settings')(req2, res2, () => {
      nextSettings = true;
    });
    assert.equal(nextSettings, false);
    assert.equal(res2.statusCode, 403);
  } finally {
    restore();
  }
});

test('requireSuperAdmin allows Super Admin and requireActiveAdmin blocks disabled employee immediately', async () => {
  const superDoc = {
    _id: '507f1f77bcf86cd799439030',
    uid: 'ADM001',
    nickname: 'Super Admin',
    email: 'boss@navolive.com',
    role: 'admin',
    isAdmin: true,
    adminLevel: 'super_admin',
    adminDisabled: false,
  };

  let restore = stubUserFindById(superDoc);
  try {
    let nextCalled = false;
    const req: any = { user: { userId: superDoc._id } };
    const res = createMockRes();
    await requireSuperAdmin(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
  } finally {
    restore();
  }

  // Disabled employee loses access immediately on next request
  const disabledDoc = {
    _id: '507f1f77bcf86cd799439031',
    uid: 'EMP100004',
    nickname: 'Disabled Staff',
    email: 'disabled@navolive.com',
    role: 'admin',
    isAdmin: true,
    adminLevel: 'employee',
    adminDisabled: true,
    adminPermissions: ['users', 'monitor'],
  };

  restore = stubUserFindById(disabledDoc);
  try {
    let nextCalled = false;
    const req: any = { user: { userId: disabledDoc._id } };
    const res = createMockRes();
    await requireActiveAdmin(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
  } finally {
    restore();
  }
});

test('sanitizeAuditData redacts all passwords, tokens, and secrets while keeping safe fields', () => {
  const raw = {
    name: 'Rahim',
    email: 'rahim@navolive.com',
    password: 'SuperSecretPassword123!',
    newPassword: 'AnotherSecret456!',
    assetPassword: '123456',
    token: 'jwt.abc.xyz',
    idToken: 'google-id-token',
    nested: {
      apiKey: 'sk-live-1234',
      authorization: 'Bearer xyz',
      amount: 5000,
    },
  };

  const sanitized = sanitizeAuditData(raw);
  assert.equal(sanitized.name, 'Rahim');
  assert.equal(sanitized.email, 'rahim@navolive.com');
  assert.equal(sanitized.password, '[REDACTED]');
  assert.equal(sanitized.newPassword, '[REDACTED]');
  assert.equal(sanitized.assetPassword, '[REDACTED]');
  assert.equal(sanitized.token, '[REDACTED]');
  assert.equal(sanitized.idToken, '[REDACTED]');
  assert.equal(sanitized.nested.apiKey, '[REDACTED]');
  assert.equal(sanitized.nested.authorization, '[REDACTED]');
  assert.equal(sanitized.nested.amount, 5000);
});

test('inferModuleFromPath maps admin endpoints to accurate modules', () => {
  assert.equal(inferModuleFromPath('/api/admin/settings/employees/123').module, 'settings');
  assert.equal(inferModuleFromPath('/api/admin/wallet/transfer').module, 'wallet');
  assert.equal(inferModuleFromPath('/api/admin/monitor/grants').module, 'monitor');
  assert.equal(inferModuleFromPath('/api/admin/users/456/ban').module, 'users');
  assert.equal(inferModuleFromPath('/api/admin/user-badges/456/remove').module, 'user_badges');
  assert.equal(inferModuleFromPath('/api/verification/789/approve').module, 'verification');
});

test('validateAdminWalletAmount rejects negative, zero, fractional, and over-max amounts', () => {
  assert.equal(validateAdminWalletAmount(100), 100);
  assert.throws(() => validateAdminWalletAmount(0), /positive whole number/i);
  assert.throws(() => validateAdminWalletAmount(-50), /positive whole number/i);
  assert.throws(() => validateAdminWalletAmount(12.5), /positive whole number/i);
  assert.throws(
    () => validateAdminWalletAmount(MAX_ADMIN_WALLET_AMOUNT + 1),
    /cannot exceed/i
  );
});

test('walletService.deductCurrency blocks insufficient balance and duplicate idempotencyKey', async () => {
  const origExists = CoinDiamondGrantLog.exists;
  const origFindOne = User.findOne;
  const origFindOneAndUpdate = User.findOneAndUpdate;

  try {
    // 1. Duplicate idempotency key -> 409 Conflict
    (CoinDiamondGrantLog as any).exists = async () => ({ _id: 'existing' });
    await assert.rejects(
      () =>
        walletService.deductCurrency(
          '507f1f77bcf86cd799439030',
          '100001',
          'diamond',
          500,
          'Duplicate test',
          '127.0.0.1',
          'test-agent',
          'idem_duplicate_key_1'
        ),
      (err: any) => err?.statusCode === 409
    );

    // 2. Insufficient balance -> atomic $gte fails and throws 400 (no negative balance)
    (CoinDiamondGrantLog as any).exists = async () => null;
    (User as any).findOne = async () => ({
      _id: '507f1f77bcf86cd799439055',
      uid: '100001',
      nickname: 'Test User',
      diamonds: 100,
      coins: 50,
    });
    (User as any).findOneAndUpdate = async () => null; // simulates $gte guard failing atomically

    await assert.rejects(
      () =>
        walletService.deductCurrency(
          '507f1f77bcf86cd799439030',
          '100001',
          'diamond',
          500,
          'Overdraft test',
          '127.0.0.1',
          'test-agent',
          'idem_overdraft_1'
        ),
      (err: any) => err?.statusCode === 400 && /Insufficient diamond balance/i.test(err?.message)
    );
  } finally {
    (CoinDiamondGrantLog as any).exists = origExists;
    (User as any).findOne = origFindOne;
    (User as any).findOneAndUpdate = origFindOneAndUpdate;
  }
});

test('adminBadgeService.removeBadge clears all seller fields and revokes approved DiamondSellerApplication', async () => {
  const origFindById = User.findById;
  const origAgencyExists = Agency.exists;
  const origAppUpdateMany = DiamondSellerApplication.updateMany;
  const origLogAudit = auditService.logRichAudit;

  let revokedAppsCalled = false;
  let saved = false;
  const mockUser: any = {
    _id: '507f1f77bcf86cd799439088',
    uid: '500123',
    nickname: 'Seller User',
    role: 'diamond_seller',
    sellerType: 'diamond_seller',
    isDiamondSeller: true,
    diamondSellerBadge: true,
    isAgent: true,
    hostBadge: 'alpha',
    hostBadgeType: 'auto',
    async save() {
      saved = true;
      return this;
    },
  };

  try {
    (User as any).findById = async () => mockUser;
    (Agency as any).exists = async () => null;
    (DiamondSellerApplication as any).updateMany = async (_q: any, update: any) => {
      if (update?.$set?.status === 'revoked') revokedAppsCalled = true;
      return { modifiedCount: 1 };
    };
    (auditService as any).logRichAudit = async () => null;

    const result = await adminBadgeService.removeBadge(
      { userId: '507f1f77bcf86cd799439030', name: 'Boss', email: 'boss@navolive.com' },
      '507f1f77bcf86cd799439088',
      { category: 'seller', reason: 'Contract ended' }
    );

    assert.equal(saved, true);
    assert.equal(revokedAppsCalled, true);
    assert.equal(result.user.sellerType, 'none');
    assert.equal(result.user.isDiamondSeller, false);
    assert.equal(result.user.diamondSellerBadge, false);
    assert.equal(result.user.isAgent, false);
    assert.equal(result.user.role, 'user');

    // Also test host badge removal (safe default: does NOT end active live stream)
    let streamUpdateCalled = false;
    const origStreamUpdate = LiveStream.updateMany;
    (LiveStream as any).updateMany = async () => {
      streamUpdateCalled = true;
      return { modifiedCount: 1 };
    };
    try {
      const hostRes = await adminBadgeService.removeBadge(
        { userId: '507f1f77bcf86cd799439030', name: 'Boss', email: 'boss@navolive.com' },
        '507f1f77bcf86cd799439088',
        { category: 'host', reason: 'Host badge revoked', endActiveStream: false }
      );
      assert.equal(hostRes.user.hostBadge, 'none');
      assert.equal(hostRes.user.hostBadgeType, 'manual');
      assert.equal(streamUpdateCalled, false);
      assert.equal(hostRes.endedActiveStream, false);
    } finally {
      (LiveStream as any).updateMany = origStreamUpdate;
    }
  } finally {
    (User as any).findById = origFindById;
    (Agency as any).exists = origAgencyExists;
    (DiamondSellerApplication as any).updateMany = origAppUpdateMany;
    (auditService as any).logRichAudit = origLogAudit;
  }
});

test('requirePermission denies employee without wallet_manager, wallet_deduct, or user_badges', async () => {
  const employeeDoc = {
    _id: '507f1f77bcf86cd799439077',
    uid: 'EMP100077',
    nickname: 'ReadOnly Support',
    email: 'readonly@navolive.com',
    role: 'admin',
    isAdmin: true,
    isBanned: false,
    adminLevel: 'employee',
    adminDisabled: false,
    adminPermissions: ['users', 'support_tickets'],
  };

  const restore = stubUserFindById(employeeDoc);
  try {
    for (const perm of ['wallet_manager', 'wallet_deduct', 'user_badges']) {
      let nextCalled = false;
      const req: any = { user: { userId: employeeDoc._id } };
      const res = createMockRes();
      await requirePermission(perm)(req, res, () => {
        nextCalled = true;
      });
      assert.equal(nextCalled, false, `Expected ${perm} to be denied`);
      assert.equal(res.statusCode, 403, `Expected 403 for ${perm}`);
    }
  } finally {
    restore();
  }
});
