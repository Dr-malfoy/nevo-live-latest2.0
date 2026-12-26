import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { authController } from '../controllers/auth.controller';
import { securityController } from '../controllers/security.controller';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { loginRateLimiter } from '../middleware/rateLimiter';
import {
  sendOtpSchema,
  resendOtpSchema,
  verifyOtpSchema,
  passwordLoginSchema,
  googleLoginSchema,
  facebookLoginSchema,
  registerSchema,
  resetPasswordSchema,
  searchAccountSchema,
} from '@bogolive/shared';

const faceUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || '').toLowerCase();
    if (mime.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/i.test(file.originalname || '')) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, or WebP selfie images are accepted.'));
    }
  },
});

const handleFaceUpload = (req: Request, res: Response, next: NextFunction) => {
  faceUpload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'selfie', maxCount: 1 },
  ])(req, res, (err: any) => {
    if (err) {
      return res.status(400).json({
        success: false,
        error: err?.message || 'Invalid selfie upload',
      });
    }
    next();
  });
};

const router = Router();

router.post('/search-account', validate(searchAccountSchema), authController.searchAccount);
router.post('/send-otp', validate(sendOtpSchema), authController.sendOtp);
router.post('/resend-otp', validate(resendOtpSchema), authController.resendOtp);
router.post('/verify-otp', validate(verifyOtpSchema), authController.verifyOtp);
router.post('/verify-face', handleFaceUpload, authController.verifyFace);
router.post('/login', loginRateLimiter(), validate(passwordLoginSchema), authController.passwordLogin);
router.post('/google', validate(googleLoginSchema), authController.googleLogin);
router.post('/facebook', validate(facebookLoginSchema), authController.facebookLogin);
router.post('/signup', handleFaceUpload, validate(registerSchema), authController.register);
router.post('/register', handleFaceUpload, validate(registerSchema), authController.register);
router.post('/reset-password', validate(resetPasswordSchema), authController.resetPassword);
router.post('/dev', authController.devLogin);

// Trusted Device management endpoints
router.get('/devices', authenticate, securityController.getDevices);
router.post('/devices/trust', authenticate, securityController.trustDevice);
router.post('/devices/logout', authenticate, securityController.removeDevice);

export default router;
