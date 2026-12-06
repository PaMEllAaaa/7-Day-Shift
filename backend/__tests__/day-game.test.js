const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createDayGame } = require("../models/day-game");
const { createJoystick, rtcTopic } = require("../models/joystick");
const config = { ...require("../config/day-config"), ...require("../config/night-config") };

function setup(random = () => 0.5, overrides = {}, readRtc = () => null) {
  let time = 100000;
  const sounds = [];
  const game = createDayGame({ ...config, ...overrides }, () => time, random, command => sounds.push(command), readRtc);
  return { game, sounds, advance(ms) { time += ms; } };
}

test("bombs deduct Prime Time points once without changing shop gold or playing a sound", () => {
  let roll = 0.5;
  const { game, sounds, advance } = setup(() => roll, { normalCustomerMs: [80000, 80000] });
  game.manualCustomer();
  game.start();
  for (let collected = 0; collected < 3; collected++) {
    const coin = game.state().item;
    assert.equal(coin.kind, "coin");
    assert.equal(game.collect(coin.id), true);
    if (collected < 2) advance(config.spawnIntervalMs);
  }
  const before = game.state();
  assert.equal(before.itemGoldCollected, 3 * config.itemPoints);
  roll = 0;
  advance(config.spawnIntervalMs);
  const bomb = game.state().item;
  assert.equal(bomb.kind, "bomb");
  assert.equal(game.collect(bomb.id), true);
  assert.equal(game.collect(bomb.id), false);
  const state = game.state();
  assert.equal(state.itemGoldCollected, before.itemGoldCollected - config.bombPenalty);
  assert.equal(state.gold, config.customerGold);
  assert.equal(state.summary.revenue, config.customerGold);
  assert.equal(state.summary.itemsCollected, 3);
  assert.equal(state.summary.bombsHit, 1);
  assert.equal(state.phase, "day");
  assert.deepEqual(sounds, []);
});

test("a bomb floors Prime Time points at zero and leaves a zero-gold shop open", () => {
  let roll = 0.5;
  const { game, advance } = setup(() => roll);
  assert.equal(game.collect(game.start().item.id), true);
  assert.equal(game.state().itemGoldCollected, config.itemPoints);
  roll = 0;
  advance(config.spawnIntervalMs);
  assert.equal(game.collect(game.state().item.id), true);
  const state = game.state();
  assert.equal(state.itemGoldCollected, 0);
  assert.equal(state.gold, 0);
  assert.equal(state.phase, "day");
});

test("only live, server-issued items award Prime Time points, once each", () => {
  const { game, sounds, advance } = setup();
  assert.equal(game.state().phase, "idle");
  const first = game.start().item;
  assert.equal(game.start().item.id, first.id);
  assert.equal(game.collect("made-up"), false);
  assert.equal(game.collect(first.id), true);
  assert.equal(game.collect(first.id), false);
  assert.equal(game.state().itemGoldCollected, config.itemPoints);
  assert.equal(game.state().gold, 0);
  advance(config.spawnIntervalMs);
  const second = game.state().item;
  advance(config.itemLifetimeMs);
  assert.equal(game.collect(second.id), false);
  assert.deepEqual(sounds, []);
});

test("item points unlock repeatable Prime Time boosts with faster customers", () => {
  const { game, sounds, advance } = setup();
  game.manualCustomer();
  const dayEndsAt = game.start().endsAt;
  const count = Math.ceil(config.primeThreshold / config.itemPoints);
  for (let i = 0; i < count; i++) {
    if (i) advance(config.spawnIntervalMs);
    assert.equal(game.state().primeActive, false);
    assert.equal(game.collect(game.state().item.id), true);
  }
  const prime = game.state();
  assert.equal(prime.primeActive, true);
  assert.equal(prime.item, null);
  assert.ok(prime.nextCustomerAt - prime.now <= config.primeCustomerMs[1]);
  const before = prime.gold;
  const soundsBefore = sounds.length;
  advance(prime.nextCustomerAt - prime.now);
  assert.equal(game.state().gold, before + config.customerGold);
  assert.deepEqual(sounds.slice(soundsBefore), ["P"]);
  advance(prime.primeEndsAt - game.state().now);
  const afterPrime = game.state();
  assert.equal(afterPrime.primeActive, false);
  assert.equal(afterPrime.itemGoldCollected, 0);
  for (let i = 0; i < count; i++) {
    if (i) advance(config.spawnIntervalMs);
    assert.equal(game.state().primeActive, false);
    assert.equal(game.collect(game.state().item.id), true);
  }
  const secondPrime = game.state();
  assert.equal(secondPrime.day, prime.day);
  assert.equal(secondPrime.primeActive, true);
  assert.equal(secondPrime.primeEndsAt, Math.min(secondPrime.now + config.primeDurationMs, dayEndsAt));
  advance(secondPrime.primeEndsAt - secondPrime.now);
  const afterSecondPrime = game.state();
  assert.equal(afterSecondPrime.primeActive, false);
  assert.equal(afterSecondPrime.phase, secondPrime.primeEndsAt === dayEndsAt ? "night" : "day");
});

