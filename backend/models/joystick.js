const joystickTopic = "@msg/7-day-shift/joystick";
const rtcTopic = "@msg/7-day-shift/rtc";
const rtcFreshnessMs = 5000;

function createJoystick(clock) {
  let sample = null;
  let lastTraffic = 0;
  let rtc = null;
  function read() {
    if (clock() - lastTraffic > 5000) sample = null;
    return sample;
  }
  function readRtcTime() {
    return rtc && clock() - rtc.receivedAt <= rtcFreshnessMs ? rtc : null;
  }
  function receive(topic, payload) {
    read();
    if (topic === joystickTopic) {
      const match = /^(\d{1,4}),(\d{1,4}),([01])$/.exec(payload.toString());
      if (!match) return;
      const x = Number(match[1]), y = Number(match[2]);
      if (x > 4095 || y > 4095) return;
      sample = { x, y, pressed: match[3] === "1" };
    } else if (topic === rtcTopic) {
      const text = payload.toString();
      const iso = text.replace(" ", "T") + ".000Z";
      const timestamp = Date.parse(iso);
      // DS1302 sends local wall time. UTC encoding keeps date arithmetic independent of the server's timezone.
      if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text) ||
          !Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== iso) {
        rtc = null;
      } else if (rtc?.timestamp !== timestamp) {
        rtc = { timestamp, receivedAt: clock() };
      }
    } else return;
    lastTraffic = clock();
  }
  return {
    receive,
    read,
    readRtcTime,
    reset() {
      sample = null;
      rtc = null;
    },
  };
}
module.exports = { createJoystick, joystickTopic, rtcTopic, rtcFreshnessMs };
