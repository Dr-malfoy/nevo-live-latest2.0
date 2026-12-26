import crypto from 'crypto';
import type { Request } from 'express';
import { Notification, User, type IUserDocument } from '../models';
import { AppError } from '../middleware/errorHandler';
import { notificationService } from './notification.service';
import { getIO } from '../socket';
import { parseDeviceInfo, extractClientIp, formatIpLocation } from '../utils/requestInfo';

export interface DeviceContext {
  deviceId: string;
  deviceName: string;
  ip: string;
  location: string;
}

export function extractDeviceContext(
  req?: Request,
  explicitDeviceId?: string,
  explicitDeviceName?: string
): DeviceContext {
  const rawId =
    explicitDeviceId ||
    (req?.body?.deviceId as string | undefined) ||
    (req?.headers?.['x-device-id'] as string | undefined) ||
    '';
  const ip = extractClientIp(req);
  const ua = String(req?.headers?.['user-agent'] || '');
  let deviceId = String(rawId || '').trim();
  if (!deviceId && req) {
    deviceId = `ua_${crypto
      .createHash('sha256')
      .update(`${ua}|${ip}`)
      .digest('hex')
      .slice(0, 24)}`;
  }

  const rawName =
    explicitDeviceName ||
    (req?.body?.deviceName as string | undefined) ||
    (req?.headers?.['x-device-name'] as string | undefined) ||
    '';
  const deviceName = String(rawName || '').trim() || parseDeviceInfo(req?.headers?.['user-agent']);

  const location = formatIpLocation(ip);

  return { deviceId, deviceName, ip, location };
}

function buildDeviceEntry(
  ctx: DeviceContext,
  opts: { isTrusted: boolean; isPrimary: boolean; now?: Date }
) {
  const now = opts.now || new Date();
  return {
    deviceId: ctx.deviceId,
    deviceName: ctx.deviceName || 'Unknown Device',
    isTrusted: opts.isTrusted,
    isPrimary: opts.isPrimary,
    ip: ctx.ip || '',
    location: ctx.location || '',
    firstSeenAt: now,
    lastLoginAt: now,
  };
}

