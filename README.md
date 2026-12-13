# Bantay Ilog

**Bantay Ilog** is a solar-powered ESP32 river water-level monitoring system for Capiz / Roxas City, Philippines. An **HC-SR04** ultrasonic sensor measures distance to the water surface; an **A7670C** 4G LTE modem posts tiny JSON readings over HTTP. A **Next.js** dashboard shows live levels (SSE), trends, alert history, and threshold / recipient settings. Server-side alerts fire on **every level change** (up and down): an upward jump sends one message per level crossed; a drop sends a “dropped to …” notice (or `ALL_CLEAR` at Normal) via **Telegram** and **Semaphore SMS** (WhatsApp remains optional).

```mermaid
flowchart LR
  subgraph Field["Field node"]
    Solar["Solar + battery"]
    ESP["ESP32"]
    US["HC-SR04 ultrasonic"]
    Modem["A7670C 4G LTE"]
    Solar --> ESP
    US --> ESP
    ESP --> Modem
  end

  subgraph Cloud["Backend"]
    API["Next.js API<br/>POST /api/readings"]
    DB[(MySQL + Prisma)]
    TG["Telegram Bot API"]
    SMS["Semaphore SMS"]
    Dash["Dashboard<br/>SSE + charts"]
    API --> DB
    API --> TG
    API --> SMS
    DB --> Dash
  end

  Modem -->|"HTTPS JSON<br/>X-Device-Key"| API
  TG -->|"level up/down + ALL_CLEAR"| Chats["Telegram chats"]
  SMS -->|"same events"| Recipients["Recipients +63…"]
```

## Features

- **Device ingest** — `POST /api/readings` with `X-Device-Key` (ESP32 / A7670C AT+HTTP or Wi‑Fi)
- **Live dashboard** — gauge, Normal / Warning Level 1–3 / Critical status, online/offline, battery & signal, 24h / 7d trend chart, ~8s poll + SSE
- **Server alerts** — every level change (no cooldown): upward jumps send W1→W2→W3→Critical as separate messages; downward sends one `LEVEL_DOWN` (or `ALL_CLEAR`); optional `ALERT_HYSTERESIS_CM` for boundary jitter; Telegram + Semaphore SMS by default, WhatsApp optional; history stores **per-channel** delivery
- **Periodic Telegram status** — compact water-level updates on a per-device interval (Telegram only; never SMS/WhatsApp); silent for Normal; offline / back-online notices; does not flood Alert history
- **Settings** — `warning1Cm < warning2Cm < warning3Cm < criticalCm`, status-update interval / min level, recipients (SMS / WhatsApp toggles), channel status (no secrets) + **Send test alert** per channel, device API keys
- **Device config sync** — `GET /api/config` (`smsEnabled=false` unless `DEVICE_SMS_INGEST=true`)
- **Admin login** — single user from `ADMIN_*` env vars
- **Legacy device SMS** — modem `POST /api/alerts` is off unless `DEVICE_SMS_INGEST=true`. `ALERT_CHANNELS=sms` means **Semaphore**, not the ESP32.

## Stack

| Layer | Tech |
| --- | --- |
| App | Next.js 15 (App Router), TypeScript, Tailwind CSS v4, Recharts |
| DB | MySQL + Prisma |
| Auth | JWT cookie session from `ADMIN_*` / `AUTH_SECRET` |
| Alerts | Telegram Bot API, Semaphore SMS, optional Meta WhatsApp |
| Field | ESP32 + HC-SR04 + SIMCom A7670C (solar) |

## Quick start

### 1. MySQL

```bash
mysql -u root -e "
  CREATE DATABASE IF NOT EXISTS river_monitor;
  CREATE USER IF NOT EXISTS 'river'@'localhost' IDENTIFIED BY 'river_dev_pass';
  GRANT ALL PRIVILEGES ON river_monitor.* TO 'river'@'localhost';
  FLUSH PRIVILEGES;"
```

### 2. Environment

```bash
cp .env.example .env
# Edit DATABASE_URL, ADMIN_*, AUTH_SECRET
# Telegram + Semaphore default to DRY_RUN=true (safe demos). See docs below.
```

**Never commit `.env`.** Only `.env.example` belongs in git.

### 3. Install, migrate, seed

```bash
npm install
npx prisma migrate deploy   # or: npm run db:migrate
npm run db:seed
```

Seed prints a **one-time demo API key** for device `capiz-roxas-01`. Save it.

### 4. Run

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — default admin credentials are in `.env.example`.

### 5. Simulate a device (no hardware)

```bash
DEVICE_ID=capiz-roxas-01 DEVICE_KEY='blk_...' npm run simulate
# Force a warning crossing (triggers dry-run Telegram / SMS rows):
SURGE=1 DEVICE_KEY='blk_...' npm run simulate
```

