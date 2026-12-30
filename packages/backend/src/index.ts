import http from 'http';
import app from './app';
import { env } from './config/env';
import { connectDB } from './config/db';
import { verifyCloudinary } from './config/cloudinary';
import { initSocket, getIO } from './socket';
import { teenPattiService } from './services/teenpatti.service';
import { rouletteService } from './services/roulette.service';
import { aviatorService } from './services/aviator.service';
import { lucky99Service } from './services/lucky99.service';
import { startStreamReaper } from './services/stream.service';
import { matchService } from './services/match.service';
import { startRankingEngine } from './services/ranking.service';
import { agencyService } from './services/agency.service';
import { startHostBonusWorker } from './services/hostBonus.service';
import { ensureGiftEconomySeeded } from './services/giftMigration.service';
import { roomFeedService } from './services/roomFeed.service';
import { faceVerificationService } from './services/faceVerification.service';

const start = async (): Promise<void> => {
  await connectDB();
  faceVerificationService.ensureCacheLoaded().catch((e) => console.error('Face cache preload warning:', e));
  ensureGiftEconomySeeded().catch((e) => console.error('Gift economy seed warning:', e));
  await verifyCloudinary();

  const httpServer = http.createServer(app);
  initSocket(httpServer);
  app.set('io', getIO());

  // End stale live sessions even when no feed is being fetched
  startStreamReaper();

  // Random 1:1 match queue — pair users looking for a stranger call
  matchService.start();

  // Precompute the leaderboards (§4.5) and settle finished prize windows
  startRankingEngine();

  // 30-day agency member inactivity auto-leave worker
  agencyService.startAgencyInactivityWorker();

  // Host 7-Day Performance Bonus automated worker (settles cycles & credits bonuses)
  startHostBonusWorker();

  // Start the Teen Patti multiplayer engine
  teenPattiService.start().catch((e) => console.error('Teen Patti engine start failed:', e));

  // Start the Roulette wheel engine
  rouletteService.start().catch((e) => console.error('Roulette engine start failed:', e));

  // Start the Aviator crash-game engine
  aviatorService.start().catch((e) => console.error('Aviator engine start failed:', e));

  // Start the Lucky 99 continuous engine
  lucky99Service.start().catch((e) => console.error('Lucky 99 engine start failed:', e));

  // Periodic check for Host 1H+ "On Fire" live milestones
  setInterval(() => {
    roomFeedService.scanActiveHostsForMilestones().catch(() => {});
  }, 60_000);

  httpServer.listen(env.port, () => {
    console.log(`\n🚀 Bogolive API running on port ${env.port}`);
    console.log(`   Environment: ${env.nodeEnv}`);
    console.log(`   Health: http://localhost:${env.port}/api/health\n`);
  });
};

const shutdown = (signal: string) => {
  console.log(`\n${signal} received — shutting down game engines...`);
  rouletteService.stop();
  aviatorService.stop();
  lucky99Service.stop();
  process.exit(0);
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