export const deviceSecurityService = {
  /**
   * Registers the signup device as primary & trusted on a newly created account.
   */
  registerDeviceOnSignup(user: IUserDocument, ctx: DeviceContext): void {
    if (!ctx.deviceId) return;
    if (!Array.isArray(user.devices)) {
      user.devices = [];
    }
    const existing = user.devices.find((d) => d.deviceId === ctx.deviceId);
    if (!existing) {
      user.devices.push(buildDeviceEntry(ctx, { isTrusted: true, isPrimary: true }));
    }
    if (!user.deviceId) {
      user.deviceId = ctx.deviceId;
    }
  },

  /**
   * Records a login from a device:
   * - Legacy users with empty/missing `devices` array get their first post-update device as primary & trusted.
   * - Known devices get `lastLoginAt` / `deviceName` / `ip` / `location` refreshed.
   * - Unrecognized devices are added with `isTrusted: false, isPrimary: false` and trigger a real-time Security alert.
   */
  async recordDeviceLogin(
    user: IUserDocument,
    ctx: DeviceContext,
    method: string
  ): Promise<{ isNewUntrustedDevice: boolean }> {
    if (!ctx.deviceId) {
      return { isNewUntrustedDevice: false };
    }

    const now = new Date();
    if (!Array.isArray(user.devices)) {
      user.devices = [];
    }

    // Legacy user migration: first device recorded post-update becomes primary & trusted
    if (user.devices.length === 0) {
      user.devices.push(buildDeviceEntry(ctx, { isTrusted: true, isPrimary: true, now }));
      if (!user.deviceId) {
        user.deviceId = ctx.deviceId;
      }
      await user.save().catch(() => {});
      return { isNewUntrustedDevice: false };
    }

    const existing = user.devices.find((d) => d.deviceId === ctx.deviceId);
    if (existing) {
      existing.lastLoginAt = now;
      if (ctx.deviceName && ctx.deviceName !== 'Unknown Device') {
        existing.deviceName = ctx.deviceName;
      }
      if (ctx.ip) existing.ip = ctx.ip;
      if (ctx.location) existing.location = ctx.location;
      await user.save().catch(() => {});
      return { isNewUntrustedDevice: false };
    }

    // New / unrecognized device -> untrusted
    user.devices.push(buildDeviceEntry(ctx, { isTrusted: false, isPrimary: false, now }));
    await user.save().catch(() => {});

    const dateStr = now.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    const timeStr = now.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const loginTimestamp = new Date().toISOString();
    notificationService
      .createNotification({
        userId: user._id.toString(),
        type: 'security_alerts',
        title: 'New Unrecognized Device Login',
        message: `Your account was accessed from an untrusted device via ${method} on ${dateStr} at ${timeStr}.\nDevice: ${ctx.deviceName}\nLocation: ${ctx.location || 'Unknown'}\nWithdrawals are blocked on this device until approved from your primary trusted device.`,
        targetUrl: '/messages/official/security_alerts',
        data: {
          event: 'untrusted_device_login',
          type: 'new_device_login',
          method,
          deviceId: ctx.deviceId,
          newDeviceId: ctx.deviceId,
          device: ctx.deviceName,
          deviceName: ctx.deviceName,
          ip: ctx.ip,
          location: ctx.location,
          date: dateStr,
          time: timeStr,
          timestamp: loginTimestamp,
          actionTaken: null,
        },
      })
      .catch(() => {});

    try {
      const io = getIO();
      const userIdStr = user._id.toString();
      const alertPayload = {
        type: 'new_device_login',
        deviceId: ctx.deviceId,
        newDeviceId: ctx.deviceId,
        deviceName: ctx.deviceName,
        ip: ctx.ip,
        location: ctx.location || 'Unknown',
        method,
        date: dateStr,
        time: timeStr,
        timestamp: loginTimestamp,
        lastLoginAt: loginTimestamp,
      };
      io.to(`user:${userIdStr}`).emit('security:new_device_login', alertPayload);
      io.to(userIdStr).emit('security:new_device_login', alertPayload);
    } catch {}

    return { isNewUntrustedDevice: true };
  },

  /**
   * Enforces that the requesting device exists in `user.devices` and has `isTrusted === true`.
   * Safely migrates legacy users who have no `devices` array yet when a valid deviceId is present.
   */
  async assertTrustedDeviceForWithdrawal(
    user: IUserDocument,
    ctx: DeviceContext
  ): Promise<void> {
    if (!ctx.deviceId) {
      throw new AppError(
        "Withdrawal is disabled on this device. Please confirm 'This is my device' from your primary trusted device first.",
        403,
        'UNTRUSTED_DEVICE'
      );
    }

    if (!Array.isArray(user.devices) || user.devices.length === 0) {
      // Legacy account without devices array: auto-register current device as primary & trusted
      user.devices = [buildDeviceEntry(ctx, { isTrusted: true, isPrimary: true })];
      if (!user.deviceId) {
        user.deviceId = ctx.deviceId;
      }
      await user.save();
      return;
    }

    const device = user.devices.find((d) => d.deviceId === ctx.deviceId);
    if (!device || device.isTrusted !== true) {
      throw new AppError(
        "Withdrawal is disabled on this device. Please confirm 'This is my device' from your primary trusted device first.",
        403,
        'UNTRUSTED_DEVICE'
      );
    }
  },

  async getDevices(userId: string, ctx: DeviceContext) {
    const user = await User.findById(userId);
    if (!user) throw new AppError('User not found', 404);

    if ((!Array.isArray(user.devices) || user.devices.length === 0) && ctx.deviceId) {
      user.devices = [buildDeviceEntry(ctx, { isTrusted: true, isPrimary: true })];
      if (!user.deviceId) {
        user.deviceId = ctx.deviceId;
      }
      await user.save();
    }

    const list = Array.isArray(user.devices) ? user.devices : [];
    const current = ctx.deviceId ? list.find((d) => d.deviceId === ctx.deviceId) : undefined;

    const devices = list
      .map((d) => ({
        deviceId: d.deviceId,
        deviceName: d.deviceName || 'Unknown Device',
        isTrusted: Boolean(d.isTrusted),
        isPrimary: Boolean(d.isPrimary),
        ip: d.ip || '',
        location: d.location || '',
        firstSeenAt: d.firstSeenAt,
        lastLoginAt: d.lastLoginAt,
        isCurrent: Boolean(ctx.deviceId && d.deviceId === ctx.deviceId),
      }))
      .sort((a, b) => {
        if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
        if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
        return new Date(b.lastLoginAt).getTime() - new Date(a.lastLoginAt).getTime();
      });

    return {
      currentDeviceId: ctx.deviceId,
      isCurrentDeviceTrusted: Boolean(current?.isTrusted),
      devices,
    };
  },

  async trustDevice(userId: string, targetDeviceId: string, ctx: DeviceContext) {
    const user = await User.findById(userId);
    if (!user) throw new AppError('User not found', 404);

    const list = Array.isArray(user.devices) ? user.devices : [];
    const requestingDevice = ctx.deviceId ? list.find((d) => d.deviceId === ctx.deviceId) : undefined;
    if (!requestingDevice || requestingDevice.isTrusted !== true) {
      throw new AppError(
        'Log in from your original trusted device to approve this device and unlock withdrawals.',
        403,
        'UNTRUSTED_DEVICE'
      );
    }

    const target = list.find((d) => d.deviceId === targetDeviceId);
    if (!target) {
      throw new AppError('Device not found', 404);
    }

    target.isTrusted = true;
    if (Array.isArray(user.revokedDeviceSessions)) {
      user.revokedDeviceSessions = user.revokedDeviceSessions.filter(
        (s) => s.deviceId !== targetDeviceId
      );
    }
    await user.save();

    await Notification.updateMany(
      {
        userId,
        type: 'security_alerts',
        'data.event': 'untrusted_device_login',
        'data.deviceId': targetDeviceId,
        'data.actionTaken': null,
      },
      { $set: { 'data.actionTaken': 'trusted' } }
    ).catch(() => {});

    try {
      const io = getIO();
      io.to(`device:${userId}:${targetDeviceId}`).emit('security:device_trusted', {
        deviceId: targetDeviceId,
      });
      io.to(`user:${userId}`).emit('security:device_trusted', {
        deviceId: targetDeviceId,
      });
    } catch {}

    return this.getDevices(userId, ctx);
  },

  async removeDevice(userId: string, targetDeviceId: string, ctx: DeviceContext) {
    const user = await User.findById(userId);
    if (!user) throw new AppError('User not found', 404);

    const list = Array.isArray(user.devices) ? user.devices : [];
    const requestingDevice = ctx.deviceId ? list.find((d) => d.deviceId === ctx.deviceId) : undefined;
    if (!requestingDevice || requestingDevice.isTrusted !== true) {
      throw new AppError(
        'Only a trusted device can remove or revoke another device.',
        403,
        'UNTRUSTED_DEVICE'
      );
    }

    const target = list.find((d) => d.deviceId === targetDeviceId);
    if (!target) {
      throw new AppError('Device not found', 404);
    }
    if (target.isPrimary) {
      throw new AppError('Primary trusted device cannot be removed.', 400);
    }
    if (ctx.deviceId && target.deviceId === ctx.deviceId) {
      throw new AppError('You cannot remove the device you are currently using.', 400);
    }

    user.devices = list.filter((d) => d.deviceId !== targetDeviceId);
    const prevRevoked = Array.isArray(user.revokedDeviceSessions)
      ? user.revokedDeviceSessions.filter((s) => s.deviceId !== targetDeviceId)
      : [];
    prevRevoked.push({ deviceId: targetDeviceId, revokedAt: new Date() });
    user.revokedDeviceSessions = prevRevoked;
    await user.save();

    await Notification.updateMany(
      {
        userId,
        type: 'security_alerts',
        'data.event': 'untrusted_device_login',
        'data.deviceId': targetDeviceId,
        'data.actionTaken': null,
      },
      { $set: { 'data.actionTaken': 'logged_out' } }
    ).catch(() => {});

    try {
      const io = getIO();
      const revokePayload = {
        reason: 'Device session was logged out from a trusted device.',
        deviceId: targetDeviceId,
        targetDeviceId,
      };
      io.to(`device:${userId}:${targetDeviceId}`).emit('force_logout', revokePayload);
      io.to(`device:${userId}:${targetDeviceId}`).emit('account:session-revoked', revokePayload);
      io.to(`device:${userId}:${targetDeviceId}`).emit('security:force_logout', revokePayload);
      io.to(`user:${userId}`).emit('security:force_logout', revokePayload);
      io.to(userId).emit('security:force_logout', revokePayload);
      io.to(`user:${userId}`).emit('security:device_revoked', {
        deviceId: targetDeviceId,
        targetDeviceId,
      });
    } catch {}

    return this.getDevices(userId, ctx);
  },
};
