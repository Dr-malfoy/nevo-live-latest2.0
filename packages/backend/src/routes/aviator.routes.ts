import { Router } from 'express';
import { aviatorController } from '../controllers/aviator.controller';
import { authenticate } from '../middleware/auth';
import { requirePermission } from '../middleware/adminRbac';

const router = Router();

// User — own bet history
router.get('/history', authenticate, aviatorController.getMyHistory);

// Public — recent crashed rounds multiplier history
router.get('/rounds', aviatorController.getRecentRounds);

// Admin — game stats
router.get('/stats', authenticate, requirePermission('dashboard'), aviatorController.getStats);

export default router;
