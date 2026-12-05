# 7 Day Shift Frontend (Next.js / React)

Web interface for **7 Day Shift**. It renders the 7-day convenience store shift cycle, polls real-time game state and NETPIE connection status from the Express backend, and maps physical KY-023 joystick input to an interactive on-screen cursor.

## Project Structure

- **`app/page.tsx` and `app/game/page.tsx`** **(Pages & Game Screen)** Entry page and main gameplay interface combining the day/night sky cycle, HUD counters, Prime Meter, Security Mode controls, interactive items, and modals.
- **`app/layout.tsx` and `app/globals.css`** **(Layout & Styling)** Loads the `Anonymous Pro` font, defines Tailwind CSS v4 theme tokens for Day and Night modes, and registers store shake animations.
- **`hooks/useGameBackend.ts`** **(State Sync & Hardware Input)** Polls the backend HTTP API, triggers player actions, computes the Sun/Moon arc, and translates joystick telemetry into smooth cursor movement.
- **`components/`** **(UI Components)**
  - `Store.tsx` — Convenience store artwork with Day/Night states, customer/thief shake animations, protective glow, and Security Mode signage.
  - `Item.tsx` — Collectible daytime items/bombs and nighttime fading stars triggered by the joystick cursor or pointer.
  - `VipPanel.tsx` — Daytime sidebar tracking VIP customer appearances.
  - `ActivityLog.tsx` — Auto-fading notification pills for gold gains, VIP arrivals, bomb hits, and thefts.
  - `GameOverModal.tsx` — End-of-round summary overlay with final gold, day reached, and replay controls.
- **`public/images/`** **(Static Assets)** Store illustrations (`store-day.png`, `store-night.png`) and item sprites.

---

## 1. Local Setup

### Installation

Use Node.js 24 and npm. From the repository root, run the following commands.

```powershell
cd frontend
npm ci
```

### Running with the Backend

1. Start the backend server first so it listens on `http://127.0.0.1:3000` (see [`backend/README.md`](../backend/README.md)).
2. Create a `.env.local` file in `frontend/` if your backend runs on a custom host or port:

   ```dotenv
   NEXT_PUBLIC_API_URL=http://127.0.0.1:3000
   ```

3. Start the Next.js development server on port `3001` to avoid conflicting with the backend on port `3000`:

   ```powershell
   npm run dev -- -p 3001
   ```

4. Open [http://127.0.0.1:3001](http://127.0.0.1:3001) in a browser and check the top-left badge on the game screen:
   - **Green (`NETPIE Connected`)** confirms the backend is linked to the ESP32-S3 bridge.
   - **Red (`NETPIE Offline`)** indicates the backend cannot reach NETPIE.

---

## 2. Gameplay UI & Components

| Phase / State | Visual Elements | Components |
| :--- | :--- | :--- |
| **Day Shift** | Pastel sky gradient with moving Sun arc, Gold counter, Prime Meter progress bar, spawning items/bombs, and right-hand VIP panel. | `app/game/page.tsx`, `Store.tsx`, `Item.tsx`, `VipPanel.tsx` |
| **Prime Time** | Top bar highlights `PRIME TIME ACTIVE!` as customer traffic speeds up and VIP customers arrive. | `app/game/page.tsx`, `VipPanel.tsx`, `ActivityLog.tsx` |
| **Night Shift** | Applies `.night` class to switch to the dark sky gradient, Moon arc, and high-contrast `--sky-text` HUD labels. Replaces the Prime Meter with the Security Mode activation button. | `app/game/page.tsx`, `Store.tsx`, `app/globals.css` |
| **Security Mode** | Displays a green protective glow, `Security On` yard sign, blinking `Alarm Armed` beacon, right-side battery gauge, and fading stars that extend protection time. Shows a `THIEF BLOCKED!` badge when a theft is prevented. | `Store.tsx`, `Item.tsx`, `app/game/page.tsx` |
| **Store Events** | Plays a gentle shake on customer arrivals (`animate-store-customer`), a strong red-glow shake on thefts (`animate-store-thief`), and logs fading status pills at the bottom-left. | `Store.tsx`, `ActivityLog.tsx` |
| **End of Game** | Opens when gold drops below zero, Night 7 finishes, or the player clicks **Quit**. Displays final stats and a button to replay. | `GameOverModal.tsx` |

---

## 3. `hooks/useGameBackend.ts` (Backend Sync & Controls)

The frontend communicates exclusively with the Node.js backend over HTTP and does not connect directly to NETPIE.

| Action | Backend Endpoint | Trigger |
| :--- | :--- | :--- |
| Poll live game state & joystick telemetry | `GET /state` | Periodic polling loop during gameplay |
| Start a new shift | `POST /day/start` | Entering gameplay from an idle round |
| Restart after game over | `POST /day/replay` | Clicking **Replay** in `GameOverModal` |
| Collect daytime item or hit bomb | `POST /day/items/:id/collect` | Cursor overlap/press or pointer click on `Item` |
| Activate Security Mode | `POST /night/security` | Clicking the top-center Security button (or joystick trigger) |
| Collect nighttime star | `POST /night/stars/:id/collect` | Cursor overlap/press or pointer click on a star `Item` |
| End active round early | `POST /game/quit` | Clicking the top-right **Quit** button |

### Joystick Cursor Mapping

- Reads `joystick` values (`X`, `Y` from `0` to `4095`, `SW` as `0` or `1`) from `GET /state`.
- Moves the floating pink cursor (`cursorRef`) smoothly across the screen using GPU-accelerated `transform` updates and checks overlap against active `Item` elements for collection.

---

## 4. `app/globals.css` (Theming & Animations)

- **Tailwind CSS v4 (`@theme inline`)**: Exposes semantic tokens (`--sky-top`, `--sky-bottom`, `--sky-text`, `--foreground`, `--accent-pink`, `--card-bg`, `--status-online`, `--status-active`, `--status-offline`, `--gold-gain`, `--gold-loss`) so toggling `.night` dynamically updates the sky gradient and sky-level text contrast without affecting light-card readability.
- **Custom Keyframes**: Defines `store-shake-customer` (`0.45s`) and `store-shake-thief` (`0.5s`) for visual feedback synchronized with backend customer and thief events.