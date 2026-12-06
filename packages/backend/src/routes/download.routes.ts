import { Router } from 'express';
import { appReleaseController } from '../controllers/appRelease.controller';
import { rateLimiter } from '../middleware/rateLimiter';

const router = Router();

// Permanent public APK download endpoint
router.get('/latest.apk', rateLimiter(60, 60000), appReleaseController.downloadLatest);

export default router;
