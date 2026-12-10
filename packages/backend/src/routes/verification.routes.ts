import { Router } from 'express';
import { verificationController } from '../controllers/verification.controller';
import { authenticate } from '../middleware/auth';
import { requirePermission } from '../middleware/adminRbac';
import { adminAuditMiddleware } from '../middleware/adminAudit';
import { validate } from '../middleware/validate';
import { submitVerificationSchema, verifyFaceSchema, submitNidSchema } from '@bogolive/shared';

const router = Router();

// User routes
router.get('/my', authenticate, verificationController.getMyRequest);
router.post('/face', authenticate, validate(verifyFaceSchema), verificationController.verifyFace);
router.post('/nid', authenticate, validate(submitNidSchema), verificationController.submitNid);
router.post('/submit', authenticate, validate(submitVerificationSchema), verificationController.submit);

// Admin routes
router.get('/', authenticate, requirePermission('verification'), verificationController.getAll);
router.put('/:id/approve', authenticate, requirePermission('verification'), adminAuditMiddleware, verificationController.approve);
router.put('/:id/reject', authenticate, requirePermission('verification'), adminAuditMiddleware, verificationController.reject);

export default router;
