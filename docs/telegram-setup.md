# Telegram alerts (Bantay Ilog)

River alerts are sent **by the server** via the Telegram Bot API when the water
level steps up (Warning Level 1 → 2 → 3 → Critical). The ESP32 only posts
readings to `POST /api/readings`.

## 1. Create a bot with @BotFather

1. Open Telegram and search for **@BotFather**.
2. Send `/newbot`.
3. Choose a display name (e.g. `Bantay Ilog Capiz`) and a username ending in `bot`.
4. Copy the **bot token** (`123456789:AA...`) into `TELEGRAM_BOT_TOKEN`.
   Never commit this token.

You can later send `/setdescription` and `/setuserpic` in BotFather if you want.

## 2. Get a chat ID (personal)

1. Start a chat with **your new bot** and send any message (e.g. `hello`).
2. In a browser, open:

   ```text
   https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/getUpdates
   ```

3. In the JSON, find `"chat": { "id": 123456789, ... }`.
4. Put that number in `TELEGRAM_CHAT_IDS`.

## 3. Get a chat ID (group)

1. Create a Telegram group (or use an existing LGU group).
2. Add the bot to the group.
3. Send a message in the group (or mention the bot).
4. Open `getUpdates` again. Group chats often look like `"id": -1001234567890`.
5. Use that negative id in `TELEGRAM_CHAT_IDS`.

Multiple destinations are a comma-separated list:

```bash
TELEGRAM_CHAT_IDS=123456789,-1001234567890
```

## 4. Environment

```bash
ALERT_CHANNELS=telegram,sms
TELEGRAM_BOT_TOKEN=123456789:AA...
TELEGRAM_CHAT_IDS=123456789
TELEGRAM_DRY_RUN=false
APP_URL=https://your-dashboard.example
```

For local demos without a live send:

```bash
TELEGRAM_DRY_RUN=true
```

Dry-run logs the `sendMessage` payload and stores alert rows with
`providerMessageId` like `dry-run-tg-…` and `status=SENT`.

## 5. Test

1. Sign in to the dashboard → **Settings**.
2. Confirm Telegram shows **Dry-run** or **Configured** (token set / N chat ids — secrets are not shown).
3. Click **Send test alert**.
4. Check Telegram (or Alert history if dry-run).

## Message contents

Each **threshold alert** includes an emoji for the level, device name, water
level (cm), threshold, ultrasonic distance to surface, time in
**Asia/Manila (PHT)**, and a dashboard link when `APP_URL` is set.

Alerts fire on **every level change** (no cooldown):

- **Upward** — one message per level crossed (e.g. Normal → W3 sends W1, then W2, then W3).
- **Downward** — one “dropped to …” message naming the new band (`LEVEL_DOWN` in history).
- **Back to Normal** — optional `ALL_CLEAR` when `ALERT_ALL_CLEAR=true`.
- Re-crossing the same step (W1→W2→W1→W2) alerts every time.
- Optional `ALERT_HYSTERESIS_CM` (default `0`) softens boundary jitter instead of a cooldown.

| Level | Emoji |
| --- | --- |
| Warning Level 1 | 🟡 |
| Warning Level 2 | 🟠 |
| Warning Level 3 | 🟧 |
| Critical | 🔴 |
| Level down | ⬇️ |
| All clear | ✅ |

## Periodic status updates (Telegram only)

In addition to threshold alerts, the server can send compact **status updates**
on a timer when readings arrive. These are **Telegram only** (never Semaphore
SMS or WhatsApp) and do **not** create Alert history rows.

| Setting | Default | Where |
| --- | --- | --- |
| `TELEGRAM_STATUS_UPDATES` | `true` | Env global kill-switch (`false` disables) |
| `statusUpdatesEnabled` | `true` | Per device (Settings) |
| `statusUpdateIntervalMinutes` | `1` (min 1, max 1440) | Per device |
| `statusUpdateMinLevel` | `NORMAL` (always) | Per device — or only W1+ / W2+ / W3+ / Critical |

Behavior:

- On each `POST /api/readings`, if updates are enabled and the last update for
  that device was ≥ interval ago, send one status message (atomic claim so
  concurrent readings cannot double-send).
- Message: level emoji/label, water cm, change vs ~1 min (⬆️ / ⬇️ / ➡️ + delta),
  distance, Asia/Manila time, device name.
- `disable_notification=true` for **Normal** (silent); audible for W1+.
- Respects `TELEGRAM_DRY_RUN` (same as alerts).
- If no reading arrives for the device’s `offlineMinutes`, send one **device
  offline** Telegram notice; when a reading returns, one **back online** notice.
  No periodic updates while offline (they are reading-driven). Offline scans
  also run on dashboard poll / SSE.

Threshold alerts (every level change, including downs) continue to fire
independently of periodic status updates.
