import mongoose from 'mongoose';
import { z } from 'zod';
import { User, AdminRole } from '../models';
import { hashPassword } from '../utils/hash';
import { AppError } from '../middleware/errorHandler';
import { AdminContext } from '../middleware/adminRbac';
import {
  ADMIN_PERMISSIONS,
  ASSIGNABLE_PERMISSION_KEYS,
  sanitizeAssignablePermissions,
} from '../config/adminPermissions';
import { auditService } from './audit.service';

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

const createEmployeeSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().toLowerCase().email('Valid email address is required'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  roleId: z.string().trim().optional().nullable(),
  permissions: z.array(z.string()).optional().default([]),
});

const updateEmployeeSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80).optional(),
  email: z.string().trim().toLowerCase().email('Valid email address is required').optional(),
  roleId: z.string().trim().optional().nullable(),
  permissions: z.array(z.string()).optional(),
});

const resetPasswordSchema = z.object({
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});

const rolePayloadSchema = z.object({
  name: z.string().trim().min(2, 'Role name must be at least 2 characters').max(60),
  description: z.string().trim().max(240).optional().default(''),
  permissions: z.array(z.string()).default([]),
});

function isTargetSuperAdmin(userDoc: any): boolean {
  return !userDoc.adminLevel || userDoc.adminLevel === 'super_admin';
}

function serializeAdminAccount(doc: any) {
  const isSuperAdmin = isTargetSuperAdmin(doc);
  const roleObj = doc.adminRoleId && typeof doc.adminRoleId === 'object' ? doc.adminRoleId : null;
  const rolePermissions = roleObj ? sanitizeAssignablePermissions(roleObj.permissions) : [];
  const directPermissions = sanitizeAssignablePermissions(doc.adminPermissions);
  const effectivePermissions = isSuperAdmin
    ? [...ASSIGNABLE_PERMISSION_KEYS, 'settings']
    : Array.from(new Set([...rolePermissions, ...directPermissions]));

  return {
    _id: String(doc._id),
    uid: doc.uid || '',
    name: doc.nickname || doc.fullName || 'Admin',
    email: doc.email || '',
    phone: doc.phone || '',
    adminLevel: isSuperAdmin ? 'super_admin' : 'employee',
    isSuperAdmin,
    roleId: roleObj ? String(roleObj._id) : doc.adminRoleId ? String(doc.adminRoleId) : null,
    roleName: roleObj?.name || null,
    rolePermissions,
    permissions: directPermissions,
    effectivePermissions,
    isDisabled: Boolean(doc.adminDisabled || doc.isBanned),
    createdAt: doc.createdAt,
    lastActiveAt: doc.lastActiveAt,
  };
}

