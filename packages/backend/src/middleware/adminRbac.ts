import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { User, AdminRole } from '../models';
import { sendError } from '../utils/response';
import {
  ASSIGNABLE_PERMISSION_KEYS,
  sanitizeAssignablePermissions,
} from '../config/adminPermissions';

export interface AdminContext {
  userId: string;
  uid: string;
  name: string;
  email: string;
  adminLevel: 'super_admin' | 'employee';
  isSuperAdmin: boolean;
  roleId: string | null;
  roleName: string | null;
  directPermissions: string[];
  effectivePermissions: string[];
}

declare global {
  namespace Express {
    interface Request {
      adminContext?: AdminContext;
    }
  }
}

/**
 * Pure resolver so RBAC evaluation can be thoroughly unit-tested in isolation.
 */
export function resolveAdminContext(userDoc: any):
  | { ok: true; context: AdminContext }
  | { ok: false; status: number; error: string } {
  if (!userDoc) {
    return { ok: false, status: 401, error: 'Account no longer exists' };
  }

  if (!userDoc.isAdmin && userDoc.role !== 'admin') {
    return { ok: false, status: 403, error: 'Admin access required' };
  }

  if (userDoc.isBanned || userDoc.adminDisabled) {
    return { ok: false, status: 403, error: 'Admin account is disabled' };
  }

  // Backward-compatible migration safety: any existing admin with adminLevel unset is treated as super_admin
  const isSuperAdmin = !userDoc.adminLevel || userDoc.adminLevel === 'super_admin';
  const adminLevel: 'super_admin' | 'employee' = isSuperAdmin ? 'super_admin' : 'employee';

  const roleObj =
    userDoc.adminRoleId && typeof userDoc.adminRoleId === 'object'
      ? userDoc.adminRoleId
      : null;

  const rolePermissions = roleObj ? sanitizeAssignablePermissions(roleObj.permissions) : [];
  const directPermissions = sanitizeAssignablePermissions(userDoc.adminPermissions);

  const effectivePermissions = isSuperAdmin
    ? [...ASSIGNABLE_PERMISSION_KEYS, 'settings']
    : Array.from(new Set([...rolePermissions, ...directPermissions])).filter(
        (p) => p !== 'settings'
      );

  return {
    ok: true,
    context: {
      userId: String(userDoc._id),
      uid: userDoc.uid || '',
      name: userDoc.nickname || userDoc.fullName || 'Admin',
      email: userDoc.email || userDoc.phone || '',
      adminLevel,
      isSuperAdmin,
      roleId: roleObj ? String(roleObj._id) : userDoc.adminRoleId ? String(userDoc.adminRoleId) : null,
      roleName: roleObj?.name || null,
      directPermissions,
      effectivePermissions,
    },
  };
}

/**
 * Loads live admin/employee status & permissions from MongoDB on every request.
 * Guarantees immediate effect when permissions are edited or an employee is disabled/deleted.
 */
export async function loadAdminContext(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (req.adminContext) {
    next();
    return;
  }

  const userId = req.user?.userId;
  if (!userId || !mongoose.isValidObjectId(userId)) {
    sendError(res, 'Authentication required', 401);
    return;
  }

  try {
    // Ensure AdminRole model is registered before populate
    void AdminRole;
    const userDoc = await User.findById(userId)
      .select(
        'uid nickname fullName email phone role isAdmin isBanned adminLevel adminPermissions adminRoleId adminDisabled'
      )
      .populate('adminRoleId', 'name permissions')
      .lean();

    const resolved = resolveAdminContext(userDoc);
    if (!resolved.ok) {
      sendError(res, resolved.error, resolved.status);
      return;
    }

    req.adminContext = resolved.context;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Allows any active admin (Super Admin or Employee). Used for /api/admin/me.
 */
export const requireActiveAdmin = loadAdminContext;

/**
 * Strictly allows only Super Admins. Employees can never pass this guard.
 */
export const requireSuperAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  await loadAdminContext(req, res, (err?: any) => {
    if (err) return next(err);
    if (res.headersSent) return;
    if (!req.adminContext?.isSuperAdmin) {
      sendError(res, 'Super Admin access required', 403);
      return;
    }
    next();
  });
};

/**
 * Enforces page-level permission(s) on backend routes.
 * Accepts a single permission key or an array (any one of them grants access).
 * Super Admins always pass. Employees must hold the permission in their live DB record.
 */
export const requirePermission = (required: string | string[]) => {
  const requiredList = Array.isArray(required) ? required : [required];

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    await loadAdminContext(req, res, (err?: any) => {
      if (err) return next(err);
      if (res.headersSent) return;

      const ctx = req.adminContext;
      if (!ctx) {
        sendError(res, 'Admin access required', 403);
        return;
      }

      if (ctx.isSuperAdmin) {
        next();
        return;
      }

      // Employees can never satisfy 'settings' even if somehow requested
      const allowed = requiredList.some(
        (perm) => perm !== 'settings' && ctx.effectivePermissions.includes(perm)
      );

      if (!allowed) {
        sendError(res, 'You do not have permission to perform this action', 403);
        return;
      }

      next();
    });
  };
};
