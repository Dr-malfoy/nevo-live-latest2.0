import mongoose from 'mongoose';
import { env } from '../config/env';
import { ensureGiftEconomySeeded } from '../services/giftMigration.service';

async function run() {
  await mongoose.connect(env.mongoUri);
  console.log('[migrateGiftEconomy] Connected to MongoDB');
  const result = await ensureGiftEconomySeeded(true);
  console.log('[migrateGiftEconomy] Done:', result);
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('[migrateGiftEconomy] Failed:', err);
  process.exit(1);
});
