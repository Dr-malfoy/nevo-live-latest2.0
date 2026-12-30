import { Request, Response, NextFunction } from 'express';
import { authService } from '../services/auth.service';
import { faceVerificationService } from '../services/faceVerification.service';
import { auditService } from '../services/audit.service';
import { notificationService } from '../services/notification.service';
import { sendSuccess, sendError } from '../utils/response';
import { parseDeviceInfo, extractClientIp, formatIpLocation } from '../utils/requestInfo';

function sendLoginAlert(userId: string, req: Request, method: string) {
  try {
    const device = parseDeviceInfo(req.headers['user-agent']);
    const ip = extractClientIp(req);
    const location = formatIpLocation(ip);
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    notificationService
      .createNotification({
        userId,
        type: 'security_alerts',
        title: 'New Account Login Detected',
        message: `Your ID logged in via ${method} on ${dateStr} at ${timeStr}.\nDevice: ${device}\nLocation: ${location}`,
        targetUrl: '/messages/official/security_alerts',
        data: { method, device, ip, location, date: dateStr, time: timeStr },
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
        const result = await authService.verifyOtpAndLogin(phone, code, idToken, purpose || 'login', deviceId, req);
        if (result?.user?._id && !result.isNewUntrustedDevice) {
          sendLoginAlert(String(result.user._id), req, 'OTP');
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
      const result = await authService.loginWithPassword(identifier, password, deviceId, req);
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
      if (result?.user?._id && !result.isNewUntrustedDevice) {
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
      const referralCode = (
        req.body.referralCode ||
        req.body.inviteCode ||
        req.body.ref ||
        (typeof req.query.state === 'string' ? req.query.state : '') ||
        ''
      ) as string;
      const deviceId = (req.body.deviceId || req.headers['x-device-id'] || '') as string;
      const result = await authService.loginWithGoogle(idToken, country, deviceId, req, referralCode);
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
      if (result?.user?._id && !result.isNewUntrustedDevice) {
        sendLoginAlert(String(result.user._id), req, 'Google');
      }
      sendSuccess(res, result, 'Login successful');
    } catch (error) {
      next(error);
    }
  },

  async facebookLogin(req: Request, res: Response, next: NextFunction) {
    try {
      const { idToken, accessToken, country } = req.body;
      const referralCode = (
        req.body.referralCode ||
        req.body.inviteCode ||
        req.body.ref ||
        (typeof req.query.state === 'string' ? req.query.state : '') ||
        ''
      ) as string;
      const deviceId = (req.body.deviceId || req.headers['x-device-id'] || '') as string;
      const result = await authService.loginWithFacebook(idToken, accessToken, country, deviceId, req, referralCode);
      if (result?.user?._id && !result.isNewUntrustedDevice) {
        sendLoginAlert(String(result.user._id), req, 'Facebook');
      }
      sendSuccess(res, result, 'Facebook login successful');
    } catch (error) {
      next(error);
    }
  },

  async devLogin(req: Request, res: Response, next: NextFunction) {
    try {
      const { phone, nickname } = req.body;
      const result = await authService.devLogin(phone, nickname, req);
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

  async verifyFace(req: Request, res: Response, next: NextFunction) {
    try {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const uploadedFile = files?.file?.[0] || files?.selfie?.[0] || req.file;
      let imageBuffer: Buffer | undefined = uploadedFile?.buffer;
      let mimetype = uploadedFile?.mimetype || 'image/jpeg';
      let originalname = uploadedFile?.originalname || 'selfie.jpg';

      if (!imageBuffer && typeof req.body?.base64Image === 'string' && req.body.base64Image.trim()) {
        const match = req.body.base64Image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (match) {
          mimetype = match[1];
          imageBuffer = Buffer.from(match[2], 'base64');
        } else {
          imageBuffer = Buffer.from(req.body.base64Image, 'base64');
        }
      }

      if (!imageBuffer || imageBuffer.length < 100) {
        return sendError(res, 'A front-facing selfie image is required for face verification.', 400);
      }

      const identifierHint = String(
        req.body?.phone || req.body?.email || req.body?.username || req.body?.fullName || ''
      ).trim() || undefined;

      const result = await faceVerificationService.verifyLiveSelfie({
        imageBuffer,
        originalname,
        mimetype,
        identifierHint,
        req,
        source: 'face_scan',
      });

      sendSuccess(res, result, 'Live face verified and unique.');
    } catch (error) {
      next(error);
    }
  },

  async register(req: Request, res: Response, next: NextFunction) {
    try {
      const deviceId = (req.body.deviceId || req.headers['x-device-id'] || '') as string;
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const uploadedFile = files?.file?.[0] || files?.selfie?.[0] || req.file;
      let selfieBuffer: Buffer | undefined = uploadedFile?.buffer;
      let selfieMimetype = uploadedFile?.mimetype || 'image/jpeg';
      const selfieOriginalname = uploadedFile?.originalname || 'selfie.jpg';

      if (!selfieBuffer && typeof req.body?.base64Image === 'string' && req.body.base64Image.trim()) {
        const match = req.body.base64Image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (match) {
          selfieMimetype = match[1];
          selfieBuffer = Buffer.from(match[2], 'base64');
        } else {
          selfieBuffer = Buffer.from(req.body.base64Image, 'base64');
        }
      }

      const result = await authService.register(
        {
          ...req.body,
          deviceId: req.body.deviceId || deviceId,
          selfieBuffer,
          selfieMimetype,
          selfieOriginalname,
        },
        undefined,
        undefined,
        undefined,
        undefined,
        req
      );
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

