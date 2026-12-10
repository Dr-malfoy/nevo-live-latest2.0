import mongoose from 'mongoose';
import admin from 'firebase-admin';
import { Server } from 'socket.io';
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
import { getFirebaseApp } from '../config/firebase';
import { AppError } from '../middleware/errorHandler';
import { hashPassword } from '../utils/hash';
import { auditService } from './audit.service';

export interface AdminActor {
  userId?: string;
  name?: string;
  email?: string;
  isSuperAdmin?: boolean;
}

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
  method?: string;
  path?: string;
}

export interface SafeProfileUpdateInput {
  nickname?: string;
  fullName?: string;
  username?: string;
  bio?: string;
  country?: string;
  gender?: 'male' | 'female' | 'other' | 'unspecified';
  birthday?: string | null;
  tags?: string[];
}

export interface PasswordValidationResult {
  valid: boolean;
  error?: string;
}

export function isSyntheticPhone(phone?: string | null): boolean {
  if (!phone) return true;
  const p = String(phone).trim();
  if (!p) return true;
  return /^(google_|fb_|email_|deleted_)/i.test(p);
}

export function maskEmail(email?: string | null): string {
  if (!email) return '';
  const trimmed = String(email).trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export function maskPhone(phone?: string | null): string {
  if (!phone || isSyntheticPhone(phone)) return '';
  const trimmed = String(phone).trim();
  if (trimmed.length <= 4) return '****';
  const prefixLen = trimmed.startsWith('+') ? Math.min(4, trimmed.length - 3) : Math.min(3, trimmed.length - 3);
  const suffixLen = Math.min(2, Math.max(1, trimmed.length - prefixLen - 2));
  return `${trimmed.slice(0, prefixLen)}****${trimmed.slice(-suffixLen)}`;
}

export function validateStrongPassword(password: string): PasswordValidationResult {
  if (typeof password !== 'string' || password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password must be at most 128 characters long' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, error: 'Password must include at least one lowercase letter' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, error: 'Password must include at least one uppercase letter' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, error: 'Password must include at least one number' };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { valid: false, error: 'Password must include at least one special character' };
  }
  return { valid: true };
}

/**
 * Protects Super Admin, all admin/employee accounts, and the acting admin's own account
 * from ban, delete, password reset, and contact reveal through the /users page.
 */
export function assertNotProtectedTarget(actor: AdminActor, targetUser: any): void {
  if (!targetUser) {
    throw new AppError('User not found', 404);
  }
  if (actor.userId && String(targetUser._id) === String(actor.userId)) {
    throw new AppError('You cannot perform this action on your own account', 403);
  }
  if (targetUser.isAdmin || targetUser.role === 'admin') {
    throw new AppError(
      'Protected admin and Super Admin accounts cannot be modified from the Users page',
      403
    );
  }
}

export interface FirebaseLookupResult {
  firebaseUser: admin.auth.UserRecord | null;
  firebaseAvailable: boolean;
}

/**
 * Looks up a linked Firebase Auth user by firebaseUid, googleId, email, or E.164 phone.
 * Throws if Firebase returns an unexpected API error during write operations when strict=true.
 */
async function resolveFirebaseUser(
  user: any,
  options: { strict?: boolean; persistUid?: boolean } = {}
): Promise<FirebaseLookupResult> {
  const app = getFirebaseApp();
  if (!app) {
    return { firebaseUser: null, firebaseAvailable: false };
  }

  const auth = app.auth();
  const isNotFound = (err: any) => {
    const code = err?.code || err?.errorInfo?.code || '';
    return (
      code === 'auth/user-not-found' ||
      code === 'auth/invalid-uid' ||
      code === 'auth/invalid-phone-number' ||
      code === 'auth/invalid-email'
    );
  };

  const tryLookup = async (fn: () => Promise<admin.auth.UserRecord>): Promise<admin.auth.UserRecord | null> => {
    try {
      return await fn();
    } catch (err: any) {
      if (isNotFound(err)) return null;
      if (options.strict) throw err;
      return null;
    }
  };

  let fbUser: admin.auth.UserRecord | null = null;

  if (user.firebaseUid) {
    fbUser = await tryLookup(() => auth.getUser(String(user.firebaseUid)));
  }
  if (!fbUser && user.googleId) {
    fbUser = await tryLookup(() => auth.getUser(String(user.googleId)));
  }
  if (!fbUser && user.email) {
    fbUser = await tryLookup(() => auth.getUserByEmail(String(user.email).trim().toLowerCase()));
  }
  if (!fbUser && user.phone && !isSyntheticPhone(user.phone) && String(user.phone).startsWith('+')) {
    fbUser = await tryLookup(() => auth.getUserByPhoneNumber(String(user.phone).trim()));
  }

  if (fbUser && options.persistUid && !user.firebaseUid) {
    User.updateOne({ _id: user._id }, { $set: { firebaseUid: fbUser.uid } }).catch(() => {});
  }

  return { firebaseUser: fbUser, firebaseAvailable: true };
}

/**
 * Safely ends all active live streams for a user and emits the standard stream-ended socket events.
 */
async function endUserActiveLiveStreams(userId: string, io?: Server | null): Promise<number> {
  const activeStreams = await LiveStream.find({ hostId: userId, status: 'live' });
  if (activeStreams.length === 0) return 0;

  const endedAt = new Date();
  for (const stream of activeStreams) {
    stream.status = 'ended';
    stream.endedAt = endedAt;
    stream.viewerCount = 0;
    stream.viewers = [];
    await stream.save();

    if (io) {
      const streamId = String(stream._id);
      io.to(`stream:${streamId}`).emit('stream:admin-ended', { streamId });
      io.to(`stream:${streamId}`).emit('stream:ended', { streamId, endedAt });
      io.emit('user:live-status', { userId: String(userId), isLive: false, streamId });
    }
  }
  return activeStreams.length;
}

function disconnectUserSockets(
  userId: string,
  eventName: 'account:banned' | 'account:deleted' | 'account:session-revoked',
  payload: Record<string, any>,
  io?: Server | null
): void {
  if (!io) return;
  try {
    const room = `user:${userId}`;
    io.to(room).emit(eventName, payload);
    setTimeout(() => {
      try {
        io.in(room).disconnectSockets(true);
      } catch {}
    }, 50);
  } catch {}
}

function buildProviderList(user: any, fbUser: admin.auth.UserRecord | null, hasLocalPassword: boolean): string[] {
  const providers = new Set<string>();
  if (fbUser?.providerData?.length) {
    for (const p of fbUser.providerData) {
      if (p?.providerId) providers.add(p.providerId);
    }
  }
  if (user.googleId) providers.add('google.com');
  if (user.facebookId) providers.add('facebook.com');
  if (hasLocalPassword) providers.add('app_password');
  return Array.from(providers);
}

export const adminUserService = {
  // Exposed for unit testing / DI overrides
  _resolveFirebaseUser: resolveFirebaseUser,

  async getUserDetails(userId: string) {
    if (!mongoose.isValidObjectId(userId)) {
      throw new AppError('Invalid user ID', 400);
    }

    const userDoc = await User.findById(userId)
      .select('+password')
      .populate('bannedBy', 'uid nickname fullName email')
      .populate('deletedBy', 'uid nickname fullName email')
      .populate('agencyId', 'name agencyCode')
      .lean();

    if (!userDoc) throw new AppError('User not found', 404);

    const hasLocalPassword = Boolean((userDoc as any).password);
    const { password: _removedPw, assetPassword: _ap, assetPasswordPlain: _app, ...safeUser } = userDoc as any;

    const [{ firebaseUser, firebaseAvailable }, activeStreamCount, pendingWithdrawals] = await Promise.all([
      this._resolveFirebaseUser(safeUser, { strict: false, persistUid: true }),
      LiveStream.countDocuments({ hostId: userDoc._id, status: 'live' }),
      WithdrawalRequest.countDocuments({ userId: userDoc._id, status: { $in: ['pending', 'approved'] } }),
    ]);

    const rawEmail = firebaseUser?.email || safeUser.email || '';
    const rawPhone =
      firebaseUser?.phoneNumber || (!isSyntheticPhone(safeUser.phone) ? safeUser.phone : '') || '';

    const providers = buildProviderList(safeUser, firebaseUser, hasLocalPassword);

    return {
      user: {
        ...safeUser,
        email: rawEmail ? maskEmail(rawEmail) : '',
        phone: rawPhone ? maskPhone(rawPhone) : '',
        hasEmail: Boolean(rawEmail),
        hasPhone: Boolean(rawPhone),
        hasLocalPassword,
        isProtectedAdmin: Boolean(safeUser.isAdmin || safeUser.role === 'admin'),
      },
      firebase: {
        available: firebaseAvailable,
        linked: Boolean(firebaseUser),
        disabled: firebaseUser ? Boolean(firebaseUser.disabled) : null,
        emailVerified: firebaseUser ? Boolean(firebaseUser.emailVerified) : null,
        providers,
        lastSignInTime: firebaseUser?.metadata?.lastSignInTime || null,
        creationTime: firebaseUser?.metadata?.creationTime || null,
      },
      live: {
        isLive: activeStreamCount > 0,
        activeStreamCount,
      },
      financial: {
        pendingWithdrawals,
      },
    };
  },

  async updateUserProfile(
    actor: AdminActor,
    userId: string,
    input: SafeProfileUpdateInput,
    meta: RequestMeta
  ) {
    if (!mongoose.isValidObjectId(userId)) {
      throw new AppError('Invalid user ID', 400);
    }

    const user = await User.findById(userId);
    if (!user) throw new AppError('User not found', 404);
    if ((user as any).isDeleted) {
      throw new AppError('Cannot edit a deleted user account', 400);
    }
    if ((user.isAdmin || user.role === 'admin') && !actor.isSuperAdmin) {
      throw new AppError('Only a Super Admin can edit admin accounts', 403);
    }

    const before: Record<string, any> = {};
    const after: Record<string, any> = {};
    const update: Record<string, any> = {};

    if (input.nickname !== undefined) {
      const clean = String(input.nickname).trim();
      if (clean.length < 1 || clean.length > 60) {
        throw new AppError('Nickname must be between 1 and 60 characters', 400);
      }
      if (clean !== user.nickname) {
        before.nickname = user.nickname;
        after.nickname = clean;
        update.nickname = clean;
      }
    }

    if (input.fullName !== undefined) {
      const clean = String(input.fullName).trim();
      if (clean.length > 80) {
        throw new AppError('Full name must be at most 80 characters', 400);
      }
      if (clean !== (user.fullName || '')) {
        before.fullName = user.fullName || '';
        after.fullName = clean;
        update.fullName = clean;
      }
    }

    if (input.username !== undefined) {
      const clean = String(input.username).trim().toLowerCase();
      if (clean.length > 40) {
        throw new AppError('Username must be at most 40 characters', 400);
      }
      if (clean && !/^[a-z0-9._-]+$/.test(clean)) {
        throw new AppError('Username may only contain letters, numbers, dots, underscores, and hyphens', 400);
      }
      if (clean !== (user.username || '')) {
        if (clean) {
          const dup = await User.exists({
            _id: { $ne: user._id },
            username: new RegExp(`^${clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
            isDeleted: { $ne: true },
          });
          if (dup) throw new AppError('This username is already taken', 409);
        }
        before.username = user.username || '';
        after.username = clean;
        update.username = clean || undefined;
      }
    }

    if (input.bio !== undefined) {
      const clean = String(input.bio).trim();
      if (clean.length > 200) {
        throw new AppError('Bio must be at most 200 characters', 400);
      }
      if (clean !== (user.bio || '')) {
        before.bio = user.bio || '';
        after.bio = clean;
        update.bio = clean;
      }
    }

    if (input.country !== undefined) {
      const clean = String(input.country).trim().toUpperCase();
      if (clean && !/^[A-Z]{2}$/.test(clean)) {
        throw new AppError('Country must be a valid 2-letter ISO code (e.g. BD, US, IN)', 400);
      }
      if (clean !== (user.country || '')) {
        before.country = user.country || '';
        after.country = clean;
        update.country = clean;
      }
    }

    if (input.gender !== undefined) {
      if (!['male', 'female', 'other', 'unspecified'].includes(input.gender)) {
        throw new AppError('Invalid gender value', 400);
      }
      if (input.gender !== user.gender) {
        before.gender = user.gender;
        after.gender = input.gender;
        update.gender = input.gender;
      }
    }

    if (input.birthday !== undefined) {
      let nextDate: Date | null = null;
      if (input.birthday) {
        const parsed = new Date(input.birthday);
        if (Number.isNaN(parsed.getTime())) {
          throw new AppError('Invalid birthday date', 400);
        }
        nextDate = parsed;
      }
      const prevIso = user.birthday ? new Date(user.birthday).toISOString().slice(0, 10) : null;
      const nextIso = nextDate ? nextDate.toISOString().slice(0, 10) : null;
      if (prevIso !== nextIso) {
        before.birthday = prevIso;
        after.birthday = nextIso;
        update.birthday = nextDate;
      }
    }

    if (input.tags !== undefined) {
      if (!Array.isArray(input.tags)) {
        throw new AppError('Tags must be an array of strings', 400);
      }
      const cleanTags = Array.from(
        new Set(
          input.tags
            .map((t) => String(t || '').trim())
            .filter(Boolean)
            .map((t) => t.slice(0, 30))
        )
      ).slice(0, 10);
      const prevTags = Array.isArray(user.tags) ? user.tags : [];
      if (JSON.stringify(prevTags) !== JSON.stringify(cleanTags)) {
        before.tags = prevTags;
        after.tags = cleanTags;
        update.tags = cleanTags;
      }
    }

    if (Object.keys(update).length === 0) {
      return user.toObject();
    }

    const updated = await User.findByIdAndUpdate(user._id, { $set: update }, { new: true })
      .select('-password')
      .lean();

    if (update.country !== undefined) {
      await LiveStream.updateMany(
        { hostId: user._id, status: 'live' },
        { $set: { country: update.country } }
      ).catch(() => {});
    }

    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'users',
      action: 'users_edit',
      targetType: 'User',
      targetId: String(user._id),
      details: { targetUid: user.uid, updatedFields: Object.keys(update) },
      before,
      after,
      method: meta.method || 'PATCH',
      path: meta.path,
      statusCode: 200,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return updated;
  },

  async banUser(
    actor: AdminActor,
    userId: string,
    reason: string,
    meta: RequestMeta,
    io?: Server | null
  ) {
    if (!mongoose.isValidObjectId(userId)) {
      throw new AppError('Invalid user ID', 400);
    }
    const cleanReason = String(reason || '').trim();
    if (cleanReason.length < 3) {
      throw new AppError('A ban reason (at least 3 characters) is required', 400);
    }
    if (cleanReason.length > 500) {
      throw new AppError('Ban reason must be at most 500 characters', 400);
    }

    const user = await User.findById(userId);
    assertNotProtectedTarget(actor, user);
    if (!user) throw new AppError('User not found', 404);
    if ((user as any).isDeleted) {
      throw new AppError('Cannot ban a deleted user account', 400);
    }

    const before = {
      isBanned: Boolean(user.isBanned),
      banReason: (user as any).banReason || '',
      bannedAt: (user as any).bannedAt || null,
    };

    // Consistency step 1: Disable Firebase Auth user & revoke refresh tokens FIRST
    const { firebaseUser } = await this._resolveFirebaseUser(user, { strict: true });
    let firebaseUpdated = false;
    const prevFirebaseDisabled = firebaseUser ? Boolean(firebaseUser.disabled) : false;

    if (firebaseUser) {
      const app = getFirebaseApp();
      if (!app) {
        throw new AppError('Firebase Admin SDK is unavailable; aborting ban to preserve consistency', 503);
      }
      try {
        await app.auth().updateUser(firebaseUser.uid, { disabled: true });
        await app.auth().revokeRefreshTokens(firebaseUser.uid);
        firebaseUpdated = true;
      } catch (fbErr: any) {
        throw new AppError(
          `Failed to disable user in Firebase Auth: ${fbErr?.message || 'Unknown error'}`,
          502
        );
      }
    }

    // Consistency step 2: Persist MongoDB ban state (roll back Firebase on failure)
    const now = new Date();
    try {
      user.isBanned = true;
      (user as any).bannedAt = now;
      if (actor.userId && mongoose.isValidObjectId(actor.userId)) {
        (user as any).bannedBy = new mongoose.Types.ObjectId(actor.userId);
      }
      (user as any).banReason = cleanReason;
      (user as any).tokenValidAfter = now;
      if (firebaseUser && !(user as any).firebaseUid) {
        (user as any).firebaseUid = firebaseUser.uid;
      }
      await user.save();
    } catch (dbErr) {
      if (firebaseUpdated && firebaseUser) {
        const app = getFirebaseApp();
        await app?.auth().updateUser(firebaseUser.uid, { disabled: prevFirebaseDisabled }).catch(() => {});
      }
      throw dbErr;
    }

    // End any active live streams safely & force-disconnect sockets
    const endedStreams = await endUserActiveLiveStreams(String(user._id), io);
    disconnectUserSockets(
      String(user._id),
      'account:banned',
      { reason: cleanReason, bannedAt: now.toISOString() },
      io
    );

    const after = {
      isBanned: true,
      banReason: cleanReason,
      bannedAt: now.toISOString(),
      firebaseDisabled: firebaseUpdated,
      endedStreams,
    };

    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'users',
      action: 'users_ban',
      targetType: 'User',
      targetId: String(user._id),
      details: {
        targetUid: user.uid,
        targetNickname: user.nickname,
        reason: cleanReason,
        firebaseDisabled: firebaseUpdated,
        endedStreams,
      },
      before,
      after,
      method: meta.method || 'POST',
      path: meta.path,
      statusCode: 200,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return {
      isBanned: true,
      bannedAt: now,
      banReason: cleanReason,
      firebaseDisabled: firebaseUpdated,
      endedStreams,
    };
  },

  async unbanUser(
    actor: AdminActor,
    userId: string,
    reason: string | undefined,
    meta: RequestMeta
  ) {
    if (!mongoose.isValidObjectId(userId)) {
      throw new AppError('Invalid user ID', 400);
    }

    const user = await User.findById(userId);
    assertNotProtectedTarget(actor, user);
    if (!user) throw new AppError('User not found', 404);
    if ((user as any).isDeleted) {
      throw new AppError('Cannot unban a deleted user account', 400);
    }

    const cleanReason = String(reason || '').trim().slice(0, 500);
    const before = {
      isBanned: Boolean(user.isBanned),
      banReason: (user as any).banReason || '',
      bannedAt: (user as any).bannedAt || null,
    };

    // Consistency step 1: Re-enable Firebase Auth user FIRST
    const { firebaseUser } = await this._resolveFirebaseUser(user, { strict: true });
    let firebaseReenabled = false;
    const prevFirebaseDisabled = firebaseUser ? Boolean(firebaseUser.disabled) : false;

    if (firebaseUser) {
      const app = getFirebaseApp();
      if (!app) {
        throw new AppError('Firebase Admin SDK is unavailable; aborting unban to preserve consistency', 503);
      }
      try {
        await app.auth().updateUser(firebaseUser.uid, { disabled: false });
        firebaseReenabled = true;
      } catch (fbErr: any) {
        throw new AppError(
          `Failed to re-enable user in Firebase Auth: ${fbErr?.message || 'Unknown error'}`,
          502
        );
      }
    }

    // Consistency step 2: Persist MongoDB unban state (roll back Firebase on failure)
    try {
      user.isBanned = false;
      (user as any).bannedAt = undefined;
      (user as any).bannedBy = undefined;
      (user as any).banReason = undefined;
      await user.save();
    } catch (dbErr) {
      if (firebaseReenabled && firebaseUser) {
        const app = getFirebaseApp();
        await app?.auth().updateUser(firebaseUser.uid, { disabled: prevFirebaseDisabled }).catch(() => {});
      }
      throw dbErr;
    }

    const after = {
      isBanned: false,
      banReason: '',
      firebaseReenabled,
    };

    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'users',
      action: 'users_unban',
      targetType: 'User',
      targetId: String(user._id),
      details: {
        targetUid: user.uid,
        targetNickname: user.nickname,
        reason: cleanReason || 'Unbanned by admin',
        firebaseReenabled,
      },
      before,
      after,
      method: meta.method || 'POST',
      path: meta.path,
      statusCode: 200,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return {
      isBanned: false,
      firebaseReenabled,
    };
  },

  async getDeleteCheck(userId: string) {
    if (!mongoose.isValidObjectId(userId)) {
      throw new AppError('Invalid user ID', 400);
    }

    const user = await User.findById(userId)
      .select('uid nickname diamonds coins tickets isAdmin role isDeleted agencyId')
      .lean();
    if (!user) throw new AppError('User not found', 404);

    const [
      pendingWithdrawals,
      pendingSellRequests,
      pendingPurchaseOrders,
      pendingAgentOrders,
      activeStreams,
      ownedAgency,
    ] = await Promise.all([
      WithdrawalRequest.find({
        userId: user._id,
        status: { $in: ['pending', 'approved'] },
      })
        .select('amount amountBdt currency status')
        .lean(),
      SellRequest.find({ userId: user._id, status: 'pending' })
        .select('amount amountBdt currency')
        .lean(),
      PurchaseOrder.countDocuments({ userId: user._id, status: 'pending' }),
      AgentPurchaseOrder.countDocuments({ agentId: user._id, status: 'pending' }),
      LiveStream.countDocuments({ hostId: user._id, status: 'live' }),
      Agency.findOne({ agentId: user._id }).select('name agencyCode').lean(),
    ]);

    const pendingWithdrawalAmount = pendingWithdrawals.reduce((s, w: any) => s + Number(w.amount || 0), 0);
    const pendingWithdrawalBdt = pendingWithdrawals.reduce((s, w: any) => s + Number(w.amountBdt || 0), 0);
    const pendingSellAmount = pendingSellRequests.reduce((s, r: any) => s + Number(r.amount || 0), 0);

    const diamonds = Math.max(0, Number(user.diamonds || 0));
    const coins = Math.max(0, Number(user.coins || 0));
    const tickets = Math.max(0, Number(user.tickets || 0));

    const warnings: string[] = [];
    if (pendingWithdrawals.length > 0) {
      warnings.push(
        `${pendingWithdrawals.length} pending/approved withdrawal(s) totaling ${pendingWithdrawalAmount.toLocaleString()} units (${pendingWithdrawalBdt.toLocaleString()} BDT)`
      );
    }
    if (pendingSellRequests.length > 0) {
      warnings.push(
        `${pendingSellRequests.length} pending coin/diamond sell request(s) totaling ${pendingSellAmount.toLocaleString()} units`
      );
    }
    if (pendingPurchaseOrders > 0) {
      warnings.push(`${pendingPurchaseOrders} pending purchase order(s)`);
    }
    if (pendingAgentOrders > 0) {
      warnings.push(`${pendingAgentOrders} pending agent purchase order(s)`);
    }
    if (diamonds > 0 || coins > 0) {
      warnings.push(
        `Non-zero wallet balance: ${diamonds.toLocaleString()} diamonds, ${coins.toLocaleString()} coins`
      );
    }
    if (ownedAgency) {
      warnings.push(`Owns agency "${(ownedAgency as any).name}"`);
    }
    if (activeStreams > 0) {
      warnings.push(`Currently hosting ${activeStreams} active live stream(s)`);
    }

    const hasFinancialBlockers =
      pendingWithdrawals.length > 0 ||
      pendingSellRequests.length > 0 ||
      pendingPurchaseOrders > 0 ||
      pendingAgentOrders > 0 ||
      diamonds > 0 ||
      coins > 0;

    return {
      user: {
        _id: String(user._id),
        uid: user.uid,
        nickname: user.nickname,
        isDeleted: Boolean((user as any).isDeleted),
        isProtectedAdmin: Boolean(user.isAdmin || user.role === 'admin'),
      },
      pendingWithdrawals: {
        count: pendingWithdrawals.length,
        totalAmount: pendingWithdrawalAmount,
        totalBdt: pendingWithdrawalBdt,
      },
      pendingSellRequests: {
        count: pendingSellRequests.length,
        totalAmount: pendingSellAmount,
      },
      pendingPurchaseOrders,
      pendingAgentOrders,
      balances: { diamonds, coins, tickets },
      activeStreams,
      ownedAgency: ownedAgency ? { name: (ownedAgency as any).name, code: (ownedAgency as any).agencyCode } : null,
      hasFinancialBlockers,
      warnings,
    };
  },

  async softDeleteUser(
    actor: AdminActor,
    userId: string,
    options: { confirmText: string; reason?: string; forceConfirm?: boolean },
    meta: RequestMeta,
    io?: Server | null
  ) {
    if (!mongoose.isValidObjectId(userId)) {
      throw new AppError('Invalid user ID', 400);
    }

    const user = await User.findById(userId);
    assertNotProtectedTarget(actor, user);
    if (!user) throw new AppError('User not found', 404);
    if ((user as any).isDeleted) {
      throw new AppError('User is already deleted', 400);
    }

    const confirmText = String(options.confirmText || '').trim();
    const matchesUid = confirmText.toLowerCase() === String(user.uid || '').trim().toLowerCase();
    const matchesNickname = confirmText.toLowerCase() === String(user.nickname || '').trim().toLowerCase();
    if (!confirmText || (!matchesUid && !matchesNickname)) {
      throw new AppError(
        `Confirmation mismatch. Type the user's exact UID (${user.uid}) or name (${user.nickname}) to confirm deletion.`,
        400
      );
    }

    const check = await this.getDeleteCheck(userId);
    if (check.hasFinancialBlockers && !options.forceConfirm) {
      throw new AppError(
        `Cannot delete user with pending financial items or non-zero balance without explicit override confirmation: ${check.warnings.join('; ')}`,
        409,
        'PENDING_FINANCIAL_ITEMS'
      );
    }

    const cleanReason = String(options.reason || '').trim().slice(0, 500) || 'Deleted by admin';
    const before = {
      uid: user.uid,
      nickname: user.nickname,
      isDeleted: false,
      isBanned: Boolean(user.isBanned),
      diamonds: user.diamonds,
      coins: user.coins,
      maskedEmail: maskEmail(user.email),
      maskedPhone: maskPhone(user.phone),
    };

    // Consistency step 1: Delete Firebase Auth user FIRST if linked
    const { firebaseUser } = await this._resolveFirebaseUser(user, { strict: true });
    let firebaseDeleted = false;
    if (firebaseUser) {
      const app = getFirebaseApp();
      if (!app) {
        throw new AppError('Firebase Admin SDK is unavailable; aborting delete to preserve consistency', 503);
      }
      try {
        await app.auth().deleteUser(firebaseUser.uid);
        firebaseDeleted = true;
      } catch (fbErr: any) {
        const code = fbErr?.code || fbErr?.errorInfo?.code || '';
        if (code !== 'auth/user-not-found') {
          throw new AppError(
            `Failed to delete user from Firebase Auth: ${fbErr?.message || 'Unknown error'}`,
            502
          );
        }
      }
    }

    // Consistency step 2: Soft delete & anonymize public profile in MongoDB while preserving accounting history
    const now = new Date();
    (user as any).isDeleted = true;
    (user as any).deletedAt = now;
    if (actor.userId && mongoose.isValidObjectId(actor.userId)) {
      (user as any).deletedBy = new mongoose.Types.ObjectId(actor.userId);
    }
    (user as any).deleteReason = cleanReason;
    (user as any).tokenValidAfter = now;

    // Anonymize public profile & free unique contact identifiers
    user.nickname = `Deleted User`;
    user.fullName = '';
    user.bio = '';
    user.avatar = '';
    user.cover = '';
    user.tags = [];
    user.username = undefined;
    user.email = undefined;
    user.googleId = undefined;
    user.facebookId = undefined;
    (user as any).firebaseUid = undefined;
    user.phone = `deleted_${String(user._id)}`;
    user.password = undefined;
    await user.save();

    // Clean up live state & social pointers (preserve Transaction, CoinDiamondGrantLog, WithdrawalRequest, etc.)
    const endedStreams = await endUserActiveLiveStreams(String(user._id), io);
    await Promise.all([
      Room.updateMany({ ownerId: user._id }, { $set: { status: 'closed' } }).catch(() => {}),
      User.updateMany({ followers: user._id }, { $pull: { followers: user._id } }).catch(() => {}),
      User.updateMany({ following: user._id }, { $pull: { following: user._id } }).catch(() => {}),
    ]);

    disconnectUserSockets(
      String(user._id),
      'account:deleted',
      { reason: cleanReason, deletedAt: now.toISOString() },
      io
    );

    const after = {
      uid: user.uid,
      nickname: user.nickname,
      isDeleted: true,
      deletedAt: now.toISOString(),
      firebaseDeleted,
      endedStreams,
    };

    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'users',
      action: 'users_delete',
      targetType: 'User',
      targetId: String(user._id),
      details: {
        targetUid: user.uid,
        reason: cleanReason,
        forceConfirm: Boolean(options.forceConfirm),
        hadFinancialBlockers: check.hasFinancialBlockers,
        firebaseDeleted,
        endedStreams,
      },
      before,
      after,
      method: meta.method || 'DELETE',
      path: meta.path,
      statusCode: 200,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return {
      isDeleted: true,
      deletedAt: now,
      firebaseDeleted,
      endedStreams,
    };
  },

  async getAuthInfo(userId: string) {
    if (!mongoose.isValidObjectId(userId)) {
      throw new AppError('Invalid user ID', 400);
    }

    const user = await User.findById(userId).select('+password').lean();
    if (!user) throw new AppError('User not found', 404);

    const hasLocalPassword = Boolean((user as any).password);
    const { firebaseUser, firebaseAvailable } = await this._resolveFirebaseUser(user, {
      strict: false,
      persistUid: true,
    });

    const fbProviders = (firebaseUser?.providerData || [])
      .map((p) => p.providerId)
      .filter(Boolean);
    const hasFirebasePassword = fbProviders.includes('password');
    const providers = buildProviderList(user, firebaseUser, hasLocalPassword);

    const rawEmail = firebaseUser?.email || user.email || '';
    const rawPhone =
      firebaseUser?.phoneNumber || (!isSyntheticPhone(user.phone) ? user.phone : '') || '';

    const canResetPassword = hasFirebasePassword || hasLocalPassword;
    let resetBlockedReason = '';
    if (!canResetPassword) {
      const displayProviders = providers.length > 0 ? providers.join(', ') : 'external sign-in';
      resetBlockedReason = `This user signs in with ${displayProviders} only and does not have a password login. Password reset is not applicable.`;
    }

    return {
      userId: String(user._id),
      uid: user.uid,
      nickname: user.nickname,
      isDeleted: Boolean((user as any).isDeleted),
      isProtectedAdmin: Boolean(user.isAdmin || user.role === 'admin'),
      firebaseAvailable,
      firebaseLinked: Boolean(firebaseUser),
      firebaseDisabled: firebaseUser ? Boolean(firebaseUser.disabled) : null,
      maskedEmail: rawEmail ? maskEmail(rawEmail) : '',
      maskedPhone: rawPhone ? maskPhone(rawPhone) : '',
      hasEmail: Boolean(rawEmail),
      hasPhone: Boolean(rawPhone),
      providers,
      hasFirebasePassword,
      hasLocalPassword,
      canResetPassword,
      resetBlockedReason,
      canSendResetEmail: Boolean(firebaseUser?.email && hasFirebasePassword),
      lastSignInTime: firebaseUser?.metadata?.lastSignInTime || null,
      note: 'Existing passwords are stored as one-way cryptographic hashes and can never be viewed or retrieved.',
    };
  },

  async revealContact(actor: AdminActor, userId: string, meta: RequestMeta) {
    if (!mongoose.isValidObjectId(userId)) {
      throw new AppError('Invalid user ID', 400);
    }

    const user = await User.findById(userId).lean();
    assertNotProtectedTarget(actor, user);
    if (!user) throw new AppError('User not found', 404);

    const { firebaseUser } = await this._resolveFirebaseUser(user, { strict: false });

    const firebaseEmail = firebaseUser?.email || '';
    const firebasePhone = firebaseUser?.phoneNumber || '';
    const mongoEmail = user.email || '';
    const mongoPhone = !isSyntheticPhone(user.phone) ? user.phone : '';

    const email = firebaseEmail || mongoEmail || '';
    const phone = firebasePhone || mongoPhone || '';

    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'users',
      action: 'users_reveal_contact',
      targetType: 'User',
      targetId: String(user._id),
      details: {
        targetUid: user.uid,
        targetNickname: user.nickname,
        revealedEmail: Boolean(email),
        revealedPhone: Boolean(phone),
        source: firebaseUser ? 'firebase+mongodb' : 'mongodb',
      },
      method: meta.method || 'POST',
      path: meta.path,
      statusCode: 200,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return {
      email,
      phone,
      firebaseEmail,
      firebasePhone,
      mongoEmail,
      mongoPhone,
    };
  },

  async resetPassword(
    actor: AdminActor,
    userId: string,
    newPassword: string,
    meta: RequestMeta,
    io?: Server | null
  ) {
    if (!mongoose.isValidObjectId(userId)) {
      throw new AppError('Invalid user ID', 400);
    }

    const pwCheck = validateStrongPassword(newPassword);
    if (!pwCheck.valid) {
      throw new AppError(pwCheck.error || 'Password does not meet strength requirements', 400);
    }

    const user = await User.findById(userId).select('+password');
    assertNotProtectedTarget(actor, user);
    if (!user) throw new AppError('User not found', 404);
    if ((user as any).isDeleted) {
      throw new AppError('Cannot reset password for a deleted user account', 400);
    }

    const hasLocalPassword = Boolean(user.password);
    const { firebaseUser } = await this._resolveFirebaseUser(user, { strict: true });
    const fbProviders = (firebaseUser?.providerData || [])
      .map((p) => p.providerId)
      .filter(Boolean);
    const hasFirebasePassword = fbProviders.includes('password');

    if (!hasFirebasePassword && !hasLocalPassword) {
      const providerLabel = buildProviderList(user, firebaseUser, false).join(', ') || 'external provider';
      throw new AppError(
        `Password reset is not applicable: this user only uses ${providerLabel} login (no password provider).`,
        400
      );
    }

    let updatedFirebase = false;
    let updatedLocalPassword = false;

    // Step 1: Update Firebase password + revoke refresh tokens first if user has Firebase password provider
    if (firebaseUser && hasFirebasePassword) {
      const app = getFirebaseApp();
      if (!app) {
        throw new AppError('Firebase Admin SDK is unavailable; aborting password reset', 503);
      }
      try {
        await app.auth().updateUser(firebaseUser.uid, { password: newPassword });
        await app.auth().revokeRefreshTokens(firebaseUser.uid);
        updatedFirebase = true;
      } catch (fbErr: any) {
        throw new AppError(
          `Failed to update password in Firebase Auth: ${fbErr?.message || 'Unknown error'}`,
          502
        );
      }
    } else if (firebaseUser) {
      // Even if password is in MongoDB, revoke any linked Firebase refresh tokens
      const app = getFirebaseApp();
      await app?.auth().revokeRefreshTokens(firebaseUser.uid).catch(() => {});
    }

    // Step 2: Update MongoDB bcrypt hash if user uses local password login & invalidate existing JWTs
    const now = new Date();
    if (hasLocalPassword) {
      user.password = await hashPassword(newPassword);
      updatedLocalPassword = true;
    }
    (user as any).tokenValidAfter = now;
    await user.save();

    disconnectUserSockets(
      String(user._id),
      'account:session-revoked',
      { reason: 'Password was reset by an administrator' },
      io
    );

    // IMPORTANT: Never store, log, or return the password anywhere
    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'users',
      action: 'users_reset_password',
      targetType: 'User',
      targetId: String(user._id),
      details: {
        targetUid: user.uid,
        targetNickname: user.nickname,
        updatedFirebase,
        updatedLocalPassword,
        sessionsRevoked: true,
      },
      method: meta.method || 'POST',
      path: meta.path,
      statusCode: 200,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return {
      updatedFirebase,
      updatedLocalPassword,
      sessionsRevoked: true,
    };
  },

  async generateResetLink(actor: AdminActor, userId: string, meta: RequestMeta) {
    if (!mongoose.isValidObjectId(userId)) {
      throw new AppError('Invalid user ID', 400);
    }

    const user = await User.findById(userId).lean();
    assertNotProtectedTarget(actor, user);
    if (!user) throw new AppError('User not found', 404);
    if ((user as any).isDeleted) {
      throw new AppError('Cannot generate a reset link for a deleted user', 400);
    }

    const { firebaseUser } = await this._resolveFirebaseUser(user, { strict: true });
    if (!firebaseUser?.email) {
      throw new AppError('This user does not have a Firebase Auth email address for a reset link', 400);
    }

    const app = getFirebaseApp();
    if (!app) {
      throw new AppError('Firebase Admin SDK is unavailable', 503);
    }

    let link: string;
    try {
      link = await app.auth().generatePasswordResetLink(firebaseUser.email);
    } catch (fbErr: any) {
      throw new AppError(
        `Failed to generate password reset link: ${fbErr?.message || 'Unknown error'}`,
        502
      );
    }

    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'users',
      action: 'users_generate_reset_link',
      targetType: 'User',
      targetId: String(user._id),
      details: {
        targetUid: user.uid,
        targetNickname: user.nickname,
        maskedEmail: maskEmail(firebaseUser.email),
      },
      method: meta.method || 'POST',
      path: meta.path,
      statusCode: 200,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return {
      resetLink: link,
      maskedEmail: maskEmail(firebaseUser.email),
    };
  },
};
