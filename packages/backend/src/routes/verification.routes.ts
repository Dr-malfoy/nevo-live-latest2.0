import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { verificationController } from '../controllers/verification.controller';
import { authenticate } from '../middleware/auth';
import { requirePermission } from '../middleware/adminRbac';
import { adminAuditMiddleware } from '../middleware/adminAudit';
import { validate } from '../middleware/validate';
import { submitVerificationSchema, submitNidSchema } from '@bogolive/shared';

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
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (!ct.includes('multipart/form-data')) {
    return next();
  }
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

// User routes
router.get('/my', authenticate, verificationController.getMyRequest);
router.post('/face', authenticate, handleFaceUpload, verificationController.verifyFace);
router.post('/nid', authenticate, validate(submitNidSchema), verificationController.submitNid);
router.post('/submit', authenticate, validate(submitVerificationSchema), verificationController.submit);

// Admin routes
router.get('/', authenticate, requirePermission('verification'), verificationController.getAll);
router.put('/:id/approve', authenticate, requirePermission('verification'), adminAuditMiddleware, verificationController.approve);
router.put('/:id/reject', authenticate, requirePermission('verification'), adminAuditMiddleware, verificationController.reject);

export default router;
