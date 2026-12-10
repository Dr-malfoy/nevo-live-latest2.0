import mongoose from 'mongoose';
import { AuditLog, User } from '../models';
import { sanitizeAuditData } from '../middleware/adminAudit';

export interface RichAuditPayload {
  actorId?: string;
  actorName?: string;
  actorEmail?: string;
  module?: string;
  action: string;
  targetType?: string;
  targetId?: string;
  details?: Record<string, any>;
  before?: Record<string, any> | null;
  after?: Record<string, any> | null;
  method?: string;
  path?: string;
  statusCode?: number;
  ip?: string;
  userAgent?: string;
}

function inferModuleFromAction(action?: string, targetType?: string): string {
  const a = (action || '').toLowerCase();
  const t = (targetType || '').toLowerCase();
  if (a.startsWith('settings') || t.includes('adminrole') || t.includes('adminemployee')) return 'settings';
  if (a.includes('login')) return 'auth';
  if (a.startsWith('wallet_') || t === 'wallet') return 'wallet';
  if (a.startsWith('recharge_') || t === 'purchaseorder') return 'orders';
  if (t === 'agentpurchaseorder') return 'agent_orders';
  if (a.startsWith('withdrawal_') || t === 'withdrawalrequest') return 'withdrawals';
  if (a.startsWith('verification_') || t === 'verificationrequest') return 'verification';
  if (a.startsWith('report_') || t === 'report') return 'complaints';
  if (a.startsWith('agency_') || t === 'agency') return 'agents';
  if (t === 'gift') return 'gifts';
  if (t === 'livestream') return 'streams';
  if (t === 'user') return 'users';
  return 'general';
}

export const auditService = {
  async logRichAudit(payload: RichAuditPayload) {
    try {
      const validActor =
        payload.actorId && mongoose.isValidObjectId(payload.actorId)
          ? payload.actorId
          : undefined;

      let actorName = payload.actorName || '';
      let actorEmail = payload.actorEmail || '';

      if (validActor && (!actorName || !actorEmail)) {
        const actor = await User.findById(validActor)
          .select('nickname fullName email phone')
          .lean();
        if (actor) {
          actorName = actorName || actor.nickname || actor.fullName || 'Admin';
          actorEmail = actorEmail || actor.email || actor.phone || '';
        }
      }

      return await AuditLog.create({
        ...(validActor && { actorId: validActor }),
        actorName,
        actorEmail,
        module: payload.module || inferModuleFromAction(payload.action, payload.targetType),
        action: payload.action || 'unknown',
        targetType: payload.targetType,
        targetId: payload.targetId,
        details: payload.details ? sanitizeAuditData(payload.details) : undefined,
        before: payload.before ? sanitizeAuditData(payload.before) : undefined,
        after: payload.after ? sanitizeAuditData(payload.after) : undefined,
        method: payload.method,
        path: payload.path,
        statusCode: payload.statusCode,
        ip: payload.ip,
        userAgent: payload.userAgent,
      });
    } catch (err) {
      console.warn('[AuditService] Failed to record audit log:', err);
      return null;
    }
  },

  /**
   * Backward-compatible helper used across existing services.
   */
  async logAudit(
    actorId?: string,
    action?: string,
    targetType?: string,
    targetId?: string,
    details?: Record<string, any>,
    ip?: string
  ) {
    const validActor = actorId && mongoose.isValidObjectId(actorId) ? actorId : undefined;
    return this.logRichAudit({
      actorId: validActor,
      action: action || 'unknown',
      targetType,
      targetId,
      details: {
        ...details,
        ...(actorId && !validActor ? { rawActorId: actorId } : {}),
      },
      ip,
    });
  },

  async getAuditMembers() {
    const members = await User.find({
      $or: [{ isAdmin: true }, { role: 'admin' }],
    })
      .select('uid nickname fullName email phone role adminLevel adminDisabled createdAt')
      .sort({ adminLevel: 1, nickname: 1 })
      .lean();

    return members.map((m: any) => ({
      _id: String(m._id),
      uid: m.uid || '',
      name: m.nickname || m.fullName || 'Admin',
      email: m.email || m.phone || '',
      adminLevel: m.adminLevel || 'super_admin',
      isDisabled: Boolean(m.adminDisabled || m.isBanned),
    }));
  },

  async getAuditLogs(query: {
    actorId?: string;
    module?: string;
    targetType?: string;
    action?: string;
    from?: string;
    to?: string;
    search?: string;
    page: number;
    limit: number;
  }) {
    const filter: any = {};
    if (query.actorId && mongoose.isValidObjectId(query.actorId)) {
      filter.actorId = new mongoose.Types.ObjectId(query.actorId);
    }
    if (query.module) filter.module = query.module;
    if (query.targetType) filter.targetType = query.targetType;
    if (query.action) filter.action = { $regex: query.action.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };

    if (query.from || query.to) {
      filter.createdAt = {};
      if (query.from) filter.createdAt.$gte = new Date(query.from);
      if (query.to) {
        const end = new Date(query.to);
        if (query.to.length <= 10) end.setHours(23, 59, 59, 999);
        filter.createdAt.$lte = end;
      }
    }

    if (query.search && query.search.trim()) {
      const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [
        { actorName: regex },
        { actorEmail: regex },
        { module: regex },
        { action: regex },
        { targetType: regex },
        { targetId: regex },
        { path: regex },
        { ip: regex },
      ];
    }

    const total = await AuditLog.countDocuments(filter);
    const data = await AuditLog.find(filter)
      .populate('actorId', 'uid nickname email phone role adminLevel')
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean();

    return { data, total };
  },
};
