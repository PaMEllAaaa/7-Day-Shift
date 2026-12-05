const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createJoystick } = require("../models/joystick");

test("held direction survives RTC heartbeats; disconnect and silence clear it", () => {
  let now = 0;
  const stick = createJoystick(() => now);
  stick.receive("@msg/7-day-shift/joystick", "4095,2048,1");
  now += 3000;
  stick.receive("@msg/7-day-shift/rtc", "2026-12-02 00:00:00");
  now += 3000;
  assert.deepEqual(stick.read(), { x: 4095, y: 2048, pressed: true });
  now += 6000;
  stick.receive("@msg/7-day-shift/rtc", "2026-12-02 00:00:09");
  assert.equal(stick.read(), null);
  stick.receive("@msg/7-day-shift/joystick", "12,9000,1");
  assert.equal(stick.read(), null);
  stick.receive("@msg/7-day-shift/joystick", "2000,2050,0");
  stick.reset();
  assert.equal(stick.read(), null);
});

test("only a fresh RTC time can select the VIP", () => {
  let now = 0;
  const stick = createJoystick(() => now);
  stick.receive("@msg/7-day-shift/rtc", "2026-12-02 00:00:05");
  assert.deepEqual(stick.readRtcTime(), { timestamp: Date.UTC(2026, 11, 2, 0, 0, 5), receivedAt: 0 });
  now = 5001;
  stick.receive("@msg/7-day-shift/rtc", "2026-12-02 00:00:05");
  assert.equal(stick.readRtcTime(), null);
  stick.receive("@msg/7-day-shift/rtc", "2000-00-00 00:00:00");
  assert.equal(stick.readRtcTime(), null);
  stick.receive("@msg/7-day-shift/rtc", "2026-02-30 00:00:05");
  assert.equal(stick.readRtcTime(), null);
});
