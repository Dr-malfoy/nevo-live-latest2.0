import { Request, Response, NextFunction } from 'express';
import { adminSettingsService } from '../services/adminSettings.service';
import { sendSuccess } from '../utils/response';

function getMeta(req: Request) {
  return {
    ip: req.ip,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
  };
}

export const adminSettingsController = {
  async getMe(req: Request, res: Response, next: NextFunction) {
    try {
      const ctx = req.adminContext!;
      sendSuccess(res, {
        _id: ctx.userId,
        uid: ctx.uid,
        name: ctx.name,
        email: ctx.email,
        adminLevel: ctx.adminLevel,
        isSuperAdmin: ctx.isSuperAdmin,
        roleId: ctx.roleId,
        roleName: ctx.roleName,
        permissions: ctx.effectivePermissions,
      });
    } catch (error) {
      next(error);
    }
  },

  async getPermissions(_req: Request, res: Response, next: NextFunction) {
    try {
      sendSuccess(res, adminSettingsService.getPermissionCatalog());
    } catch (error) {
      next(error);
    }
  },

  async listEmployees(_req: Request, res: Response, next: NextFunction) {
    try {
      const employees = await adminSettingsService.listEmployees();
      sendSuccess(res, employees);
    } catch (error) {
      next(error);
    }
  },

  async createEmployee(req: Request, res: Response, next: NextFunction) {
    try {
      res.locals.auditLogged = true;
      const employee = await adminSettingsService.createEmployee(
        req.adminContext!,
        req.body,
        getMeta(req)
      );
      sendSuccess(res, employee, 'Employee account created', 201);
    } catch (error) {
      next(error);
    }
  },

  async updateEmployee(req: Request, res: Response, next: NextFunction) {
    try {
      res.locals.auditLogged = true;
      const employee = await adminSettingsService.updateEmployee(
        req.adminContext!,
        req.params.id,
        req.body,
        getMeta(req)
      );
      sendSuccess(res, employee, 'Employee account updated');
    } catch (error) {
      next(error);
    }
  },

  async resetEmployeePassword(req: Request, res: Response, next: NextFunction) {
    try {
      res.locals.auditLogged = true;
      await adminSettingsService.resetEmployeePassword(
        req.adminContext!,
        req.params.id,
        req.body,
        getMeta(req)
      );
      sendSuccess(res, { reset: true }, 'Password reset successfully');
    } catch (error) {
      next(error);
    }
  },

  async setEmployeeStatus(req: Request, res: Response, next: NextFunction) {
    try {
      res.locals.auditLogged = true;
      const disabled = Boolean(req.body?.disabled);
      const employee = await adminSettingsService.setEmployeeStatus(
        req.adminContext!,
        req.params.id,
        disabled,
        getMeta(req)
      );
      sendSuccess(res, employee, disabled ? 'Account disabled' : 'Account enabled');
    } catch (error) {
      next(error);
    }
  },

  async deleteEmployee(req: Request, res: Response, next: NextFunction) {
    try {
      res.locals.auditLogged = true;
      await adminSettingsService.deleteEmployee(req.adminContext!, req.params.id, getMeta(req));
      sendSuccess(res, { deleted: true }, 'Employee account deleted');
    } catch (error) {
      next(error);
    }
  },

  async listRoles(_req: Request, res: Response, next: NextFunction) {
    try {
      const roles = await adminSettingsService.listRoles();
      sendSuccess(res, roles);
    } catch (error) {
      next(error);
    }
  },

  async createRole(req: Request, res: Response, next: NextFunction) {
    try {
      res.locals.auditLogged = true;
      const role = await adminSettingsService.createRole(
        req.adminContext!,
        req.body,
        getMeta(req)
      );
      sendSuccess(res, role, 'Role template created', 201);
    } catch (error) {
      next(error);
    }
  },

  async updateRole(req: Request, res: Response, next: NextFunction) {
    try {
      res.locals.auditLogged = true;
      const role = await adminSettingsService.updateRole(
        req.adminContext!,
        req.params.id,
        req.body,
        getMeta(req)
      );
      sendSuccess(res, role, 'Role template updated');
    } catch (error) {
      next(error);
    }
  },

  async deleteRole(req: Request, res: Response, next: NextFunction) {
    try {
      res.locals.auditLogged = true;
      await adminSettingsService.deleteRole(req.adminContext!, req.params.id, getMeta(req));
      sendSuccess(res, { deleted: true }, 'Role template deleted');
    } catch (error) {
      next(error);
    }
  },
};
