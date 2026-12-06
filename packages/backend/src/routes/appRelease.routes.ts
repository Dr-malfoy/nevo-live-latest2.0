import { Router } from 'express';
import { appReleaseController } from '../controllers/appRelease.controller';
import { rateLimiter } from '../middleware/rateLimiter';

const router = Router();

// Public rate-limited endpoint for app update checks
router.get('/latest', rateLimiter(120, 60000), appReleaseController.getLatest);

export default router;
