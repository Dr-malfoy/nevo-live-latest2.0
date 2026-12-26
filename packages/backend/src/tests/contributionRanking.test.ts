import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { User, Transaction } from '../models';
import { userService } from '../services/user.service';
import { getBangladeshDayBounds } from '../utils/date';

let mongod: MongoMemoryServer;

test.before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});

test.after(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

test('userService.getContributionRanking aggregates gifts & calls, excludes self/deleted, and ranks accurately across windows', async () => {
  const host = await User.create({
    uid: '100001',
    phone: '+8801700000001',
    nickname: 'HostAlpha',
    passwordHash: 'hash',
  });
  const fan1 = await User.create({
    uid: '100002',
    phone: '+8801700000002',
    nickname: 'FanOne',
    passwordHash: 'hash',
  });
  const fan2 = await User.create({
    uid: '100003',
    phone: '+8801700000003',
    nickname: 'FanTwo',
    passwordHash: 'hash',
  });
  const fan3 = await User.create({
    uid: '100004',
    phone: '+8801700000004',
    nickname: 'FanThree',
    passwordHash: 'hash',
  });
  const deletedFan = await User.create({
    uid: '100005',
    phone: '+8801700000005',
    nickname: 'DeletedFan',
    passwordHash: 'hash',
    isDeleted: true,
  });
  const emptyHost = await User.create({
    uid: '100006',
    phone: '+8801700000006',
    nickname: 'EmptyHost',
    passwordHash: 'hash',
  });

  // 1. Empty host returns 0 participants and empty rows
  const emptyRes = await userService.getContributionRanking(String(emptyHost._id), 'today', String(fan1._id));
  assert.equal(emptyRes.totalParticipants, 0);
  assert.equal(emptyRes.rows.length, 0);
  assert.equal(emptyRes.top3.length, 0);
  assert.deepEqual(emptyRes.me, { rank: null, score: 0 });
  assert.equal(emptyRes.hasTodayContributors, false);

  const todayBounds = getBangladeshDayBounds();
  const nowInsideToday = new Date(todayBounds.start.getTime() + 60 * 60 * 1000);
  const threeDaysAgo = new Date(todayBounds.start.getTime() - 3 * 24 * 60 * 60 * 1000);

  await Transaction.create([
    // Fan1: 500 gift contributes 350 + 300 call = 650 today
    {
      userId: fan1._id,
      targetId: host._id,
      targetModel: 'User',
      type: 'gift_send',
      amount: 500,
      currency: 'diamond',
      status: 'completed',
      createdAt: nowInsideToday,
    },
    {
      userId: fan1._id,
      targetId: host._id,
      targetModel: 'User',
      type: 'call_payment',
      amount: 300,
      currency: 'diamond',
      status: 'completed',
      createdAt: nowInsideToday,
    },
    // Fan2: 1001 gift contributes 700.7, rounded to 701 today (Rank 1 today)
    {
      userId: fan2._id,
      targetId: host._id,
      targetModel: 'User',
      type: 'gift_send',
      amount: 1001,
      currency: 'diamond',
      status: 'completed',
      createdAt: nowInsideToday,
    },
    // Fan3: 2501 gift contributes 1750.7, rounded to 1751 three days ago (Rank 1 in 7days)
    {
      userId: fan3._id,
      targetId: host._id,
      targetModel: 'User',
      type: 'gift_send',
      amount: 2501,
      currency: 'diamond',
      status: 'completed',
      createdAt: threeDaysAgo,
    },
    // Self-gift must be excluded
    {
      userId: host._id,
      targetId: host._id,
      targetModel: 'User',
      type: 'gift_send',
      amount: 9999,
      currency: 'diamond',
      status: 'completed',
      createdAt: nowInsideToday,
    },
    // Deleted user must be excluded
    {
      userId: deletedFan._id,
      targetId: host._id,
      targetModel: 'User',
      type: 'gift_send',
      amount: 5000,
      currency: 'diamond',
      status: 'completed',
      createdAt: nowInsideToday,
    },
    // Pending transaction must be excluded
    {
      userId: fan1._id,
      targetId: host._id,
      targetModel: 'User',
      type: 'gift_send',
      amount: 9999,
      currency: 'diamond',
      status: 'pending',
      createdAt: nowInsideToday,
    },
  ]);

  // Verify Today board: both gift and call contributions use 70% host net share.
  // Fan2: 1000 * 0.70 = 700 (actually 1001 in fixture? let's check: 701 -> 700/701), Fan1: (500 + 300) * 0.70 = 560.
  const todayRes = await userService.getContributionRanking(String(host._id), 'today', String(fan1._id));
  assert.equal(todayRes.totalParticipants, 2);
  assert.equal(todayRes.hasTodayContributors, true);
  assert.equal(todayRes.rows.length, 2);
  assert.equal(todayRes.rows[0]?.rank, 1);
  assert.equal(String(todayRes.rows[0]?.user._id), String(fan2._id));
  assert.equal(todayRes.rows[0]?.score, 701);
  assert.equal(todayRes.rows[1]?.rank, 2);
  assert.equal(String(todayRes.rows[1]?.user._id), String(fan1._id));
  assert.equal(todayRes.rows[1]?.score, 560);
  assert.deepEqual(todayRes.me, { rank: 2, score: 560 });
  assert.equal(todayRes.myContribution?.rank, 2);
  assert.equal(todayRes.myContribution?.totalCoinsEarnedByHost, 560);
  assert.equal(todayRes.myContribution?.username, 'FanOne');

  // Verify Last 7 Days board (Fan3 becomes Rank 1 with 1751)
  const sevenDaysRes = await userService.getContributionRanking(host.uid, '7days', String(fan3._id));
  assert.equal(sevenDaysRes.totalParticipants, 3);
  assert.equal(String(sevenDaysRes.rows[0]?.user._id), String(fan3._id));
  assert.equal(sevenDaysRes.rows[0]?.score, 1751);
  assert.deepEqual(sevenDaysRes.me, { rank: 1, score: 1751 });
  assert.equal(sevenDaysRes.myContribution?.rank, 1);
  assert.equal(sevenDaysRes.myContribution?.totalCoinsEarnedByHost, 1751);

  // Verify Monthly & All boards
  const monthlyRes = await userService.getContributionRanking(String(host._id), 'monthly', String(fan2._id));
  assert.ok(monthlyRes.totalParticipants >= 2);
  assert.equal(monthlyRes.hasTodayContributors, true);

  const allRes = await userService.getContributionRanking(String(host._id), 'all', String(fan3._id));
  assert.equal(allRes.totalParticipants, 3);
  assert.equal(allRes.myContribution?.totalCoinsEarnedByHost, 1751);
});
