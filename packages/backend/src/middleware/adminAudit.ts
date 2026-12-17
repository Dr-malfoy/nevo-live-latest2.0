import { Request, Response, NextFunction } from 'express';
import { auditService } from '../services/audit.service';

const SENSITIVE_KEY_PATTERN =
  /password|passwd|token|secret|authorization|cookie|credential|privatekey|apikey|pin|resetlink/i;

/**
 * Recursively clones and redacts any sensitive fields so passwords, tokens,
 * and secrets are never persisted in AuditLog entries.
 */
export function sanitizeAuditData(input: any, depth = 0): any {
  if (input === null || input === undefined) return input;
  if (depth > 5) return '[Truncated]';

  if (typeof input === 'string') {
    return input.length > 500 ? `${input.slice(0, 500)}…` : input;
  }
  if (typeof input === 'number' || typeof input === 'boolean') {
    return input;
  }
  if (input instanceof Date) {
    return input.toISOString();
  }
  if (Array.isArray(input)) {
    return input.slice(0, 50).map((item) => sanitizeAuditData(item, depth + 1));
  }
  if (typeof input === 'object') {
    const out: Record<string, any> = {};
    for (const [key, val] of Object.entries(input)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = sanitizeAuditData(val, depth + 1);
      }
    }
    return out;
  }
  return String(input);
}

const PATH_MODULE_MAP: Array<{ prefix: string; module: string; targetType: string }> = [
  { prefix: '/api/admin/settings/roles', module: 'settings', targetType: 'AdminRole' },
  { prefix: '/api/admin/settings/employees', module: 'settings', targetType: 'AdminEmployee' },
  { prefix: '/api/admin/settings', module: 'settings', targetType: 'Settings' },
  { prefix: '/api/admin/monitor', module: 'monitor', targetType: 'CoinDiamondGrantLog' },
  { prefix: '/api/admin/audit-logs', module: 'audit_logs', targetType: 'AuditLog' },
  { prefix: '/api/admin/users', module: 'users', targetType: 'User' },
  { prefix: '/api/admin/user-badges', module: 'user_badges', targetType: 'User' },
  { prefix: '/api/admin/hosts', module: 'hosts', targetType: 'User' },
  { prefix: '/api/admin/host-applications', module: 'host_applications', targetType: 'HostApplication' },
  { prefix: '/api/admin/host-bonuses', module: 'host_applications', targetType: 'HostBonusCycle' },
  { prefix: '/api/admin/diamond-seller', module: 'diamond_sellers', targetType: 'DiamondSellerApplication' },
  { prefix: '/api/admin/streams', module: 'streams', targetType: 'LiveStream' },
  { prefix: '/api/admin/gift-categories', module: 'giftCategories', targetType: 'GiftCategory' },
  { prefix: '/api/admin/economy', module: 'gifts', targetType: 'GiftEconomyConfig' },
  { prefix: '/api/admin/lucky', module: 'luckyConfig', targetType: 'LuckyGiftConfig' },
  { prefix: '/api/admin/gifts', module: 'gifts', targetType: 'Gift' },
  { prefix: '/api/admin/badges', module: 'badges', targetType: 'StoreItem' },
  { prefix: '/api/admin/agents', module: 'agents', targetType: 'Agent' },
  { prefix: '/api/admin/agencies', module: 'agents', targetType: 'Agency' },
  { prefix: '/api/admin/orders', module: 'orders', targetType: 'PurchaseOrder' },
  { prefix: '/api/admin/purchase-orders', module: 'orders', targetType: 'PurchaseOrder' },
  { prefix: '/api/admin/agent-orders', module: 'agent_orders', targetType: 'AgentPurchaseOrder' },
  { prefix: '/api/admin/withdrawal-requests', module: 'withdrawals', targetType: 'WithdrawalRequest' },
  { prefix: '/api/admin/reports', module: 'complaints', targetType: 'Report' },
  { prefix: '/api/admin/contact-messages', module: 'support_tickets', targetType: 'ContactMessage' },
  { prefix: '/api/admin/telegram-config', module: 'support_tickets', targetType: 'AppConfig' },
  { prefix: '/api/admin/wallet', module: 'wallet', targetType: 'Wallet' },
  { prefix: '/api/admin/payment-config', module: 'payment_config', targetType: 'PaymentConfig' },
  { prefix: '/api/admin/custom-methods', module: 'payment_config', targetType: 'PaymentMethod' },
  { prefix: '/api/admin/reward-config', module: 'rewards', targetType: 'DailyRewardConfig' },
  { prefix: '/api/admin/payment-info', module: 'payment_info', targetType: 'AdminPaymentInfo' },
  { prefix: '/api/admin/official-notifications', module: 'official_notifications', targetType: 'OfficialNotification' },
  { prefix: '/api/admin/asset-password', module: 'asset_passwords', targetType: 'User' },
  { prefix: '/api/admin/app-releases', module: 'app_releases', targetType: 'AppRelease' },
  { prefix: '/api/admin/analytics', module: 'analytics', targetType: 'Analytics' },
  { prefix: '/api/verification', module: 'verification', targetType: 'VerificationRequest' },
  { prefix: '/api/agency', module: 'agents', targetType: 'Agency' },
];

