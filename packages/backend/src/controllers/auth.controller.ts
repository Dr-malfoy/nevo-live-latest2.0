import { Request, Response, NextFunction } from 'express';
import { authService } from '../services/auth.service';
import { auditService } from '../services/audit.service';
import { notificationService } from '../services/notification.service';
import { sendSuccess, sendError } from '../utils/response';

function sendLoginAlert(userId: string, req: Request, method: string) {
  try {
    const ua = String(req.headers['user-agent'] || 'Unknown Device').slice(0, 150);
    const ip = String(req.headers['x-forwarded-for'] || req.ip || 'Unknown IP').split(',')[0].trim();
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    notificationService
      .createNotification({
        userId,
        type: 'security_alerts',
        title: 'New Account Login Detected',
        message: `Your ID logged in via ${method} on ${dateStr} at ${timeStr}.\nDevice: ${ua}\nLocation/IP: ${ip}`,
        targetUrl: '/messages/official/security_alerts',
        data: { method, device: ua, ip, date: dateStr, time: timeStr },
      })
      .catch(() => {});
  } catch {}
}

export const authController = {
  async sendOtp(req: Request, res: Response, next: NextFunction) {
    try {
      const { phone, channel, purpose } = req.body;
      const result = await authService.sendOtp(phone, channel, purpose);
      sendSuccess(res, result, result.message);
    } catch (error) {
      next(error);
    }
  },

  async resendOtp(req: Request, res: Response, next: NextFunction) {
    try {
      const { phone, channel, purpose } = req.body;
      const result = await authService.resendOtp(phone, channel, purpose);
      sendSuccess(res, result, result.message);
    } catch (error) {
      next(error);
    }
  },

  async verifyOtp(req: Request, res: Response, next: NextFunction) {
    try {
      const { phone, code, idToken, purpose } = req.body;
      const deviceId = (req.body.deviceId || req.headers['x-device-id'] || '') as string;
      if (purpose === 'signup') {
        const result = await authService.verifyOtpOnly(phone, code, 'signup');
        sendSuccess(res, result, 'Phone number verified successfully');
      } else {
        const result = await authService.verifyOtpAndLogin(phone, code, idToken, purpose || 'login', deviceId);
        if (result?.user?._id) {
        sendLoginAlert(String(result.user._id), req, 'Password');
      }
      sendSuccess(res, result, 'Login successful');
      }
    } catch (error) {
      next(error);
    }
  },

  async passwordLogin(req: Request, res: Response, next: NextFunction) {
    try {
      const identifier = req.body.phone || req.body.identifier || req.body.email;
      const { password } = req.body;
      const deviceId = (req.body.deviceId || req.headers['x-device-id'] || '') as string;
      const result = await authService.loginWithPassword(identifier, password, deviceId);
      if (result.user?.isAdmin || result.user?.role === 'admin') {
        auditService
          .logRichAudit({
            actorId: String(result.user._id),
            actorName: result.user.nickname || result.user.fullName || 'Admin',
            actorEmail: result.user.email || result.user.phone || '',
            module: 'auth',
            action: 'admin_login',
            targetType: 'User',
            targetId: String(result.user._id),
            details: { method: 'password', adminLevel: result.user.adminLevel || 'super_admin' },
            method: 'POST',
            path: '/api/auth/login',
            statusCode: 200,
            ip: req.ip,
            userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
          })
          .catch(() => {});
      }
      if (result?.user?._id) {
        sendLoginAlert(String(result.user._id), req, 'Password');
      }
      sendSuccess(res, result, 'Login successful');
    } catch (error) {
      next(error);
    }
  },

  async googleLogin(req: Request, res: Response, next: NextFunction) {
    try {
      const { idToken, country } = req.body;
      const deviceId = (req.body.deviceId || req.headers['x-device-id'] || '') as string;
      const result = await authService.loginWithGoogle(idToken, country, deviceId);
      if (result.user?.isAdmin || result.user?.role === 'admin') {
        auditService
          .logRichAudit({
            actorId: String(result.user._id),
            actorName: result.user.nickname || result.user.fullName || 'Admin',
            actorEmail: result.user.email || result.user.phone || '',
            module: 'auth',
            action: 'admin_login',
            targetType: 'User',
            targetId: String(result.user._id),
            details: { method: 'google', adminLevel: result.user.adminLevel || 'super_admin' },
            method: 'POST',
            path: '/api/auth/google',
            statusCode: 200,
            ip: req.ip,
            userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
          })
          .catch(() => {});
      }
      if (result?.user?._id) {
        sendLoginAlert(String(result.user._id), req, 'Password');
      }
      sendSuccess(res, result, 'Login successful');
    } catch (error) {
      next(error);
    }
  },

  async facebookLogin(req: Request, res: Response, next: NextFunction) {
    try {
      const { idToken, accessToken, country } = req.body;
      const deviceId = (req.body.deviceId || req.headers['x-device-id'] || '') as string;
      const result = await authService.loginWithFacebook(idToken, accessToken, country, deviceId);
      sendSuccess(res, result, 'Facebook login successful');
    } catch (error) {
      next(error);
    }
  },

  async devLogin(req: Request, res: Response, next: NextFunction) {
    try {
      const { phone, nickname } = req.body;
      const result = await authService.devLogin(phone, nickname);
      sendSuccess(res, result, 'Dev login successful');
    } catch (error) {
      next(error);
    }
  },

  async searchAccount(req: Request, res: Response, next: NextFunction) {
    try {
      const query = (req.body.query || req.query.query || '') as string;
      const result = await authService.searchAccount(query);
      sendSuccess(res, result, 'Account found');
    } catch (error) {
      next(error);
    }
  },

  async register(req: Request, res: Response, next: NextFunction) {
    try {
      const deviceId = (req.body.deviceId || req.headers['x-device-id'] || '') as string;
      const result = await authService.register({ ...req.body, deviceId: req.body.deviceId || deviceId });
      sendSuccess(res, result, 'Registration successful', 201);
    } catch (error) {
      next(error);
    }
  },

  async resetPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const { phone, newPassword, code, idToken, verificationToken } = req.body;
      const result = await authService.resetPassword(phone, newPassword, code, idToken, verificationToken);
      sendSuccess(res, result, 'Password updated successfully');
    } catch (error) {
      next(error);
    }
  },
};

