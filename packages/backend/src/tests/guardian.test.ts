import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Agency, Guardian, PlatformWallet, Transaction, User } from '../models';
import { guardianService } from '../services/guardian.service';
import { calculateGuardianDiamonds } from '../constants/guardianConfig';

let mongod: MongoMemoryServer;

test.before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});

test.after(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

test('guardianService: activates Guardian in Diamonds with 70% host, 20% agency, 10% admin split', async () => {
  const [sender, host, agent] = await User.create([
    {
      uid: '900001',
      phone: '+8801700000001',
      nickname: 'Supporter',
      diamonds: 2_500_000,
      coins: 0,
      role: 'user',
    },
    {
      uid: '900002',
      phone: '+8801700000002',
      nickname: 'StarHost',
      diamonds: 0,
      coins: 0,
      role: 'host',
    },
    {
      uid: '900003',
      phone: '+8801700000003',
      nickname: 'TopAgent',
      diamonds: 0,
      coins: 0,
      role: 'agent',
      isAgent: true,
    },
  ]);

  const agency = await Agency.create({
    name: 'Royal Agency',
    code: 'AG9001',
    agentId: agent._id,
    hosts: [host._id],
  });
  await User.updateOne({ _id: host._id }, { $set: { agencyId: agency._id } });

  // Prevent self-guarding
  await assert.rejects(
    () =>
      guardianService.activateGuardian({
        guardianUserId: String(sender._id),
        targetUserId: String(sender._id),
        tier: 'silver',
        durationMonths: 1,
      }),
    /cannot guard yourself/i
  );

  // Insufficient diamonds check (Diamond 3M = 3,000,000 > 2,500,000)
  await assert.rejects(
    () =>
      guardianService.activateGuardian({
        guardianUserId: String(sender._id),
        targetUserId: String(host._id),
        tier: 'diamond',
        durationMonths: 3,
      }),
    /Insufficient Diamonds/i
  );

  // Activate Gold Guardian for 3 months (400,000 * 3 = 1,200,000 Diamonds)
  const expectedDiamonds = calculateGuardianDiamonds('gold', 3);
  assert.equal(expectedDiamonds, 1_200_000);

  const res = await guardianService.activateGuardian({
    guardianUserId: String(sender._id),
    targetUserId: String(host._id),
    tier: 'gold',
    durationMonths: 3,
    idempotencyKey: 'test-gold-3m',
  });

  assert.equal(res.totalDiamonds, 1_200_000);
  assert.equal(res.senderDiamonds, 1_300_000);
  assert.equal(res.receiverEarnedCoins, 840_000); // 70%
  assert.equal(res.agencyEarnedCoins, 240_000);   // 20%
  assert.equal(res.adminEarnedCoins, 120_000);    // 10%

  const [freshSender, freshHost, freshAgent, platform] = await Promise.all([
    User.findById(sender._id).lean(),
    User.findById(host._id).lean(),
    User.findById(agent._id).lean(),
    PlatformWallet.getWallet(),
  ]);

  assert.equal(freshSender?.diamonds, 1_300_000);
  assert.equal(freshHost?.coins, 840_000);
  assert.equal(freshAgent?.coins, 240_000);
  assert.equal(platform.coins, 120_000);

  // Verify My Guardian, Guard Me, and User Guardians views
  const [myList, guardMeList, userGuardians] = await Promise.all([
    guardianService.getMyGuarding(String(sender._id)),
    guardianService.getGuardMe(String(host._id)),
    guardianService.getUserGuardians(String(host._id)),
  ]);

  assert.equal(myList.length, 1);
  assert.equal(myList[0].tier, 'gold');
  assert.equal(guardMeList.length, 1);
  assert.equal(userGuardians.highestTier, 'gold');
  assert.equal(userGuardians.primaryGuardian?.guardianUser?.nickname, 'Supporter');

  // Verify transactions recorded
  const txCount = await Transaction.countDocuments({
    type: { $in: ['guardian_activate', 'guardian_receive'] },
  });
  assert.equal(txCount, 2);

  // Verify second higher-tier guardian becomes primaryGuardian and gold becomes alternate
  const sender2 = await User.create({
    uid: '900004',
    phone: '+8801700000004',
    nickname: 'DiamondSupporter',
    diamonds: 2_000_000,
    coins: 0,
    role: 'user',
  });

  await guardianService.activateGuardian({
    guardianUserId: String(sender2._id),
    targetUserId: String(host._id),
    tier: 'diamond',
    durationMonths: 1,
    idempotencyKey: 'test-diamond-1m',
  });

  const updatedHostGuardians = await guardianService.getUserGuardians(String(host._id));
  assert.equal(updatedHostGuardians.highestTier, 'diamond');
  assert.equal(updatedHostGuardians.primaryGuardian?.guardianUser?.nickname, 'DiamondSupporter');
  assert.equal(updatedHostGuardians.alternateMembers.length, 1);
  assert.equal(updatedHostGuardians.alternateMembers[0].tier, 'gold');

  const activeCount = await Guardian.countDocuments({ targetUserId: host._id, status: 'active' });
  assert.equal(activeCount, 2);
});