export function inferModuleFromPath(fullPath: string): { module: string; targetType: string } {
  const clean = (fullPath || '').split('?')[0];
  for (const entry of PATH_MODULE_MAP) {
    if (clean.startsWith(entry.prefix)) {
      return { module: entry.module, targetType: entry.targetType };
    }
  }
  return { module: 'general', targetType: 'AdminAction' };
}

function inferActionName(method: string, fullPath: string, moduleName: string): string {
  const clean = (fullPath || '').split('?')[0];
  const segments = clean.split('/').filter(Boolean);
  const last = segments[segments.length - 1] || '';

  const verbMap: Record<string, string> = {
    POST: 'create',
    PUT: 'update',
    PATCH: 'update',
    DELETE: 'delete',
  };
  const verb = verbMap[method.toUpperCase()] || method.toLowerCase();

  // If the last segment is an action keyword (ban, confirm, reject, approve, end, reset, unlock, review, settle, transfer, deduct)
  const actionKeywords = new Set([
    'ban',
    'unban',
    'badge',
    'recalculate-badges',
    'seller-type',
    'confirm',
    'reject',
    'approve',
    'end',
    'review',
    'settle',
    'transfer',
    'deduct',
    'reset',
    'unlock',
    'reset-password',
    'reveal-contact',
    'send-reset-link',
    'status',
    'external',
  ]);

  if (actionKeywords.has(last)) {
    return `${moduleName}_${last.replace(/-/g, '_')}`;
  }
  return `${moduleName}_${verb}`;
}

/**
 * Central Express audit middleware for all mutating admin endpoints.
 * Automatically captures actor, module, action, target, sanitized request body,
 * optional res.locals before/after snapshots, IP, and User-Agent on response finish.
 */
export const adminAuditMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  const fullPath = req.originalUrl || req.url;

  res.on('finish', () => {
    // Only record completed requests that passed auth (and avoid double-logging if controller explicitly wrote a rich entry)
    if (res.locals.auditLogged) return;
    if (res.statusCode >= 500 || res.statusCode === 401 || res.statusCode === 403) return;
    if (!req.adminContext && !req.user?.userId) return;

    const { module, targetType } = inferModuleFromPath(fullPath);
    const action = res.locals.auditAction || inferActionName(method, fullPath, module);
    const targetId =
      res.locals.auditTargetId ||
      req.params?.id ||
      req.body?.targetId ||
      req.body?.userId ||
      req.body?.agentId ||
      undefined;

    const sanitizedBody =
      req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0
        ? sanitizeAuditData(req.body)
        : undefined;

    auditService
      .logRichAudit({
        actorId: req.adminContext?.userId || req.user?.userId,
        actorName: req.adminContext?.name,
        actorEmail: req.adminContext?.email,
        module: res.locals.auditModule || module,
        action,
        targetType: res.locals.auditTargetType || targetType,
        targetId: targetId ? String(targetId) : undefined,
        details: res.locals.auditDetails
          ? sanitizeAuditData(res.locals.auditDetails)
          : sanitizedBody,
        before: res.locals.auditBefore ? sanitizeAuditData(res.locals.auditBefore) : undefined,
        after: res.locals.auditAfter ? sanitizeAuditData(res.locals.auditAfter) : undefined,
        method,
        path: fullPath.split('?')[0],
        statusCode: res.statusCode,
        ip: req.ip,
        userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
      })
      .catch(() => {});
  });

  next();
};
