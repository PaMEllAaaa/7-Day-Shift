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

test("bombs deduct shop gold once without sound and end the round on a negative balance", () => {
  let roll = 0.5;
  const { game, sounds, advance } = setup(() => roll);
  const coin = game.start().item;
  assert.equal(coin.kind, "coin");
  assert.equal(game.collect(coin.id), true);
  roll = 0;
  advance(config.spawnIntervalMs);
  const bomb = game.state().item;
  assert.equal(bomb.kind, "bomb");
  assert.equal(game.collect(bomb.id), true);
  assert.equal(game.collect(bomb.id), false);
  const state = game.state();
  assert.equal(state.itemGoldCollected, config.itemPoints);
  assert.equal(state.gold, -config.bombPenalty);
  assert.equal(state.summary.revenue, 0);
  assert.equal(state.summary.itemsCollected, 1);
  assert.equal(state.summary.bombsHit, 1);
  assert.equal(state.phase, "ended");
  assert.equal(state.endReason, "bankrupt");
  assert.equal(state.endsAt, state.now);
  assert.equal(state.item, null);
  assert.equal(state.nextCustomerAt, null);
  assert.equal(game.manualCustomer(), null);
  advance(config.dayDurationMs);
  assert.equal(game.state().gold, state.gold);
  assert.deepEqual(sounds, []);
});

test("a bomb that leaves exactly zero gold does not end the shift", () => {
  const { game } = setup(() => 0);
  game.manualCustomer();
  assert.equal(game.collect(game.start().item.id), true);
  assert.equal(game.state().gold, 0);
  assert.equal(game.state().phase, "day");
});

test("only live, server-issued items award gold, once each", () => {
  const { game, sounds, advance } = setup();
  assert.equal(game.state().phase, "idle");
  const first = game.start().item;
  assert.equal(game.start().item.id, first.id);
  assert.equal(game.collect("made-up"), false);
  assert.equal(game.collect(first.id), true);
  assert.equal(game.collect(first.id), false);
  assert.equal(game.state().gold, 0);
  advance(config.spawnIntervalMs);
  const second = game.state().item;
  advance(config.itemLifetimeMs);
  assert.equal(game.collect(second.id), false);
  assert.deepEqual(sounds, []);
});

test("only item points unlock one timed Prime Time, with faster customers", () => {
  const { game, sounds, advance } = setup();
  game.manualCustomer();
  game.start();
  const count = Math.ceil(config.primeThreshold / config.itemPoints);
  for (let i = 0; i < count; i++) {
    if (i) advance(config.spawnIntervalMs);
    assert.equal(game.state().primeActive, false);
    game.collect(game.state().item.id);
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
  advance(config.primeDurationMs);
  assert.equal(game.state().primeActive, false);
  assert.ok(game.state().item);
  game.collect(game.state().item.id);
  assert.equal(game.state().primeActive, false);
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
  const { game, advance } = setup(() => 0.5, { dayDurationMs: 3500 });
  assert.equal(game.start().item.kind, "coin");
  advance(config.spawnIntervalMs);
  assert.equal(game.state().phase, "day");
  assert.equal(game.state().item, null);
  advance(999);
  assert.equal(game.state().item, null);
  advance(1);
  assert.equal(game.state().phase, "night");
});

test("a final daytime slot still spawns a bomb when the full fall fits exactly", () => {
  const { game, advance } = setup(() => 0, { dayDurationMs: 5000 });
  game.start();
  advance(config.spawnIntervalMs);
  const state = game.state();
  assert.equal(state.item.kind, "bomb");
  assert.equal(state.item.expiresAt - state.item.spawnedAt, config.itemLifetimeMs);
  assert.equal(state.item.expiresAt, state.endsAt);
});

test("security starts before stars, each star adds one second, and the cap is thirty seconds", () => {
  const { game, advance } = setup(undefined, { thiefIntervalMs: [89000, 89000] });
  game.start();
  advance(config.dayDurationMs);
  assert.equal(game.state().item, null);
  assert.equal(game.activateSecurity(), true);
  const start = game.state().now;
  assert.equal(game.state().security.endsAt - start, 15000);
  for (let i = 0; i < 15; i++) {
    const { item } = game.state();
    assert.equal(item.kind, "star");
    assert.equal(game.collect(item.id), true);
    assert.equal(game.collect(item.id), false);
    assert.equal(game.state().security.endsAt - start, 16000 + i * 1000);
    advance(config.starIntervalMs);
  }
  assert.equal(game.state().item, null);
  assert.equal(game.activateSecurity(), false);
  advance(30000);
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
  const { game, advance } = setup(() => 0.99999, { primeThreshold: config.itemPoints });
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
    nightDurationMs: 5000,
    primeThreshold: config.itemPoints,
    primeCustomerMs: [1000, 1000],
    primeVipMs: [1000, 1000],
    thiefIntervalMs: [2000, 2000],
    securityBaseMs: 3000,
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
  advance(2000);
  assert.equal(game.state().lastTheft.blocked, true);
  advance(2000);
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
  const receiveRtc = seconds => board.receive(rtcTopic,
    new Date(rtcStart + seconds * 1000).toISOString().slice(0, 19).replace("T", " "));

  receiveRtc(0);
  game.start();
  for (let second = 1; second <= 88; second++) {
    now += 1000;
    receiveRtc(second);
    assert.equal(game.state().phase, "day");
  }
  now += 1000;
  receiveRtc(90);
  const night = game.state();
  assert.equal(night.phase, "night");
  assert.equal(night.endsAt - now, 90000);
  assert.equal(game.activateSecurity(), true);
  const securityEndsAt = game.state().security.endsAt;

  board.reset();
  now += 5000;
  assert.equal(game.state().endsAt - now, 85000);
  receiveRtc(120);
  assert.equal(game.state().endsAt - now, 85000);
  now += 1000;
  receiveRtc(122);
  assert.equal(game.state().endsAt - now, 83000);
  assert.equal(game.state().security.endsAt, securityEndsAt);
  board.reset();
  now += 83000;
  assert.equal(game.state().day, 2);
  assert.equal(game.state().phase, "day");
});

