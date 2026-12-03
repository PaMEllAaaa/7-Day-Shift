const { randomUUID } = require("node:crypto");
const nightDefaults = require("../config/night-config");
const { createShiftClock } = require("./shift-clock");

function createDayGame(config, clock, random, playSound, readRtcTime = () => null) {
  const night = { ...nightDefaults, ...config };
  let day = 1;
  let gold = 0;
  let revenue = 0;
  let itemsCollected = 0;
  let bombsHit = 0;
  let customers = 0;
  const vipByType = [0, 0, 0];
  let successfulThefts = 0;
  let blockedThefts = 0;
  let itemGoldCollected = 0;
  let phase = "idle";
  let endReason = null;
  let startedAt = null;
  let endsAt = null;
  let shiftElapsedAt;
  let primeEndsAt = null;
  let nextCustomerAt = null;
  let nextVipAt = null;
  let lastVisitor = null;
  let lastCustomer = null;
  let lastVip = null;
  let primeActive = false;
  let hadPrimeVip = false;
  let lastSlot = -1;
  let item = null;
  let stars = 0;
  let securityStartedAt = null;
  let securityEndsAt = null;
  let nextThiefAt = null;
  let lastTheft = null;

  function nextEventAt(now, range) {
    const [min, max] = range;
    return now + min + Math.floor(random() * (max - min + 1));
  }

  function startDay(now) {
    phase = "day";
    startedAt = now;
    endsAt = now + config.dayDurationMs;
    shiftElapsedAt = createShiftClock(now, readRtcTime);
    item = null;
    lastSlot = -1;
    primeEndsAt = null;
    primeActive = false;
    hadPrimeVip = false;
    itemGoldCollected = 0;
    lastVisitor = null;
    lastCustomer = null;
    lastVip = null;
    scheduleVisitors(now);
  }

  function scheduleVisitors(now) {
    nextCustomerAt = nextEventAt(now, primeActive ? config.primeCustomerMs : config.normalCustomerMs);
    nextVipAt = primeActive
      ? Math.min(nextEventAt(now, config.primeVipMs), Math.max(now, primeEndsAt - config.firstVipLeadMs))
      : null;
  }

  function creditSale(amount) {
    gold += amount;
    revenue += amount;
  }

  function recordCustomer(now) {
    customers++;
    creditSale(config.customerGold);
    lastCustomer = { kind: "customer", gold: config.customerGold, at: now };
    lastVisitor = lastCustomer;
  }

  function recordVip(now) {
    const rtc = readRtcTime();
    let vipIndex;
    if (rtc) {
      const digits = new Date(rtc.timestamp).toISOString().slice(0, 19).replace(/\D/g, "");
      const digitSum = Array.from(digits, Number).reduce((sum, digit) => sum + digit, 0);
      vipIndex = digitSum % 3;
    } else {
      vipIndex = Math.floor(random() * 3);
    }
    creditSale(config.vipGold);
    vipByType[vipIndex]++;
    lastVip = { kind: "vip", vip: vipIndex + 1, gold: config.vipGold, at: now };
    lastVisitor = lastVip;
    hadPrimeVip = true;
  }

  function startNight(now) {
    phase = "night";
    startedAt = now;
    endsAt = now + night.nightDurationMs;
    shiftElapsedAt = createShiftClock(now, readRtcTime);
    item = null;
    lastSlot = -1;
    nextCustomerAt = null;
    nextVipAt = null;
    primeActive = false;
    stars = 0;
    securityStartedAt = null;
    securityEndsAt = null;
    lastTheft = null;
    nextThiefAt = nextEventAt(now, night.thiefIntervalMs);
  }

  function endGame(reason) {
    phase = "ended";
    endReason = reason;
    item = null;
    nextCustomerAt = null;
    nextVipAt = null;
    primeActive = false;
    nextThiefAt = null;
  }

  function tick(now = clock()) {
    if (phase === "idle" || phase === "ended") return;
    const duration = phase === "day" ? config.dayDurationMs : night.nightDurationMs;
    const remaining = Math.max(0, duration - shiftElapsedAt(now));
    endsAt = now + remaining;
    if (primeActive && (now >= primeEndsAt || remaining === 0)) {
      // Account for the scheduled visit if a tick skipped the end of Prime Time.
      if (!hadPrimeVip) recordVip(Math.min(nextVipAt, now));
      primeActive = false;
      if (remaining > 0) scheduleVisitors(now);
    }
    if (remaining === 0) {
      if (phase === "day") {
        startNight(now);
      } else if (day >= night.totalDays) {
        endGame("completed");
        return;
      } else {
        day++;
        startDay(now);
      }
    }
    if (phase === "night") {
      tickNight(now);
      return;
    }
    if (nextCustomerAt <= now) {
      recordCustomer(now);
      nextCustomerAt = nextEventAt(now, primeActive ? config.primeCustomerMs : config.normalCustomerMs);
      playSound("P");
    }
    if (nextVipAt !== null && nextVipAt <= now) {
      recordVip(now);
      nextVipAt = nextEventAt(now, config.primeVipMs);
      playSound("P");
    }
    if (primeActive) return;
    const slot = Math.floor((now - startedAt) / config.spawnIntervalMs);
    if (slot !== lastSlot) {
      lastSlot = slot;
      const spawnedAt = startedAt + slot * config.spawnIntervalMs;
      const expiresAt = spawnedAt + Math.min(config.itemLifetimeMs, config.spawnIntervalMs);
      if (expiresAt <= endsAt) {
        const kind = random() < config.bombChance ? "bomb" : "coin";
        item = { id: randomUUID(), kind, x: random(), spawnedAt, expiresAt };
      }
    }
    if (item && now >= item.expiresAt) item = null;
  }

  function tickNight(now) {
    if (now >= nextThiefAt) {
      const blocked = securityEndsAt !== null && nextThiefAt < securityEndsAt;
      lastTheft = { blocked, loss: blocked ? 0 : night.thiefPenalty, at: now };
      nextThiefAt = nextEventAt(now, night.thiefIntervalMs);
      if (!blocked) {
        successfulThefts++;
        deductGold(night.thiefPenalty, now);
        playSound("F");
        if (phase === "ended") return;
      } else {
        blockedThefts++;
      }
    }
    if (securityEndsAt === null || now >= securityEndsAt) {
      item = null;
      return;
    }
    if (stars >= night.securityMaxStars || securityEndsAt >= securityLimit()) return;
    const slot = Math.floor((now - securityStartedAt) / night.starIntervalMs);
    if (slot === lastSlot) return;
    lastSlot = slot;
    const spawnedAt = securityStartedAt + slot * night.starIntervalMs;
    item = {
      id: randomUUID(),
      kind: "star",
      x: random(),
      y: random(),
      spawnedAt,
      expiresAt: Math.min(spawnedAt + night.starIntervalMs, securityEndsAt, endsAt),
    };
  }

  function securityLimit() {
    return securityStartedAt + night.securityMaxMs;
  }

  function activateSecurity() {
    const now = clock();
    tick(now);
    if (phase !== "night" || securityEndsAt !== null) return false;
    securityStartedAt = now;
    securityEndsAt = Math.min(now + night.securityBaseMs, securityLimit());
    return true;
  }

  function quit() {
    const now = clock();
    tick(now);
    if (phase === "day" || phase === "night") {
      endsAt = now;
      endGame("quit");
    }
  }

  function deductGold(amount, now) {
    gold -= amount;
    if (gold < 0) {
      endsAt = now;
      endGame("bankrupt");
    }
  }

  function state() {
    const now = clock();
    tick(now);
    return {
      day, phase, endReason, now, endsAt, gold, item, itemGoldCollected,
      primeThreshold: config.primeThreshold, primeEndsAt,
      primeActive, nextCustomerAt, nextVipAt, lastVisitor, lastCustomer, lastVip,
      lastTheft,
      summary: {
        revenue,
        itemsCollected,
        bombsHit,
        customers,
        vipTotal: vipByType.reduce((total, count) => total + count, 0),
        vipByType: [...vipByType],
        thefts: {
          total: successfulThefts + blockedThefts,
          successful: successfulThefts,
          blocked: blockedThefts,
        },
      },
      security: {
        stars,
        durationMs: securityEndsAt === null ? night.securityBaseMs : securityEndsAt - securityStartedAt,
        endsAt: securityEndsAt,
        used: securityEndsAt !== null,
        active: phase === "night" && securityEndsAt !== null && now < securityEndsAt,
      },
    };
  }

  function start() {
    if (phase === "idle") startDay(clock());
    return state();
  }

  function collect(id, expectedPhase = phase) {
    const now = clock();
    tick(now);
    if (phase !== expectedPhase || !item || item.id !== id) return false;
    const { kind } = item;
    item = null;
    if (kind === "star") {
      stars++;
      securityEndsAt = Math.min(securityEndsAt + night.securityBonusPerStarMs, securityLimit());
      return true;
    }
    if (kind === "bomb") {
      bombsHit++;
      deductGold(config.bombPenalty, now);
      return true;
    }
    itemsCollected++;
    itemGoldCollected += config.itemPoints;
    if (primeEndsAt === null && itemGoldCollected >= config.primeThreshold) {
      primeEndsAt = Math.min(now + config.primeDurationMs, endsAt);
      primeActive = true;
      scheduleVisitors(now);
    }
    return true;
  }

  function manualCustomer() {
    if (phase === "ended") return null;
    recordCustomer(clock());
    return gold;
  }

  return { start, state, collect, tick, activateSecurity, manualCustomer, quit };
}

module.exports = { createDayGame };
