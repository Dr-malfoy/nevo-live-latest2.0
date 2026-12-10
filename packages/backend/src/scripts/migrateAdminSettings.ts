import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

import { User, AdminRole, CoinDiamondGrantLog, AuditLog } from '../models';

const DEFAULT_ROLES = [
  {
    name: 'Support',
    description: 'Handle support tickets, user verification, complaints, and asset passwords.',
    permissions: ['dashboard', 'users', 'verification', 'support_tickets', 'complaints', 'asset_passwords'],
  },
  {
    name: 'Finance',
    description: 'Manage orders, withdrawals, wallet transfers, agents, and grant monitor.',
    permissions: ['dashboard', 'wallet', 'orders', 'transactions', 'withdrawals', 'agents', 'agent_orders', 'monitor'],
  },
  {
    name: 'Moderator',
    description: 'Monitor live streams, review complaints, and manage hosts & gifts.',
    permissions: ['dashboard', 'streams', 'hosts', 'host_applications', 'complaints', 'gifts', 'badges'],
  },
];

async function migrateAdminSettings() {
  const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/bogolive';
  await mongoose.connect(mongoUri);
  console.log('[MigrateAdminSettings] Connected to MongoDB.');

  // 1. Promote all existing admin accounts (where adminLevel is unset) to super_admin
  const result = await User.updateMany(
    {
      $or: [{ isAdmin: true }, { role: 'admin' }],
      adminLevel: { $exists: false },
    },
    {
      $set: {
        role: 'admin',
        isAdmin: true,
        adminLevel: 'super_admin',
        adminDisabled: false,
      },
    }
  );
  console.log(`[MigrateAdminSettings] Promoted ${result.modifiedCount} existing admin account(s) to super_admin.`);

  // 2. Seed starter reusable role templates only if none exist yet
  const existingRoleCount = await AdminRole.countDocuments();
  if (existingRoleCount === 0) {
    await AdminRole.insertMany(DEFAULT_ROLES);
    console.log(`[MigrateAdminSettings] Seeded ${DEFAULT_ROLES.length} starter role templates (Support, Finance, Moderator).`);
  } else {
    console.log(`[MigrateAdminSettings] Skipped role seeding (${existingRoleCount} role template(s) already exist).`);
  }

  // 3. Ensure MongoDB indexes are synced
  await Promise.all([
    AdminRole.createIndexes(),
    CoinDiamondGrantLog.createIndexes(),
    AuditLog.createIndexes(),
    User.createIndexes(),
  ]);
  console.log('[MigrateAdminSettings] Indexes ensured for AdminRole, CoinDiamondGrantLog, AuditLog, and User.');

  await mongoose.disconnect();
  console.log('[MigrateAdminSettings] Migration complete.');
}

migrateAdminSettings().catch((err) => {
  console.error('[MigrateAdminSettings] Migration failed:', err);
  process.exit(1);
});
