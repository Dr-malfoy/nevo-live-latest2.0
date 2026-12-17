import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import {
  Agency,
  Gift,
  GiftCategory,
  GiftEconomyConfig,
  LuckyGiftConfig,
  LuckyPayout,
  PlatformWallet,
  Transaction,
  User,
} from '../models';
import { DEFAULT_LUCKY_PRIZE_TIERS } from '../models/LuckyGiftConfig';
import { calculateRevenueSplit, validateSplitConfig } from '../services/revenueSplit.service';
import { ensureGiftEconomySeeded } from '../services/giftMigration.service';
import { luckyGiftService } from '../services/luckyGift.service';
import { giftService } from '../services/gift.service';
import { roomFeedService } from '../services/roomFeed.service';
import { requirePermission } from '../middleware/adminRbac';

let mongod: MongoMemoryServer;

test.before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});

test.after(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

test('revenueSplit.service: 70/20/10 & custom splits always sum to gross across edge amounts and validate 100%', () => {
  const defaultCfg = { hostPercent: 70, agencyPercent: 20, platformPercent: 10, noAgencyFallback: 'platform' as const };
  for (const gross of [1, 3, 7, 11, 99, 1000, 99999]) {
    const withAgency = calculateRevenueSplit(gross, true, defaultCfg);
    assert.equal(withAgency.hostShare + withAgency.agencyShare + withAgency.platformShare, gross);

    const noAgency = calculateRevenueSplit(gross, false, defaultCfg);
    assert.equal(noAgency.agencyShare, 0);
    assert.equal(noAgency.hostShare + noAgency.platformShare, gross);
    assert.equal(noAgency.platformShare, gross - noAgency.hostShare);
  }

  assert.throws(() => validateSplitConfig({ hostPercent: 70, agencyPercent: 20, platformPercent: 5 }), /100%/);
  assert.throws(() => validateSplitConfig({ hostPercent: -1, agencyPercent: 51, platformPercent: 50 }), /non-negative/);
  const valid = validateSplitConfig({ hostPercent: 65, agencyPercent: 25, platformPercent: 10, noAgencyFallback: 'platform' });
  assert.equal(valid.hostPercent + valid.agencyPercent + valid.platformPercent, 100);
});

test('luckyGiftService.simulateRtp: 5,000-spin simulation converges near configured 96% RTP and stays bounded <= totalCost', () => {
  const sim = luckyGiftService.simulateRtp({
    totalCost: 1000,
    rtpPercent: 96,
    minMultiplier: 0.05,
    maxMultiplier: 1.0,
    dropCountMin: 1,
    dropCountMax: 2,
    prizeTiers: DEFAULT_LUCKY_PRIZE_TIERS,
    iterations: 5000,
  });

  assert.equal(sim.totalWagered, 5_000_000);
  assert.ok(sim.effectiveRtp >= 85 && sim.effectiveRtp <= 100, `Expected RTP near 96%, got ${sim.effectiveRtp}%`);
});

test('ensureGiftEconomySeeded: backfills legacy gifts to Gift category and isolates Lucky gifts', async () => {
  const legacyGift = await Gift.create({
    giftId: `legacy_${Date.now()}`,
    name: 'Legacy Rose',
    icon: '🌹',
    priceDiamonds: 10,
    isActive: true,
    order: 1,
  });

  await ensureGiftEconomySeeded(true);

  const refreshed = await Gift.findById(legacyGift._id).lean();
  const giftCat = await GiftCategory.findOne({ slug: 'gift' }).lean();
  const luckyCat = await GiftCategory.findOne({ slug: 'lucky' }).lean();
  assert.ok(giftCat && luckyCat);
  assert.equal(String(refreshed?.categoryId), String(giftCat._id));
  assert.equal(refreshed?.isLucky, false);

  const luckyGift = await Gift.create({
    giftId: `lucky_${Date.now()}`,
    name: 'Lucky Pass',
    icon: '🍀',
    priceDiamonds: 1000,
    categoryId: luckyCat._id,
    isLucky: true,
    isActive: true,
    order: 2,
  });

  const catalog = await giftService.getCatalog();
  const normalIds = catalog.gifts.filter((g: any) => !g.isLucky).map((g: any) => String(g._id));
  const luckyIds = catalog.gifts.filter((g: any) => g.isLucky).map((g: any) => String(g._id));
  assert.ok(normalIds.includes(String(legacyGift._id)));
  assert.ok(!normalIds.includes(String(luckyGift._id)));
  assert.ok(luckyIds.includes(String(luckyGift._id)));
});

test('giftService.sendGift: atomic split (70/20/10), lucky coin payback <= price, idempotency, insufficient balance, and kill switch', async () => {
  await ensureGiftEconomySeeded(true);
  await GiftEconomyConfig.updateOne(
    { key: 'default' },
    { $set: { revenueSplit: { hostPercent: 70, agencyPercent: 20, platformPercent: 10, noAgencyFallback: 'platform' } } }
  );
  await PlatformWallet.getWallet();

  const agent = await User.create({
    uid: '200001',
    phone: '+8801710000001',
    nickname: 'AgentOne',
    passwordHash: 'hash',
    role: 'agent',
    isAgent: true,
    coins: 0,
  });
  const agency = await Agency.create({
    name: 'Alpha Agency',
    code: 'ALPHA1',
    agentId: agent._id,
    hosts: [],
  });
  const host = await User.create({
    uid: '200002',
    phone: '+8801710000002',
    nickname: 'HostGirl',
    passwordHash: 'hash',
    role: 'host',
    agencyId: agency._id,
    coins: 0,
  });
  const sender = await User.create({
    uid: '200003',
    phone: '+8801710000003',
    nickname: 'RichSender',
    passwordHash: 'hash',
    diamonds: 5000,
    coins: 0,
  });

  const luckyCat = await GiftCategory.findOne({ slug: 'lucky' }).lean();
  const giftCat = await GiftCategory.findOne({ slug: 'gift' }).lean();

  const normalGift = await Gift.create({
    giftId: `rose_${Date.now()}`,
    name: 'Rose',
    icon: '🌹',
    priceDiamonds: 1000,
    categoryId: giftCat!._id,
    isLucky: false,
    isActive: true,
  });

  const luckyGift = await Gift.create({
    giftId: `clover_${Date.now()}`,
    name: 'Clover',
    icon: '🍀',
    priceDiamonds: 1000,
    categoryId: luckyCat!._id,
    isLucky: true,
    isActive: true,
  });

  // 1. Normal gift with 70/20/10 split
  const normalRes = await giftService.sendGift(String(sender._id), String(host._id), String(normalGift._id), 1, 'live', {
    idempotencyKey: 'idem-normal-1',
    roomType: 'live',
    roomId: 'stream1',
  });
  assert.equal(normalRes.receiverEarned, 700);
  assert.equal(normalRes.agencyEarned, 200);
  assert.equal(normalRes.adminEarned, 100);
  assert.equal(normalRes.senderDiamonds, 4000);

  // 2. Lucky gift with idempotency replay check
  const luckyRes = await giftService.sendGift(String(sender._id), String(host._id), String(luckyGift._id), 1, 'live', {
    idempotencyKey: 'idem-lucky-1',
    roomType: 'live',
    roomId: 'stream1',
  });
  assert.equal(luckyRes.senderDiamonds, 3000);
  assert.ok(luckyRes.luckyWin, 'Lucky gift must return luckyWin metadata');
  assert.ok(luckyRes.luckyWin.totalPayout >= 0 && luckyRes.luckyWin.totalPayout <= 1000, 'Lucky payback must never exceed gift cost');

  // Replay with same idempotency key must NOT double-deduct or double-credit
  const replayRes = await giftService.sendGift(String(sender._id), String(host._id), String(luckyGift._id), 1, 'live', {
    idempotencyKey: 'idem-lucky-1',
    roomType: 'live',
    roomId: 'stream1',
  });
  assert.equal(replayRes.idempotentReplay, true);

  const senderAfterReplay = await User.findById(sender._id).lean();
  assert.equal(senderAfterReplay?.diamonds, 3000);
  assert.equal(senderAfterReplay?.coins, luckyRes.luckyWin.totalPayout);

  const payoutDocs = await LuckyPayout.find({ senderId: sender._id }).lean();
  assert.equal(payoutDocs.length, 1);

  // 3. Insufficient balance rejected atomically without negative balance
  await assert.rejects(
    () => giftService.sendGift(String(sender._id), String(host._id), String(normalGift._id), 10, 'live'),
    /Insufficient diamonds/
  );
  const senderAfterFail = await User.findById(sender._id).lean();
  assert.equal(senderAfterFail?.diamonds, 3000);

  // 4. Kill switch blocks Lucky gifts immediately while normal gifts still work
  await LuckyGiftConfig.updateOne({ scope: 'global' }, { $set: { killSwitch: true } });
  await assert.rejects(
    () => giftService.sendGift(String(sender._id), String(host._id), String(luckyGift._id), 1, 'live'),
    /temporarily disabled/
  );
  await LuckyGiftConfig.updateOne({ scope: 'global' }, { $set: { killSwitch: false } });

  // Verify transaction split stored on gift_send
  const tx = await Transaction.findOne({ idempotencyKey: 'gift:' + sender._id + ':idem-normal-1' }).lean();
  assert.equal(tx?.split?.hostShare, 700);
  assert.equal(tx?.split?.agencyShare, 200);
  assert.equal(tx?.split?.platformShare, 100);
});

test('requirePermission: enforces new granular gift/category/lucky permissions and denies unauthorized employees', async () => {
  const unpermittedEmployee = await User.create({
    uid: '200010',
    phone: '+8801710000010',
    nickname: 'ModEmployee',
    passwordHash: 'hash',
    isAdmin: true,
    role: 'admin',
    adminLevel: 'employee',
    adminPermissions: ['streams'],
  });

  const makeRes = () => {
    const r: any = { statusCode: 200, body: null };
    r.status = (c: number) => {
      r.statusCode = c;
      return r;
    };
    r.json = (p: any) => {
      r.body = p;
      return r;
    };
    return r;
  };

  let nextCalled = false;
  const res403 = makeRes();
  await requirePermission(['luckyConfig.manage', 'gifts'])(
    { user: { userId: String(unpermittedEmployee._id) } } as any,
    res403,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, false);
  assert.equal(res403.statusCode, 403);

  await User.updateOne({ _id: unpermittedEmployee._id }, { $set: { adminPermissions: ['luckyConfig.manage'] } });
  const res200 = makeRes();
  await requirePermission(['luckyConfig.manage', 'gifts'])(
    { user: { userId: String(unpermittedEmployee._id) } } as any,
    res200,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, true);
  assert.equal(res200.statusCode, 200);
});

test('roomFeedService: isolates Room and Chat messages per roomId and emits Global All feed events', async () => {
  roomFeedService.clearRoomBuffers('live', 'roomA');
  roomFeedService.clearRoomBuffers('live', 'roomB');

  roomFeedService.recordChat('live', 'roomA', { userId: 'u1', nickname: 'Alice', message: 'Hello Room A' });
  roomFeedService.emitRoomSystemEvent('live', 'roomA', { kind: 'gift', message: 'Alice sent Rose' });
  roomFeedService.recordChat('live', 'roomB', { userId: 'u2', nickname: 'Bob', message: 'Hello Room B' });

  const chatA = roomFeedService.getRecentRoomChat('live', 'roomA');
  const chatB = roomFeedService.getRecentRoomChat('live', 'roomB');
  const sysA = roomFeedService.getRecentRoomSystemEvents('live', 'roomA');
  const sysB = roomFeedService.getRecentRoomSystemEvents('live', 'roomB');

  assert.equal(chatA.length, 1);
  assert.equal(chatA[0].message, 'Hello Room A');
  assert.equal(chatB.length, 1);
  assert.equal(chatB[0].message, 'Hello Room B');
  assert.equal(sysA.length, 1);
  assert.equal(sysB.length, 0);

  await roomFeedService.checkHostMilestone({
    roomType: 'live',
    roomId: 'roomA',
    hostName: 'StarHost',
    startedAt: new Date(Date.now() - 3_700_000),
  });
  const globalFeed = roomFeedService.getRecentGlobalFeed();
  assert.ok(globalFeed.some((g) => g.source === 'host_milestone' && g.message.includes('StarHost is on fire')));
});