test("the day deadline opens night and rejects an old daytime item", () => {
  const { game, advance } = setup();
  const item = game.start().item;
  advance(config.dayDurationMs);
  assert.equal(game.collect(item.id), false);
  const state = game.state();
  assert.equal(state.phase, "night");
  assert.equal(state.item, null);
  assert.equal(state.nextCustomerAt, null);
  assert.equal(game.start().phase, "night");
});

test("a final daytime slot is skipped when the item would reach the floor after nightfall", () => {
  const { game, advance } = setup(undefined, {
    dayDurationMs: config.spawnIntervalMs + config.itemLifetimeMs - 1,
  });
  const first = game.start().item;
  advance(config.spawnIntervalMs);
  let state = game.state();
  assert.equal(state.phase, "day");
  assert.deepEqual(state.items.map(item => item.id), [first.id]);
  advance(state.endsAt - state.now - 1);
  state = game.state();
  assert.equal(state.phase, "day");
  assert.deepEqual(state.items, []);
  advance(1);
  assert.equal(game.state().phase, "night");
});

test("a final daytime slot still spawns a bomb when the full fall fits exactly", () => {
  const { game, advance } = setup(() => 0, {
    dayDurationMs: config.spawnIntervalMs + config.itemLifetimeMs,
  });
  const first = game.start().item;
  advance(config.spawnIntervalMs);
  const state = game.state();
  const [stillFalling, finalBomb] = state.items;
  assert.equal(stillFalling.id, first.id);
  assert.equal(finalBomb.kind, "bomb");
  assert.equal(finalBomb.spawnedAt - first.spawnedAt, config.spawnIntervalMs);
  assert.equal(finalBomb.expiresAt - finalBomb.spawnedAt, config.itemLifetimeMs);
  assert.equal(finalBomb.expiresAt, state.endsAt);
  assert.equal(game.collect(finalBomb.id), true);
  assert.deepEqual(game.state().items.map(item => item.id), [first.id]);
});

test("Night 7 stars extend Security Mode one second at a time to the thirty-second cap", () => {
  const { game, advance } = setup(undefined, { thiefIntervalMs: [100000, 100000] });
  game.start();
  for (let day = 1; day < 7; day++) {
    advance(config.dayDurationMs);
    assert.equal(game.state().phase, "night");
    advance(config.nightDurationMs);
    assert.equal(game.state().phase, "day");
  }
  advance(config.dayDurationMs);
  assert.equal(game.state().day, 7);
  assert.equal(game.state().item, null);
  assert.equal(game.activateSecurity(), true);
  const start = game.state().now;
  assert.equal(game.state().security.endsAt - start, 15000);
  for (let i = 0; i < config.securityMaxStars; i++) {
    const { item } = game.state();
    assert.equal(item.kind, "star");
    assert.equal(game.collect(item.id), true);
    assert.equal(game.collect(item.id), false);
    assert.equal(game.state().security.endsAt - start, 16000 + i * 1000);
    if (i < config.securityMaxStars - 1) advance(2000);
  }
  assert.equal(game.state().item, null);
  assert.equal(game.activateSecurity(), false);
  advance(start + config.securityMaxMs - game.state().now - 1);
  assert.equal(game.state().security.active, true);
  advance(1);
  assert.equal(game.state().security.active, false);
  assert.equal(game.activateSecurity(), false);
});

test("Prime Time VIPs have their own schedule, use all RTC digits, and credit thirty gold", () => {
  const { game, sounds, advance } = setup(undefined, {
    primeThreshold: config.itemPoints, primeCustomerMs: [80000, 80000],
  },
    () => ({ timestamp: Date.UTC(2026, 11, 2, 0, 1, 5), receivedAt: 100000 }));
  game.collect(game.start().item.id);
  const state = game.state();
  assert.ok(state.nextVipAt - state.now >= config.primeVipMs[0]);
  advance(state.nextVipAt - state.now);
  assert.equal(game.state().gold, 30);
  assert.equal(game.state().lastVisitor.vip, 1);
  assert.deepEqual(sounds, ["P"]);
});

