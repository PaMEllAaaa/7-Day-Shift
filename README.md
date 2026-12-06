# 7 Day Shift

An IoT-enabled interactive convenience store simulation game spanning a 7-day shift cycle. Players manage daytime customer rushes and protect the store from nighttime thieves using a physical analog joystick, real-time clock synchronization, and PWM audio feedback bridged through NETPIE to a full-stack web application.

## System Architecture

```text
+-------------------+       UART1 (9600)       +-------------------+      MQTT (WSS)      +-------------------+      HTTP Polling      +-------------------+
|   STM32F411RE     | -----------------------> |   NodeMCU         | -------------------> |   Express.js      | <--------------------> |   Next.js / React |
|  (Sensors & PWM)  | <----------------------- |   (ESP32-S3)      | <------------------- |   Backend Server  |                        |   Web Frontend    |
+-------------------+   ('P' / 'F' Commands)   +-------------------+   (@msg/7-day-shift) +-------------------+                        +-------------------+
```

### Data & Control Flow

1. **Hardware Acquisition (`STM32F411RE`):** Samples dual-axis analog coordinates and button presses from a **KY-023 Joystick** (`ADC + DMA`), reads timestamps from a **DS1302 RTC**, and transmits formatted payloads (`J:X,Y,SW` and `T:YYYY-MM-DD HH:MM:SS`) over `USART1` (`9600` baud).
2. **IoT Cloud Bridge (`ESP32-S3`):** Forwards joystick and RTC telemetry to **NETPIE** MQTT topics (`@msg/7-day-shift/joystick` and `@msg/7-day-shift/rtc`), and relays incoming audio feedback commands (`@msg/7-day-shift/sound`) back to the STM32 over UART.
3. **Game Engine (`Node.js / Express`):** Advances the 7-day shift state machine every `100 ms`, calculates Prime Time and VIP customer spawns using DS1302 timestamps, manages Security Mode timers, and dispatches Pass (`P`) / Fail (`F`) sound triggers.
4. **Interactive UI (`Next.js / React`):** Polls `GET /state`, renders dynamic Day/Night sky cycles and store animations, and maps physical joystick coordinates (`0–4095`) to an on-screen interactive cursor.

---

## Repository Structure

```text
7-day-shift/
├── frontend/                   # Next.js 16 / React / Tailwind CSS v4 web interface
│   ├── app/                    # Entry screen, main gameplay page, and Day/Night theme tokens
│   ├── components/             # Store artwork, collectible items/stars, VIP panel, and modals
│   └── hooks/                  # Backend HTTP polling and joystick-to-cursor mapping
├── backend/                    # Node.js / Express game server and NETPIE MQTT client
│   ├── config/                 # Day/Night gameplay parameters and NETPIE WebSocket setup
│   ├── controllers/ & routes/  # REST API endpoints for game actions and live telemetry
│   ├── models/                 # Shift clock, game loop rules, and MQTT payload parsers
│   └── __tests__/              # Automated unit tests for game rules and hardware parsing
└── firmware/
    ├── stm32/                  # STM32F411RE HAL C firmware projects
    │   ├── main/               # Integrated DS1302, KY-023, KY-006, and dual-UART firmware
    │   ├── rtc-config/         # Standalone DS1302 date/time calibration utility
    │   └── buzzer-test/        # Standalone TIM2 PWM melody verification test
    └── esp32s3/                # NodeMCU (ESP32-S3) Wi-Fi & NETPIE MQTT bridge sketch
```

---

## Sub-Project Documentation

Detailed wiring diagrams, communication protocols, and environment setup guides are maintained in each module's respective README:

- **[Frontend (`frontend/README.md`)](frontend/README.md)** — UI components, Day/Night theming, joystick cursor mapping, and local dev server setup.
- **[Backend (`backend/README.md`)](backend/README.md)** — Game mechanics, NETPIE credential setup, MQTT topics, HTTP API reference, and test suite.
- **[STM32 Firmware (`firmware/stm32/README.md`)](firmware/stm32/README.md)** — Pinout mappings, `USART1`/`USART2` protocols, RTC calibration, and PWM buzzer testing.

---

## Quick Start Guide

### 1. Hardware & Firmware Setup

1. **Calibrate RTC (Optional):** Flash `firmware/stm32/rtc-config/` to set the initial date and time on the DS1302 module.
2. **Flash Main STM32 Firmware:** Build and flash `firmware/stm32/main/` onto the **STM32F411RE** (`USART1` @ `9600` baud wired to the ESP32-S3).
3. **Configure & Flash ESP32-S3 Bridge:** Copy `firmware/esp32s3/seven_day_shift/secrets.example.h` to `secrets.h`, fill in your 2.4 GHz Wi-Fi and NETPIE device credentials, and upload `seven_day_shift.ino` via Arduino IDE.

### 2. Backend Server (`Port 3000`)

Requires **Node.js 24**. Configure `backend/.env` with your backend NETPIE credentials (`NETPIE_CLIENT_ID`, `NETPIE_TOKEN`, `NETPIE_SECRET`), then run:

```powershell
cd backend
npm ci
npm run dev
```

Verify NETPIE connectivity at `http://127.0.0.1:3000/state` (`"netpieConnected": true`).

### 3. Frontend Web App (`Port 3001`)

In a separate terminal, install dependencies and launch the Next.js server on port `3001`:

```powershell
cd frontend
npm ci
npm run dev -- -p 3001
```

Open `http://127.0.0.1:3001` in your browser and verify the green **`NETPIE Connected`** status badge at the top-left of the game screen.

---

## Gameplay Overview

| Phase / Mode | Duration & Mechanics | Hardware Integration |
| :--- | :--- | :--- |
| **Day Shift** | `90s` per day. Regular customers earn `+10` gold; falling items grant `+5` Prime Meter points; bombs deduct `-10` gold. | Joystick controls on-screen cursor to collect items; customer arrivals play the **Pass** melody. |
| **Prime Time** | Triggers at `25` item points (`20s` boost). Customer spawn rate accelerates and high-value **VIP customers** (`+30` gold) appear. | VIP type (`1–3`) is deterministically derived from the DS1302 RTC timestamp (`mod 3 + 1`). |
| **Night Shift** | `90s` per night. Thieves spawn periodically and steal `-30` gold if the store is left unprotected. | Unblocked thefts trigger the **Fail** melody on the KY-006 passive buzzer. |
| **Security Mode** | Activates once per night (`15s` base protection). Collecting fading stars extends protection up to `30s` and blocks incoming thieves. | Controlled via joystick cursor/switch; blocked thefts play the **Pass** melody. |