```bash
npm test
npm run typecheck
```

## Tunneling for ESP32 → local backend

The A7670C needs a public HTTPS URL. For local development:

```bash
# Terminal A — Next.js
npm run dev

# Terminal B — ngrok
ngrok http 3000
```

1. Copy the `https://….ngrok-free.app` URL.
2. Set the ESP32 `BACKEND_URL` (or AT+HTTP URL) to `https://….ngrok-free.app/api/readings`.
3. If the Next.js dev server blocks the tunnel host, uncomment `allowedDevOrigins` in `next.config.ts` (e.g. `["*.ngrok-free.app"]`) and restart.

**Cloudflare quick tunnel** (no account required):

```bash
cloudflared tunnel --url http://localhost:3000
```

Use the printed `https://….trycloudflare.com` URL the same way; add `*.trycloudflare.com` to `allowedDevOrigins` if needed.

## Alert channels

`ALERT_CHANNELS` is a comma-separated list of `telegram`, `sms` (Semaphore), and `whatsapp`. Default: `telegram,sms`. A failure in one channel does not block the others; each delivery is stored as its own alert row.

### Telegram (step by step)

1. Open Telegram and message **@BotFather**.
2. Send `/newbot`, pick a name and a username ending in `bot`.
3. Copy the token into `TELEGRAM_BOT_TOKEN`.
4. Message your bot (or add it to a group and send a message there).
5. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser.
6. Copy `chat.id` (users are positive; groups are often negative like `-100…`) into `TELEGRAM_CHAT_IDS` (comma-separated for several chats).
7. Set `TELEGRAM_DRY_RUN=false` when you want live sends. Optional: `APP_URL` for a dashboard link in the message.

Full walkthrough: [docs/telegram-setup.md](docs/telegram-setup.md).

### Semaphore SMS (step by step)

1. Sign up at [semaphore.co](https://www.semaphore.co) and buy credits.
2. Copy the dashboard **API key** into `SEMAPHORE_API_KEY`.
3. Optionally request a **Sender Name**, wait for approval, then set `SEMAPHORE_SENDER_NAME`. Leave it empty to omit the field (Semaphore uses the account default).
4. In Settings, add Philippine mobiles (`09xx` or `+639xx`) and leave **SMS** on.
5. Set `SEMAPHORE_DRY_RUN=false` for live sends. Test alerts do **not** start with the word `TEST` (Semaphore silently drops those).

Full walkthrough: [docs/semaphore-setup.md](docs/semaphore-setup.md).

WhatsApp remains available — add `whatsapp` to `ALERT_CHANNELS` and follow [docs/whatsapp-setup.md](docs/whatsapp-setup.md).

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | yes | MySQL connection string |
| `ADMIN_USERNAME` | yes | Dashboard login user |
| `ADMIN_PASSWORD` | yes | Dashboard login password |
| `AUTH_SECRET` | yes | JWT signing secret (long random string) |
| `NEXT_PUBLIC_APP_NAME` | no | UI title (default Bantay Ilog) |
| `NEXT_PUBLIC_APP_LOCATION` | no | Location subtitle |
| `OFFLINE_MINUTES_DEFAULT` | no | Default offline threshold minutes |
| `APP_URL` | no | Public dashboard URL (linked in Telegram alerts) |
| `ALERT_CHANNELS` | no | Comma-separated `telegram`, `sms`, `whatsapp`. Default `telegram,sms` |
| `ALERT_HYSTERESIS_CM` | no | Optional cm band hysteresis for level changes (default `0` = off). Replaces cooldown for jitter. |
| `ALERT_ALL_CLEAR` | no | `true`/`false` — notify when level returns to normal |
| `DEVICE_SMS_INGEST` | no | `true` — record ESP32 modem SMS via `POST /api/alerts` |
| `TELEGRAM_BOT_TOKEN` | for live TG | Bot token from @BotFather |
| `TELEGRAM_CHAT_IDS` | for live TG | Comma-separated chat ids (users or groups) |
| `TELEGRAM_DRY_RUN` | no | `true` — log payload, record SENT with dry-run id |
| `TELEGRAM_STATUS_UPDATES` | no | `true` (default) — periodic Telegram status; set `false` to disable globally |
| `SEMAPHORE_API_KEY` | for live SMS | Semaphore dashboard API key |
| `SEMAPHORE_SENDER_NAME` | no | Approved sender name; omitted when empty |
| `SEMAPHORE_DRY_RUN` | no | `true` — log payload, record SENT with dry-run id |
| `WHATSAPP_TOKEN` | for live WA | Meta permanent access token |
| `WHATSAPP_PHONE_NUMBER_ID` | for live WA | WhatsApp Phone number ID |
| `WHATSAPP_API_VERSION` | no | Graph API version (default `v21.0`) |
| `WHATSAPP_TEMPLATE_NAME` | template mode | Approved template name |
| `WHATSAPP_TEMPLATE_LANG` | no | Template language (default `en`) |
| `WHATSAPP_MESSAGE_MODE` | no | `template` (default) or `text` (24h window only) |
| `WHATSAPP_DRY_RUN` | no | `true` — log payload, record SENT with dry-run id (no Meta call) |

## API routes

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/api/auth/login` | — | Admin login |
| POST | `/api/auth/logout` | session | Logout |
| GET | `/api/auth/me` | session | Current admin |
| POST | `/api/readings` | `X-Device-Key` | Ingest reading (may alert) |
| GET | `/api/readings?range=24h\|7d` | session | Dashboard data |
| POST | `/api/alerts` | `X-Device-Key` | Legacy device SMS result (ignored unless `DEVICE_SMS_INGEST`) |
| GET | `/api/alerts` | session | Alert history (channel + delivery) |
| POST | `/api/alerts/test` | session | Test send (`channel`: `telegram` \| `sms` \| `whatsapp`) |
| GET | `/api/alerts/status` | session | Channel config (no secrets) |
| GET | `/api/whatsapp/status` | session | WhatsApp config status (legacy) |
| GET | `/api/config` | `X-Device-Key` | Thresholds + `smsEnabled` (device ingest) |
| GET/POST | `/api/devices` | session | List / create devices |
| PATCH/DELETE | `/api/devices/[id]` | session | Update / delete |
| POST | `/api/devices/[id]/rotate-key` | session | New API key |
| GET/POST | `/api/recipients` | session | WhatsApp recipients |
| PATCH/DELETE | `/api/recipients/[id]` | session | Update / remove |
| GET | `/api/stream` | session | SSE live updates |

### Device payload example

```bash
curl -sS -X POST http://localhost:3000/api/readings \
  -H 'Content-Type: application/json' \
  -H 'X-Device-Key: blk_YOUR_KEY' \
  -d '{
    "deviceId": "capiz-roxas-01",
    "distanceCm": 150,
    "waterLevelCm": 250,
    "batteryV": 12.4,
    "signalRssi": -68
  }'
