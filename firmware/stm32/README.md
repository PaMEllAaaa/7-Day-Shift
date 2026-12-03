# STM32 Firmware (STM32F411RE)

Hardware firmware for sensor interfacing and UART communication with the NodeMCU (ESP8266).

## Project Structure

- **`main/`** — **(Primary Firmware)** Complete, production-ready system integrating all hardware peripherals and communication interfaces:
  - **DS1302 (RTC):** Reads real-time clock data and transmits periodic timestamps (`T:`) to the NodeMCU while outputting debug heartbeats to the PC serial monitor.
  - **KY-023 (Joystick):** Samples dual-axis analog inputs (`VRx`, `VRy`) and digital button states (`SW`), transmitting filtered event data (`J:`) upon movement beyond the deadband or button press.
  - **KY-006 (Passive Buzzer):** Generates PWM-driven audible feedback melodies upon receiving non-blocking UART interrupt commands (`P` for Pass, `F` for Fail) from the NodeMCU.
  - **Dual-UART Architecture:** Dedicates `USART1` (`PA9`/`PA10` @ 9600 baud) for NodeMCU data exchange and `USART2` (`PA2`/`PA3` @ 115200 baud) for ST-LINK PC debugging.

- **`rtc-config/`** — **(RTC Calibration Utility)** Standalone configuration tool used to initialize or recalibrate the DS1302 real-time clock module prior to deploying the main firmware:
  - Configure target date and time parameters via top-level `#define` macros (`SET_YEAR` through `SET_SECONDS`) and toggle write mode (`ENABLE_SET_TIME`).
  - Uses the onboard user button (`B1` / `PC13`) to either commit the new timestamp to the DS1302 registers or read back and verify the current stored time over `USART2` (115200 baud).

- **`buzzer-test/`** — **(Audio Unit Test)** Isolated hardware verification firmware for testing the KY-006 passive buzzer and PWM timer (`TIM2_CH1` / `PA0`) frequency profiles:
  - Listens for incoming character triggers over `USART2` (115200 baud) via interrupt-driven reception (`P`/`1` for Pass melody, `F`/`2` for Fail melody).
  - Mirrors the exact `Play_Tone()`, `play_pass()`, and `play_fail()` logic used in `main/` to allow standalone acoustic tuning and hardware verification without requiring the NodeMCU.

---

## 1. `main/` (Integrated Firmware)

### Hardware Pinout

| Module / Device | Module Pin | STM32F411RE Pin | Notes |
| :--- | :--- | :--- | :--- |
| **NodeMCU (UART1)** | `RX` | **PA9** (`USART1_TX`) | Baud Rate: `9600` |
| | `TX` | **PA10** (`USART1_RX`) | Common `GND` required |
| **DS1302 (RTC)** | `CLK` / `DAT` / `RST` | **PB3** / **PB4** / **PB5** | `5V` VCC |
| **KY-023 (Joystick)** | `VRx` / `VRy` / `SW` | **PA1** / **PA4** / **PB0** | `3.3V` VCC |
| **KY-006 (Buzzer)** | `Signal` | **PA0** (`TIM2_CH1`) | Passive Buzzer, `5V` VCC |

### UART Communication Protocol (USART1 @ 9600 Baud)

- **Transmitted from STM32 (`TX`):**
  - `T:YYYY-MM-DD HH:MM:SS` — Sent every 1 second for real-time clock synchronization.
  - `J:X,Y,SW` — Sent when joystick movement exceeds the deadband or button state changes (`X`, `Y`: `0–4095`; `SW`: `1` = pressed, `0` = released).
- **Received by STM32 (`RX`):**
  - `P` (or `p`) — Triggers the **Pass** melody.
  - `F` (or `f`) — Triggers the **Fail** melody.

### Debug Console (USART2 @ 115200 Baud)

- **ST-LINK Virtual COM Port (`PA2`/`PA3`):** Outputs periodic RTC heartbeat logs (`[RTC Heartbeat] YYYY-MM-DD HH:MM:SS`) and command execution status to the PC serial monitor for hardware debugging.

---

## 2. `rtc-config/` (RTC Calibration Utility)

### Hardware Pinout

| Module / Device | Module Pin | STM32F411RE Pin | Notes |
| :--- | :--- | :--- | :--- |
| **DS1302 (RTC)** | `CLK` / `DAT` / `RST` | **PB3** / **PB4** / **PB5** | `5V` VCC |
| **User Button (B1)** | Onboard Blue Button | **PC13** | Active Low (Triggers write/read) |
| **Debug Console (UART2)** | ST-LINK Virtual COM | **PA2** (`TX`) / **PA3** (`RX`) | Baud Rate: `115200` |

### Configuration & Usage (`main.c`)

1. **Set Target Date & Time:** Edit the macros under `/* USER CODE BEGIN PD */` (`SET_YEAR`, `SET_MONTH`, `SET_DATE`, `SET_DAY`, `SET_HOURS`, `SET_MINUTES`, `SET_SECONDS`).
2. **Write Mode (`#define ENABLE_SET_TIME 1`):** Flash the firmware and press the blue **B1** button once to commit the new timestamp to the DS1302 registers.
3. **Read/Verify Mode (`#define ENABLE_SET_TIME 0`):** Re-flash with write mode disabled (or deploy `main/`) to prevent accidental resets. Pressing **B1** prints the stored timestamp (`Current Time: YYYY-MM-DD HH:MM:SS`) over `USART2` (`115200` baud).

---

## 3. `buzzer-test/` (Audio Unit Test)

### Hardware Pinout

| Module / Device | Module Pin | STM32F411RE Pin | Notes |
| :--- | :--- | :--- | :--- |
| **KY-006 (Buzzer)** | `Signal` | **PA0** (`TIM2_CH1`) | Passive Buzzer, `5V` VCC |
| **Debug Console (UART2)** | ST-LINK Virtual COM | **PA2** (`TX`) / **PA3** (`RX`) | Baud Rate: `115200` |

### Serial Test Commands (USART2 @ 115200 Baud)

- **Received by STM32 (`RX` via PC Serial Monitor):**
  - `P`, `p`, or `1` — Triggers the **Pass** melody (`play_pass()`) and logs `[Cmd] Played Pass`.
  - `F`, `f`, or `2` — Triggers the **Fail** melody (`play_fail()`) and logs `[Cmd] Played Fail`.
