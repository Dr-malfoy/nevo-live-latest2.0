import { Router } from 'express';
import { rouletteController } from '../controllers/roulette.controller';
import { authenticate } from '../middleware/auth';
import { requirePermission } from '../middleware/adminRbac';

const router = Router();

// User — own bet history
router.get('/history', authenticate, rouletteController.getMyHistory);

// Admin — game stats
router.get('/stats', authenticate, requirePermission('dashboard'), rouletteController.getStats);

export default router;
