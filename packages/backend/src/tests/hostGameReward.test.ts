import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { LiveStream, Room, Transaction, User } from '../models';
import {
  HOST_GAME_REWARD_TIERS,
  hostGameRewardService,
} from '../services/hostGameReward.service';
import { gameWalletService } from '../services/gameWallet.service';

let mongod: MongoMemoryServer;

test.before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});

test.after(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

test.beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Room.deleteMany({}),
    LiveStream.deleteMany({}),
    Transaction.deleteMany({}),
  ]);
});

test('does not reward when player is outside any active Live/Party room', async () => {
  const player = await User.create({
    uid: '200001',
    phone: '+8801711110001',
    nickname: 'SoloPlayer',
    passwordHash: 'hash',
    diamonds: 1000,
  });

  const res = await hostGameRewardService.rewardHostForCompletedRound({
    playerId: String(player._id),
    gameKey: 'plinko',
    roundId: 'round_outside_1',
  });

  assert.equal(res, null);
  const txs = await Transaction.find({ type: 'host_game_reward' }).lean();
  assert.equal(txs.length, 0);
});

test('does not reward when the host plays in their own Party room or Live stream', async () => {
  const host = await User.create({
    uid: '200002',
    phone: '+8801711110002',
    nickname: 'SelfHost',
    passwordHash: 'hash',
    diamonds: 500,
  });

  await Room.create({
    ownerId: host._id,
    name: 'Host Party',
    status: 'active',
    seats: [{ index: 0, userId: host._id, isLocked: false, isMuted: false, giftValue: 0, crown: false }],
  });

  const res = await hostGameRewardService.rewardHostForCompletedRound({
    playerId: String(host._id),
    gameKey: 'roulette',
    roundId: 'round_self_1',
  });

  assert.equal(res, null);
  const refreshed = await User.findById(host._id).lean();
  assert.equal(refreshed?.diamonds, 500);
});

test('credits host [50, 100, 200] diamonds once per round (win or loss) when seated on a Party board', async () => {
  const host = await User.create({
    uid: '200003',
    phone: '+8801711110003',
    nickname: 'PartyHost',
    passwordHash: 'hash',
    diamonds: 100,
  });
  const player = await User.create({
    uid: '200004',
    phone: '+8801711110004',
    nickname: 'SeatedPlayer',
    passwordHash: 'hash',
    diamonds: 500,
  });

  const room = await Room.create({
    ownerId: host._id,
    name: 'Fun Party Board',
    status: 'active',
    seats: [
      { index: 0, userId: player._id, isLocked: false, isMuted: false, giftValue: 0, crown: false },
    ],
  });

  // Round 1: Player loses via gameWalletService.settleRound(winAmount = 0)
  await gameWalletService.placeBet(String(player._id), 'plinko', 50, 'party_round_loss');
  await gameWalletService.settleRound(String(player._id), 'plinko', 0, 'party_round_loss');

  const hostAfterLoss = await User.findById(host._id).lean();
  const lossReward = (hostAfterLoss?.diamonds ?? 0) - 100;
  assert.ok(HOST_GAME_REWARD_TIERS.includes(lossReward as any), `Unexpected reward: ${lossReward}`);

  // Duplicate settle on reconnect must NOT grant a second reward
  await gameWalletService.settleRound(String(player._id), 'plinko', 0, 'party_round_loss');
  const hostAfterDup = await User.findById(host._id).lean();
  assert.equal(hostAfterDup?.diamonds, 100 + lossReward);

  // Round 2: Player wins via gameWalletService.settleRound(winAmount = 120)
  await gameWalletService.placeBet(String(player._id), 'plinko', 50, 'party_round_win');
  await gameWalletService.settleRound(String(player._id), 'plinko', 120, 'party_round_win');

  const hostAfterWin = await User.findById(host._id).lean();
  const winReward = (hostAfterWin?.diamonds ?? 0) - (100 + lossReward);
  assert.ok(HOST_GAME_REWARD_TIERS.includes(winReward as any), `Unexpected reward: ${winReward}`);

  const txs = await Transaction.find({ userId: host._id, type: 'host_game_reward' }).lean();
  assert.equal(txs.length, 2);
  assert.equal(txs[0].roomType, 'party');
  assert.equal(txs[0].roomId, String(room._id));
});

test('credits host when player is active inside a Live stream and prevents duplicate payouts', async () => {
  const host = await User.create({
    uid: '200005',
    phone: '+8801711110005',
    nickname: 'LiveHost',
    passwordHash: 'hash',
    diamonds: 0,
  });
  const viewer = await User.create({
    uid: '200006',
    phone: '+8801711110006',
    nickname: 'LiveViewer',
    passwordHash: 'hash',
    diamonds: 500,
  });

  const stream = await LiveStream.create({
    hostId: host._id,
    title: 'Live Board',
    type: 'video',
    status: 'live',
    sessionId: 'sess_live_reward_1',
    agoraChannel: 'chan_live_reward_1',
    viewerCount: 1,
    viewers: [viewer._id],
  });

  const first = await hostGameRewardService.rewardHostForCompletedRound({
    playerId: String(viewer._id),
    gameKey: 'aviator',
    roundId: 'aviator_round_1',
  });
  assert.ok(first);
  assert.equal(first.roomType, 'live');
  assert.equal(first.roomId, String(stream._id));
  assert.ok(HOST_GAME_REWARD_TIERS.includes(first.amount));

  // Duplicate call for same roundId must return null
  const dup = await hostGameRewardService.rewardHostForCompletedRound({
    playerId: String(viewer._id),
    gameKey: 'aviator',
    roundId: 'aviator_round_1',
  });
  assert.equal(dup, null);

  const hostDoc = await User.findById(host._id).lean();
  assert.equal(hostDoc?.diamonds, first.amount);
});
