import express from 'express';
import path from 'path';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import roomOverlayRoutes from './routes/roomOverlay.routes';
import { errorHandler } from './middleware/errorHandler';
import { rateLimiter } from './middleware/rateLimiter';
import {
  authRoutes,
  userRoutes,
  streamRoutes,
  giftRoutes,
  transactionRoutes,
  roomRoutes,
  momentRoutes,
  agencyRoutes,
  adminRoutes,
  agentRoutes,
  notificationRoutes,
  reportRoutes,
  chatRoutes,
  callRoutes,
  officialNotificationRoutes,
  contactRoutes,
  teenpattiRoutes,
  rouletteRoutes,
  aviatorRoutes,
  uploadRoutes,
  paymentRoutes,
  rewardRoutes,
  verificationRoutes,
  rankingRoutes,
  storeRoutes,
  securityRoutes,
  taskRoutes,
  referralRoutes,
  incomeRoutes,
  transferRoutes,
  walletRoutes,
  pkRoutes,
  levelRoutes,
  fanclubRoutes,
  fangroupRoutes,
  streamerRoutes,
  gamesHubRoutes,
  activityRoutes,
  storyRoutes,
  noteRoutes,
  videoRoutes,
  historyRoutes,
  achievementRoutes,
  diamondSellerRoutes,
  luckySpinRoutes,
  hostWageRoutes,
  appReleaseRoutes,
  downloadRoutes,
  guardianRoutes,
} from './routes';

const app = express();
app.set('trust proxy', 1);


const allowedOrigins = [
  "capacitor://localhost",
  "http://localhost",
  "https://localhost",
  "https://navoapp.shop",
  "https://navolive.fly.dev",
  "https://navolive-app.onrender.com",
  "https://navolive-app-user-jq5o.onrender.com",
  "https://navolive-app-admin.onrender.com",
  "http://localhost:3000",
  "http://localhost:3001",
  "http://localhost:3002",
];

// Global middleware
app.use(helmet({
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  crossOriginResourcePolicy: false,
}));

app.use(cors({
  origin(origin, callback) {
    // Mobile APK (Capacitor/Cordova) or server-to-server requests
    if (!origin) {
      return callback(null, true);
    }

    if (
      allowedOrigins.includes(origin) ||
      origin.startsWith('capacitor://') ||
      origin.startsWith('http://localhost') ||
      origin.startsWith('https://localhost') ||
      origin.endsWith('.onrender.com') ||
      origin.endsWith('.fly.dev') ||
      origin.includes('navolive.fly.dev') ||
      origin.includes('navoapp.shop')
    ) {
      return callback(null, true);
    }

    return callback(new Error(`Origin ${origin} not allowed by CORS`));
  },
  credentials: true,
}));
app.use(morgan('dev'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(rateLimiter());

// Static uploads directory with CORS, CORP and Range headers support
const staticUploadOptions = {
  setHeaders: (res: express.Response) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Accept-Ranges', 'bytes');
  },
};

app.use('/uploads/apks', express.static(env.apkStorage.uploadDir, {
  ...staticUploadOptions,
  setHeaders: (res: express.Response) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="Navo_Live.apk"');
  },
}));
app.use('/uploads', express.static(path.resolve(__dirname, '../uploads'), staticUploadOptions));
app.use('/uploads', express.static(path.resolve(__dirname, '../../uploads'), staticUploadOptions));
app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads'), staticUploadOptions));
app.use('/uploads', express.static(path.resolve(process.cwd(), 'packages/backend/uploads'), staticUploadOptions));
app.use('/uploads', (_req, res) => {
  res.status(404).json({ success: false, error: 'File not found' });
});

// Root & Health check
app.get('/', (_req, res) => {
  res.json({ name: 'Nevo Live API', status: 'online', health: '/api/health', timestamp: new Date().toISOString() });
});

app.get('/api', (_req, res) => {
  res.json({ name: 'Nevo Live API', status: 'online', health: '/api/health', timestamp: new Date().toISOString() });
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/user', userRoutes);
app.use('/api/streams', streamRoutes);
app.use('/api/gifts', giftRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/moments', momentRoutes);
app.use('/api/agency', agencyRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/agent', agentRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/official-notifications', officialNotificationRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/chats', chatRoutes);
app.use('/api/calls', callRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/teenpatti', teenpattiRoutes);
app.use('/api/roulette', rouletteRoutes);
app.use('/api/aviator', aviatorRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/rewards', rewardRoutes);
app.use('/api/verification', verificationRoutes);
app.use('/api/rankings', rankingRoutes);
app.use('/api/store', storeRoutes);
app.use('/api/security', securityRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/referral', referralRoutes);
app.use('/api/income', incomeRoutes);
app.use('/api/transfer', transferRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/pk', pkRoutes);
app.use('/api/levels', levelRoutes);
app.use('/api/fanclub', fanclubRoutes);
app.use('/api/fangroups', fangroupRoutes);
app.use('/api/streamer', streamerRoutes);
app.use('/api/games', gamesHubRoutes);
app.use('/api/activities', activityRoutes);
app.use('/api/stories', storyRoutes);
app.use('/api/notes', noteRoutes);
app.use('/api/videos', videoRoutes);
app.use('/api/history', historyRoutes);
app.use('/api/achievements', achievementRoutes);
app.use('/api/diamond-seller', diamondSellerRoutes);
app.use('/api/lucky-spin', luckySpinRoutes);
app.use('/api/host-wage', hostWageRoutes);
app.use('/api/room-overlay', roomOverlayRoutes);
app.use('/api/app', appReleaseRoutes);
app.use('/api/guardian', guardianRoutes);
app.use('/api/guardians', guardianRoutes);
app.use('/download', downloadRoutes);




// Error handler (must be last)
app.use(errorHandler);

export default app;
