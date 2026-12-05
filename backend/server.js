const express = require("express");
const gameRoutes = require("./routes/game");
const { createDayGame } = require("./models/day-game");
const config = require("./config/day-config");
const connectNetpie = require("./config/netpie");
const path = require("node:path");
const { createJoystick } = require("./models/joystick");

const app = express();

const mock = process.argv.includes("--mock");
app.use(express.static(path.join(__dirname, "../frontend")));

const joystick = createJoystick(Date.now);
let client;
try {
  client = mock ? null : connectNetpie(joystick);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

function playSound(command, callback) {
  if (client?.connected) {
    client.publish("@msg/7-day-shift/sound", command, { qos: 0, retain: false }, callback);
  }
}

function newDay() {
  return createDayGame(config, Date.now, Math.random, playSound, joystick.readRtcTime);
}

Object.assign(app.locals, { client, mock, joystick, playSound, newDay, game: newDay() });
setInterval(() => app.locals.game.tick(), 100).unref();
app.use(gameRoutes);

const port = mock ? 3001 : 3000;
app.listen(port, "127.0.0.1", () => {
  console.log(`7 Day Shift ready at http://127.0.0.1:${port}`);
});
