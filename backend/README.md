# 7 Day Shift Backend (Node.js / Express)

Game server for 7 Day Shift. It runs the day and night shifts, exposes an HTTP API, and exchanges joystick, RTC, and buzzer messages with the ESP32-S3 bridge through NETPIE.

## Project Structure

- **`server.js`** **(Server Entry Point)** Starts Express, exposes the game API, and advances the game every 100 ms.
- **`routes/` and `controllers/`** **(HTTP API)** Map HTTP requests to game actions and return the current state or an error.
- **`models/`** **(Game State and Hardware Input)** Contains the game rules in `day-game.js`, the shift timer in `shift-clock.js`, and MQTT payload parsing in `joystick.js`.
- **`config/`** **(Game Settings and NETPIE Connection)** Holds the day and night settings and the MQTT connection setup.
- **`__tests__/`** **(Backend Tests)** Covers gameplay, timing, scorekeeping, and hardware message parsing.

---

## 1. `server.js` (Local Setup)

### Installation

Use Node.js 24 and npm. From the repository root, run the following commands.

```powershell
cd backend
npm ci
```

### NETPIE Setup

1. Create a `.env` file in `backend/` using the NETPIE credentials for the backend device. Give the backend and the ESP32-S3 separate Client IDs and configure their NETPIE group so both devices can exchange the topics listed below.

   ```dotenv
   NETPIE_CLIENT_ID=your_backend_client_id
   NETPIE_TOKEN=your_backend_token
   NETPIE_SECRET=your_backend_secret
   ```

2. Run `npm run dev` and check [the game state on port 3000](http://127.0.0.1:3000/state).
3. Look for `Backend connected to NETPIE` in the terminal and `netpieConnected: true` in the state response. Move the joystick to check that the `joystick` values update.

The repository ignores `.env`. Keep device credentials in that file.

The server keeps one active round in memory. Use `POST /day/replay` after the round ends to start over. Restarting the server clears the active round and its summary.

### Change Wi-Fi on the ESP32-S3

1. In the [ESP32-S3 sketch folder](../firmware/esp32s3/seven_day_shift/), open `secrets.h`. If it is missing on the new computer, copy [`secrets.example.h`](../firmware/esp32s3/seven_day_shift/secrets.example.h) to `secrets.h` in the same folder.
2. Set `SHIFT_WIFI_SSID` and `SHIFT_WIFI_PASSWORD` to the new 2.4 GHz network credentials.

   ```cpp
   #define SHIFT_WIFI_SSID "new_network_name"
   #define SHIFT_WIFI_PASSWORD "new_network_password"
   ```

   When reusing the same NETPIE device, keep its existing `SHIFT_NETPIE_CLIENT_ID`, `SHIFT_NETPIE_TOKEN`, and `SHIFT_NETPIE_SECRET`. Keep `secrets.h` local and out of commits.
3. Open [`seven_day_shift.ino`](../firmware/esp32s3/seven_day_shift/seven_day_shift.ino) in Arduino IDE. Install the **esp32** platform by Espressif Systems in **Boards Manager** if needed, then select **Tools → Board → ESP32S3 Dev Module**. [Espressif installation guide](https://docs.espressif.com/projects/arduino-esp32/en/latest/installing.html)
4. Connect the ESP32-S3 with a USB data cable, select the board's COM port under **Tools → Port**, and click **Upload**.
5. Open **Serial Monitor** at **115200 baud**. Press **EN/RESET** if you missed the startup messages. Verify that `Wi-Fi connected; waiting for network time` is followed by `NETPIE connected`.

---

## 2. `config/` and `models/` (Game Rules)

| Phase | Default behavior | Configuration |
| :--- | :--- | :--- |
| **Day** | Lasts 60 seconds. Regular customers arrive every 8–12 seconds and earn 10 gold each. Falling items add 5 Prime Time points. Bombs deduct 10 Prime Time points, with a floor of zero. | `config/day-config.js` |
| **Prime Time** | Starts at 25 item points, lasts up to 20 seconds, and ends at nightfall if the shift runs out of time. The meter resets after the boost, so it can be earned again. During the boost, item spawns pause, regular customers arrive every 2.5–4 seconds, and at least one VIP arrives. VIPs appear only during Prime Time and earn 30 gold each. | `config/day-config.js` |
| **Night** | Lasts 60 seconds. Thief arrivals start at 8–12 seconds apart on Night 1. Both ends of the interval shrink by 1.2 seconds each night, reaching a floor of 4–7 seconds. An unblocked thief deducts 30 gold. | `config/night-config.js`, `models/day-game.js` |
| **Security Mode** | Can be activated once per night. Starts at 15 seconds. Each star adds 1 second up to a total of 30 seconds. Stars spawn every 3.5 seconds on Night 1 and every 2 seconds on Night 7. | `config/night-config.js`, `models/day-game.js` |
| **End of Game** | The round ends when the balance falls below zero, the player completes Night 7, or the player quits. The summary shows gross revenue from regular customers and VIPs, counts by VIP type, and successful and blocked thefts. | `models/day-game.js` |

A fresh DS1302 reading drives the shift timer. The timer continues on the backend clock when RTC data is unavailable. Security Mode uses the backend clock.

The game picks one of three VIP types by adding the digits in the RTC date and time, taking the remainder modulo 3, and adding 1. If the RTC reading is unavailable, the game picks a type at random.

---

## 3. `config/netpie.js` (MQTT Communication)

The backend connects to NETPIE over secure WebSockets.

| Direction | Topic | Payload |
| :--- | :--- | :--- |
| ESP32-S3 → Backend | `@msg/7-day-shift/joystick` | `X,Y,SW`. Axes range from `0` to `4095`. The switch sends `1` when pressed and `0` when released. |
| ESP32-S3 → Backend | `@msg/7-day-shift/rtc` | `YYYY-MM-DD HH:MM:SS` from the DS1302. |
| Backend → ESP32-S3 | `@msg/7-day-shift/sound` | `P` for a regular customer or VIP arrival. `F` for a successful theft. |

---

## 4. `routes/game.js` (HTTP API)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| GET | `/state` | Read the current round, summary, joystick, and NETPIE status. |
| POST | `/day/start` | Start the first day of an idle round. |
| POST | `/day/replay` | Start a new round after the previous one ends. |
| POST | `/day/items/:id/collect` | Collect an active daytime item or bomb by ID. |
| POST | `/night/stars/:id/collect` | Collect an active Security Mode star by ID. |
| POST | `/night/security` | Activate Security Mode for the current night. |
| POST | `/game/quit` | End the active round and return its final state. |
| POST | `/events/customer` | Send a customer sound through NETPIE and credit one regular customer sale. |

Item collection returns HTTP `409` if the item is unavailable. The manual customer endpoint returns HTTP `503` if NETPIE is offline.

---

## 5. `__tests__/` (Backend Tests)

Run `npm test` from `backend/`. The suite uses simulated clocks and input to test Prime Time, VIP selection, Security Mode, thefts, revenue, RTC fallback, and joystick handling without hardware.