test("VIP selection uses the RTC example and falls back to random without a reading", () => {
  const overrides = { primeThreshold: config.itemPoints, primeCustomerMs: [80000, 80000] };
  const reading = { timestamp: Date.UTC(2026, 11, 2, 23, 43, 9), receivedAt: 100000 };
  for (const [readRtc, expected] of [[() => reading, 1], [() => null, 2]]) {
    const { game, advance } = setup(undefined, overrides, readRtc);
    game.collect(game.start().item.id);
    const state = game.state();
    advance(state.nextVipAt - state.now);
    assert.equal(game.state().lastVisitor.vip, expected);
  }
});

test("the first VIP arrives during Prime Time even when its longest interval exceeds the boost", () => {
  const { game, advance } = setup(() => 0.99999, {
    primeThreshold: config.itemPoints,
    primeVipMs: [25000, 25000],
  });
  assert.equal(game.collect(game.start().item.id), true);
  const prime = game.state();
  assert.ok(prime.nextVipAt < prime.primeEndsAt);
  advance(prime.nextVipAt - prime.now);
  const arrival = game.state();
  assert.equal(arrival.primeActive, true);
  assert.equal(arrival.summary.vipTotal, 1);
  assert.equal(arrival.lastVip.gold, config.vipGold);
  assert.equal(game.state().summary.vipTotal, 1);
});

test("a day without Prime Time has no VIPs, including at nightfall", () => {
  const { game, advance } = setup(() => 0.99999);
  assert.equal(game.start().nextVipAt, null);
  advance(config.dayDurationMs - 1);
  assert.equal(game.state().summary.vipTotal, 0);
  advance(1);
  assert.equal(game.state().phase, "night");
  assert.equal(game.state().summary.vipTotal, 0);
});

test("VIP scheduling stops after Prime Time and starts again the next day only if unlocked", () => {
  const { game, advance } = setup(() => 0.99999, {
    thiefIntervalMs: [100000, 100000],
    primeThreshold: config.itemPoints,
  });
  assert.equal(game.collect(game.start().item.id), true);
  const prime = game.state();
  advance(prime.primeEndsAt - prime.now);
  const afterPrime = game.state();
  assert.equal(afterPrime.primeActive, false);
  assert.equal(afterPrime.nextVipAt, null);
  assert.equal(afterPrime.summary.vipTotal, 1);
  advance(config.dayDurationMs - config.primeDurationMs);
  assert.equal(game.state().phase, "night");
  advance(config.nightDurationMs);
  const secondDay = game.state();
  assert.equal(secondDay.day, 2);
  assert.equal(secondDay.nextVipAt, null);
  assert.equal(game.collect(secondDay.item.id), true);
  const secondPrime = game.state();
  advance(secondPrime.nextVipAt - secondPrime.now);
  assert.equal(game.state().summary.vipTotal, 2);
});

test("security blocks a thief, then an unprotected theft can bankrupt the shop", () => {
  const { game, advance, sounds } = setup(undefined, { thiefIntervalMs: [10000, 10000] });
  game.start();
  advance(config.dayDurationMs);
  assert.equal(game.activateSecurity(), true);
  assert.equal(game.state().security.endsAt - game.state().now, 15000);
  advance(10000);
  assert.equal(game.state().lastTheft.blocked, true);
  const blockedAt = game.state().now;
  assert.equal(game.state().lastTheft.at, blockedAt);
  assert.equal(game.state().gold, 0);
  advance(10000);
  assert.equal(game.state().endReason, "bankrupt");
  assert.equal(game.state().lastTheft.at, blockedAt + 10000);
  assert.equal(game.state().gold, -config.thiefPenalty);
  assert.equal(game.state().summary.revenue, 0);
  assert.deepEqual(sounds, ["F"]);
});

test("simultaneous customer and VIP arrivals are both available to the scene", () => {
  const { game, advance } = setup(() => 0.5, {
    primeThreshold: config.itemPoints,
    primeCustomerMs: [1000, 1000],
    primeVipMs: [1000, 1000],
  });
  game.collect(game.start().item.id);
  advance(1000);
  const state = game.state();
  assert.equal(state.lastCustomer.at, state.now);
  assert.equal(state.lastVip.at, state.now);
  assert.equal(state.lastVisitor.kind, "vip");
});