export const adminSettingsService = {
  getPermissionCatalog() {
    return ADMIN_PERMISSIONS;
  },

  async listEmployees() {
    const docs = await User.find({
      $or: [{ isAdmin: true }, { role: 'admin' }],
    })
      .select(
        'uid nickname fullName email phone role isAdmin isBanned adminLevel adminPermissions adminRoleId adminDisabled createdAt lastActiveAt'
      )
      .populate('adminRoleId', 'name permissions')
      .sort({ adminLevel: 1, createdAt: -1 })
      .lean();

    return docs.map(serializeAdminAccount);
  },

  async createEmployee(actor: AdminContext, rawBody: any, meta: RequestMeta) {
    const parsed = createEmployeeSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new AppError(parsed.error.errors[0]?.message || 'Invalid employee data', 400);
    }

    const { name, email, password, roleId } = parsed.data;
    const permissions = sanitizeAssignablePermissions(parsed.data.permissions);

    const existingEmail = await User.findOne({ email }).lean();
    if (existingEmail) {
      throw new AppError('An account with this email already exists', 409);
    }

    let validRoleId: mongoose.Types.ObjectId | null = null;
    if (roleId) {
      if (!mongoose.isValidObjectId(roleId)) {
        throw new AppError('Invalid role ID', 400);
      }
      const roleExists = await AdminRole.exists({ _id: roleId });
      if (!roleExists) {
        throw new AppError('Selected role template not found', 404);
      }
      validRoleId = new mongoose.Types.ObjectId(roleId);
    }

    const hashedPassword = await hashPassword(password);

    // Generate unique UID and synthetic unique phone so User schema constraints stay intact
    let uid = `EMP${Math.floor(100000 + Math.random() * 900000)}`;
    for (let i = 0; i < 8; i++) {
      const exists = await User.exists({ uid });
      if (!exists) break;
      uid = `EMP${Math.floor(100000 + Math.random() * 900000)}`;
    }
    const syntheticPhone = `emp_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`;

    const created = await User.create({
      uid,
      phone: syntheticPhone,
      nickname: name,
      fullName: name,
      email,
      password: hashedPassword,
      role: 'admin',
      isAdmin: true,
      isAgent: false,
      adminLevel: 'employee',
      adminRoleId: validRoleId,
      adminPermissions: permissions,
      adminDisabled: false,
      adminCreatedBy: new mongoose.Types.ObjectId(actor.userId),
      avatar: '',
    });

    const populated = await User.findById(created._id)
      .select(
        'uid nickname fullName email phone role isAdmin isBanned adminLevel adminPermissions adminRoleId adminDisabled createdAt lastActiveAt'
      )
      .populate('adminRoleId', 'name permissions')
      .lean();

    const serialized = serializeAdminAccount(populated);

    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'settings',
      action: 'employee_created',
      targetType: 'AdminEmployee',
      targetId: serialized._id,
      after: {
        name: serialized.name,
        email: serialized.email,
        roleId: serialized.roleId,
        roleName: serialized.roleName,
        permissions: serialized.permissions,
        effectivePermissions: serialized.effectivePermissions,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return serialized;
  },

  async updateEmployee(actor: AdminContext, targetId: string, rawBody: any, meta: RequestMeta) {
    if (!mongoose.isValidObjectId(targetId)) {
      throw new AppError('Invalid employee ID', 400);
    }

    const parsed = updateEmployeeSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new AppError(parsed.error.errors[0]?.message || 'Invalid update payload', 400);
    }

    const target = await User.findById(targetId)
      .select(
        'uid nickname fullName email phone role isAdmin isBanned adminLevel adminPermissions adminRoleId adminDisabled createdAt lastActiveAt'
      )
      .populate('adminRoleId', 'name permissions');

    if (!target || (!target.isAdmin && target.role !== 'admin')) {
      throw new AppError('Employee account not found', 404);
    }

    if (isTargetSuperAdmin(target)) {
      throw new AppError('Super Admin accounts cannot be modified here', 403);
    }

    if (String(target._id) === actor.userId) {
      throw new AppError('You cannot modify your own permissions', 403);
    }

    const beforeSnap = serializeAdminAccount(target);

    if (parsed.data.email && parsed.data.email !== target.email) {
      const emailTaken = await User.exists({
        email: parsed.data.email,
        _id: { $ne: target._id },
      });
      if (emailTaken) {
        throw new AppError('Email is already in use by another account', 409);
      }
      target.email = parsed.data.email;
    }

    if (parsed.data.name) {
      target.nickname = parsed.data.name;
      target.fullName = parsed.data.name;
    }

    if (parsed.data.roleId !== undefined) {
      if (!parsed.data.roleId) {
        target.adminRoleId = null;
      } else {
        if (!mongoose.isValidObjectId(parsed.data.roleId)) {
          throw new AppError('Invalid role ID', 400);
        }
        const roleExists = await AdminRole.exists({ _id: parsed.data.roleId });
        if (!roleExists) {
          throw new AppError('Role template not found', 404);
        }
        target.adminRoleId = parsed.data.roleId as any;
      }
    }

    if (parsed.data.permissions !== undefined) {
      target.adminPermissions = sanitizeAssignablePermissions(parsed.data.permissions);
    }

    await target.save();

    const refreshed = await User.findById(target._id)
      .select(
        'uid nickname fullName email phone role isAdmin isBanned adminLevel adminPermissions adminRoleId adminDisabled createdAt lastActiveAt'
      )
      .populate('adminRoleId', 'name permissions')
      .lean();

    const afterSnap = serializeAdminAccount(refreshed);

    const permissionsChanged =
      JSON.stringify(beforeSnap.effectivePermissions.sort()) !==
      JSON.stringify(afterSnap.effectivePermissions.sort());

    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'settings',
      action: permissionsChanged ? 'employee_permissions_updated' : 'employee_updated',
      targetType: 'AdminEmployee',
      targetId: afterSnap._id,
      before: {
        name: beforeSnap.name,
        email: beforeSnap.email,
        roleId: beforeSnap.roleId,
        roleName: beforeSnap.roleName,
        permissions: beforeSnap.permissions,
        effectivePermissions: beforeSnap.effectivePermissions,
      },
      after: {
        name: afterSnap.name,
        email: afterSnap.email,
        roleId: afterSnap.roleId,
        roleName: afterSnap.roleName,
        permissions: afterSnap.permissions,
        effectivePermissions: afterSnap.effectivePermissions,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return afterSnap;
  },

  async resetEmployeePassword(
    actor: AdminContext,
    targetId: string,
    rawBody: any,
    meta: RequestMeta
  ) {
    if (!mongoose.isValidObjectId(targetId)) {
      throw new AppError('Invalid employee ID', 400);
    }

    const parsed = resetPasswordSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new AppError(parsed.error.errors[0]?.message || 'Invalid password', 400);
    }

    const target = await User.findById(targetId).select('+password nickname email role isAdmin adminLevel');
    if (!target || (!target.isAdmin && target.role !== 'admin')) {
      throw new AppError('Employee account not found', 404);
    }

    if (isTargetSuperAdmin(target)) {
      throw new AppError('Cannot reset a Super Admin password from employee management', 403);
    }

    target.password = await hashPassword(parsed.data.password);
    await target.save();

    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'settings',
      action: 'employee_password_reset',
      targetType: 'AdminEmployee',
      targetId: String(target._id),
      details: {
        employeeName: target.nickname,
        employeeEmail: target.email,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return { reset: true };
  },

  async setEmployeeStatus(
    actor: AdminContext,
    targetId: string,
    disabled: boolean,
    meta: RequestMeta
  ) {
    if (!mongoose.isValidObjectId(targetId)) {
      throw new AppError('Invalid employee ID', 400);
    }

    const target = await User.findById(targetId)
      .select(
        'uid nickname fullName email phone role isAdmin isBanned adminLevel adminPermissions adminRoleId adminDisabled createdAt lastActiveAt'
      )
      .populate('adminRoleId', 'name permissions');

    if (!target || (!target.isAdmin && target.role !== 'admin')) {
      throw new AppError('Employee account not found', 404);
    }

    if (isTargetSuperAdmin(target)) {
      throw new AppError('Super Admin accounts cannot be disabled', 403);
    }

    if (String(target._id) === actor.userId) {
      throw new AppError('You cannot disable your own account', 403);
    }

    const prevDisabled = Boolean(target.adminDisabled);
    target.adminDisabled = Boolean(disabled);
    await target.save();

    const serialized = serializeAdminAccount(target);

    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'settings',
      action: disabled ? 'employee_disabled' : 'employee_enabled',
      targetType: 'AdminEmployee',
      targetId: serialized._id,
      before: { isDisabled: prevDisabled },
      after: { isDisabled: serialized.isDisabled, name: serialized.name, email: serialized.email },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return serialized;
  },

  async deleteEmployee(actor: AdminContext, targetId: string, meta: RequestMeta) {
    if (!mongoose.isValidObjectId(targetId)) {
      throw new AppError('Invalid employee ID', 400);
    }

    const target = await User.findById(targetId)
      .select('uid nickname fullName email phone role isAdmin adminLevel adminPermissions adminRoleId adminDisabled')
      .populate('adminRoleId', 'name permissions')
      .lean();

    if (!target || (!target.isAdmin && target.role !== 'admin')) {
      throw new AppError('Employee account not found', 404);
    }

    if (isTargetSuperAdmin(target)) {
      throw new AppError('Super Admin accounts cannot be deleted', 403);
    }

    if (String(target._id) === actor.userId) {
      throw new AppError('You cannot delete your own account', 403);
    }

    const beforeSnap = serializeAdminAccount(target);
    await User.findByIdAndDelete(target._id);

    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'settings',
      action: 'employee_deleted',
      targetType: 'AdminEmployee',
      targetId: beforeSnap._id,
      before: {
        name: beforeSnap.name,
        email: beforeSnap.email,
        roleName: beforeSnap.roleName,
        effectivePermissions: beforeSnap.effectivePermissions,
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return { deleted: true };
  },

  // ── Role Templates ─────────────────────────────────────────────────
  async listRoles() {
    const roles = await AdminRole.find().sort({ name: 1 }).lean();
    const counts = await User.aggregate([
      { $match: { isAdmin: true, adminLevel: 'employee', adminRoleId: { $ne: null } } },
      { $group: { _id: '$adminRoleId', count: { $sum: 1 } } },
    ]);
    const countMap = new Map(counts.map((c: any) => [String(c._id), c.count]));
    return roles.map((r: any) => ({
      ...r,
      _id: String(r._id),
      permissions: sanitizeAssignablePermissions(r.permissions),
      memberCount: countMap.get(String(r._id)) || 0,
    }));
  },

  async createRole(actor: AdminContext, rawBody: any, meta: RequestMeta) {
    const parsed = rolePayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new AppError(parsed.error.errors[0]?.message || 'Invalid role data', 400);
    }

    const { name, description } = parsed.data;
    const permissions = sanitizeAssignablePermissions(parsed.data.permissions);

    const exists = await AdminRole.exists({ name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
    if (exists) {
      throw new AppError('A role template with this name already exists', 409);
    }

    const role = await AdminRole.create({
      name,
      description,
      permissions,
      createdBy: new mongoose.Types.ObjectId(actor.userId),
    });

    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'settings',
      action: 'role_template_created',
      targetType: 'AdminRole',
      targetId: String(role._id),
      after: { name: role.name, description: role.description, permissions: role.permissions },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return role;
  },

  async updateRole(actor: AdminContext, roleId: string, rawBody: any, meta: RequestMeta) {
    if (!mongoose.isValidObjectId(roleId)) {
      throw new AppError('Invalid role ID', 400);
    }

    const parsed = rolePayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new AppError(parsed.error.errors[0]?.message || 'Invalid role data', 400);
    }

    const role = await AdminRole.findById(roleId);
    if (!role) {
      throw new AppError('Role template not found', 404);
    }

    const duplicate = await AdminRole.exists({
      _id: { $ne: role._id },
      name: new RegExp(`^${parsed.data.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
    });
    if (duplicate) {
      throw new AppError('Another role template already uses this name', 409);
    }

    const before = { name: role.name, description: role.description, permissions: [...role.permissions] };
    role.name = parsed.data.name;
    role.description = parsed.data.description || '';
    role.permissions = sanitizeAssignablePermissions(parsed.data.permissions);
    await role.save();

    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'settings',
      action: 'role_template_updated',
      targetType: 'AdminRole',
      targetId: String(role._id),
      before,
      after: { name: role.name, description: role.description, permissions: role.permissions },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return role;
  },

  async deleteRole(actor: AdminContext, roleId: string, meta: RequestMeta) {
    if (!mongoose.isValidObjectId(roleId)) {
      throw new AppError('Invalid role ID', 400);
    }

    const role = await AdminRole.findById(roleId).lean();
    if (!role) {
      throw new AppError('Role template not found', 404);
    }

    await User.updateMany({ adminRoleId: role._id }, { $set: { adminRoleId: null } });
    await AdminRole.findByIdAndDelete(role._id);

    await auditService.logRichAudit({
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      module: 'settings',
      action: 'role_template_deleted',
      targetType: 'AdminRole',
      targetId: String(role._id),
      before: { name: role.name, permissions: role.permissions },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return { deleted: true };
  },
};
