const { rtcFreshnessMs } = require("./joystick");

// Allow for second-resolution readings and ordinary MQTT arrival jitter.
const maxClockCorrectionMs = 2000;

function createShiftClock(startedAt, readRtcTime) {
  function project(reading, now) {
    return reading.timestamp + Math.max(0, now - reading.receivedAt);
  }

  let lastBackendAt = startedAt;
  let elapsed = 0;
  let previous = readRtcTime();
  let rtcOrigin = previous ? project(previous, startedAt) : null;

  return function elapsedAt(now) {
    const fallback = elapsed + Math.max(0, now - lastBackendAt);
    const reading = readRtcTime();
    if (!reading) {
      elapsed = fallback;
    } else {
      const rtcNow = project(reading, now);
      const receiveDelta = previous ? reading.receivedAt - previous.receivedAt : 0;
      const rtcDelta = previous ? reading.timestamp - previous.timestamp : 0;
      if (!previous || receiveDelta > rtcFreshnessMs || rtcDelta < 0 ||
          Math.abs(rtcDelta - receiveDelta) > maxClockCorrectionMs) {
        // Re-anchor after a gap or a clock reset without counting the gap twice.
        rtcOrigin = rtcNow - fallback;
      }
      elapsed = Math.max(elapsed, rtcNow - rtcOrigin);
    }
    previous = reading;
    lastBackendAt = Math.max(lastBackendAt, now);
    return elapsed;
  };
}

module.exports = { createShiftClock };