test("the summary counts every visitor type and both theft outcomes across shifts", () => {
  let roll = 0.5;
  const { game, advance } = setup(() => roll, {
    dayDurationMs: 5000,
    nightDurationMs: 15000,
    primeThreshold: config.itemPoints,
    primeCustomerMs: [1000, 1000],
    primeVipMs: [1000, 1000],
    thiefIntervalMs: [7000, 7000],
    securityBaseMs: 10000,
  });
  game.collect(game.start().item.id);
  game.manualCustomer();
  for (const vipRoll of [0.1, 0.5, 0.9]) {
    roll = vipRoll;
    advance(1000);
    game.state();
  }
  advance(2000);
  assert.equal(game.activateSecurity(), true);
  advance(7000);
  assert.equal(game.state().lastTheft.blocked, true);
  advance(7000);
  assert.equal(game.state().lastTheft.blocked, false);
  advance(1000);
  assert.equal(game.state().day, 2);
  assert.equal(game.collect(game.state().item.id), true);
  game.quit();
  const finalState = game.state();
  assert.equal(finalState.endReason, "quit");
  assert.equal(finalState.gold, 4 * config.customerGold + 3 * config.vipGold - config.thiefPenalty);
  assert.deepEqual(finalState.summary, {
    revenue: 4 * config.customerGold + 3 * config.vipGold,
    itemsCollected: 2,
    bombsHit: 0,
    customers: 4,
    vipTotal: 3,
    vipByType: [1, 1, 1],
    thefts: { total: 2, successful: 1, blocked: 1 },
  });
  advance(10000);
  assert.deepEqual(game.state().summary, finalState.summary);
  assert.deepEqual(setup().game.start().summary, {
    revenue: 0,
    itemsCollected: 0,
    bombsHit: 0,
    customers: 0,
    vipTotal: 0,
    vipByType: [0, 0, 0],
    thefts: { total: 0, successful: 0, blocked: 0 },
  });
});

test("gold carries into the next day and surviving the final night ends the game", () => {
  const { game, advance } = setup(undefined, { totalDays: 2, thiefIntervalMs: [89000, 89000] });
  game.manualCustomer();
  game.start();
  advance(config.dayDurationMs);
  assert.equal(game.state().summary.vipTotal, 0);
  assert.equal(game.activateSecurity(), true);
  game.collect(game.state().item.id);
  advance(config.nightDurationMs);
  assert.equal(game.state().phase, "day");
  assert.equal(game.state().day, 2);
  assert.equal(game.state().gold, config.customerGold);
  advance(config.dayDurationMs);
  assert.equal(game.state().security.stars, 0);
  assert.equal(game.state().security.used, false);
  advance(config.nightDurationMs);
  assert.equal(game.state().endReason, "completed");
  assert.equal(game.state().day, 2);
});

test("shift timing follows the RTC across midnight, falls back on disconnect, and leaves security on backend time", () => {
  let now = 100000;
  const board = createJoystick(() => now);
  const game = createDayGame({ ...config, thiefIntervalMs: [100000, 100000] }, () => now,
    () => 0.5, () => {}, board.readRtcTime);
  const rtcStart = Date.UTC(2026, 11, 2, 23, 59, 30);
  const daySeconds = config.dayDurationMs / 1000;
  const receiveRtc = seconds => board.receive(rtcTopic,
    new Date(rtcStart + seconds * 1000).toISOString().slice(0, 19).replace("T", " "));

  receiveRtc(0);
  game.start();
  for (let second = 1; second < daySeconds - 1; second++) {
    now += 1000;
    receiveRtc(second);
    assert.equal(game.state().phase, "day");
  }
  now += 1000;
  receiveRtc(daySeconds);
  const night = game.state();
  assert.equal(night.phase, "night");
  assert.equal(night.endsAt - now, config.nightDurationMs);
  assert.equal(game.activateSecurity(), true);
  const securityEndsAt = game.state().security.endsAt;

  board.reset();
  now += 5000;
  const remainingAfterDisconnect = config.nightDurationMs - 5000;
  assert.equal(game.state().endsAt - now, remainingAfterDisconnect);
  receiveRtc(daySeconds + 30);
  assert.equal(game.state().endsAt - now, remainingAfterDisconnect);
  now += 1000;
  receiveRtc(daySeconds + 32);
  const remainingAfterReconnect = remainingAfterDisconnect - 2000;
  assert.equal(game.state().endsAt - now, remainingAfterReconnect);
  assert.equal(game.state().security.endsAt, securityEndsAt);
  board.reset();
  now += remainingAfterReconnect;
  assert.equal(game.state().day, 2);
  assert.equal(game.state().phase, "day");
});