```

`waterLevelCm = mountingHeightCm - distanceCm` (HC-SR04 distance to surface). Keep the JSON under ~200 bytes for simple `AT+HTTPDATA` usage. Full AT sequence: [docs/esp32-a7670c-http-example.md](docs/esp32-a7670c-http-example.md).

## Prisma schema summary

| Model | Role |
| --- | --- |
| `devices` | `deviceId`, name, location, API key hash/prefix, `mountingHeightCm`, `warning1Cm`–`warning3Cm`, `criticalCm`, `offlineMinutes`, `statusUpdatesEnabled`, `statusUpdateIntervalMinutes`, `statusUpdateMinLevel`, `lastStatusUpdateAt`, `offlineNotified` |
| `readings` | `distanceCm`, `waterLevelCm`, `batteryV`, `signalRssi`, `recordedAt` |
| `recipients` | `phoneNumber` (`+63…`), label, `whatsappEnabled`, `smsEnabled` |
| `alerts` | level, `thresholdType` (WARNING_1 / WARNING_2 / WARNING_3 / CRITICAL / ALL_CLEAR / LEVEL_DOWN), `channel` (TELEGRAM / SMS / WHATSAPP), status, `providerMessageId`, `requestPayload` |
| `app_settings` | extensible JSON blob |

Migrations live in `prisma/migrations/` (includes `20261213200000_warning_levels_telegram_sms` and `20261213214500_telegram_status_updates`).

## Project structure

```text
prisma/                     schema + migrations + seed
scripts/simulate-device.mjs  HTTP device simulator
docs/                       ESP32 AT example, WhatsApp setup, screenshots
src/app/(app)/              dashboard, alerts, settings (auth-gated)
src/app/login/
src/app/api/                ingest + admin APIs
src/components/             gauge, chart, settings UI
src/lib/                    prisma, auth, validators, alerts/
src/middleware.ts           session gate
```

## Screenshots

![Alert history](docs/screenshots/alerts.png)

![WhatsApp alert history](docs/screenshots/whatsapp-alerts.png)

Setup guides: [Telegram](docs/telegram-setup.md) · [Semaphore SMS](docs/semaphore-setup.md) · [WhatsApp](docs/whatsapp-setup.md).

## Hardware notes

| Part | Role |
| --- | --- |
| ESP32 | MCU (Wi‑Fi optional) |
| HC-SR04 | Ultrasonic distance to water |
| A7670C | 4G data + SMS (TNT / Talk ‘N Text) |
| Solar + battery | Field power; report `batteryV` |

A device is marked **offline** if no reading arrives within `offlineMinutes` (default 15).

## License

MIT — see [LICENSE](LICENSE).
