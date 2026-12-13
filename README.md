# Bantay Ilog

**Bantay Ilog** is a solar-powered ESP32 river water-level monitoring system for Capiz / Roxas City, Philippines. An **HC-SR04** ultrasonic sensor measures distance to the water surface; an **A7670C** 4G LTE modem posts tiny JSON readings over HTTP. A **Next.js** dashboard shows live levels (SSE), trends, alert history, and threshold / recipient settings. **WhatsApp** alerts fire server-side via the Meta WhatsApp Business Cloud API when levels cross warning or critical thresholds.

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
    WA["Meta WhatsApp<br/>Cloud API"]
    Dash["Dashboard<br/>SSE + charts"]
    API --> DB
    API --> WA
    DB --> Dash
  end

  Modem -->|"HTTPS JSON<br/>X-Device-Key"| API
  WA -->|"WARNING / CRITICAL / ALL_CLEAR"| Recipients["Recipients +63…"]
```

## Features

- **Device ingest** — `POST /api/readings` with `X-Device-Key` (ESP32 / A7670C AT+HTTP or Wi‑Fi)
- **Live dashboard** — gauge, Normal / Warning / Critical status, online/offline, battery & signal, 24h / 7d trend chart, ~8s poll + SSE
- **WhatsApp alerts** — server detects threshold transitions (cooldown + optional `ALL_CLEAR`), sends via Meta Cloud API (dry-run supported); history shows channel + delivery status
- **Settings** — thresholds, WhatsApp recipients (`+63…`), WhatsApp config status + test send, device API keys
- **Device config sync** — `GET /api/config` (`smsEnabled=false` by default)
- **Admin login** — single user from `ADMIN_*` env vars
- **Legacy SMS path** — device-reported SMS via `POST /api/alerts` is **disabled by default**; enable only if `ALERT_CHANNELS` includes `sms`

## Stack

| Layer | Tech |
| --- | --- |
| App | Next.js 15 (App Router), TypeScript, Tailwind CSS v4, Recharts |
| DB | MySQL + Prisma |
| Auth | JWT cookie session from `ADMIN_*` / `AUTH_SECRET` |
| Alerts | Meta WhatsApp Business Cloud API (server-side) |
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
# WhatsApp: leave WHATSAPP_DRY_RUN=true for demos, or set WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID
# See docs/whatsapp-setup.md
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
# Force a warning crossing (triggers dry-run WhatsApp rows):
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
| `ALERT_CHANNELS` | no | Comma-separated; default `whatsapp`. Add `sms` for legacy device SMS |
| `ALERT_COOLDOWN_MINUTES` | no | Minutes before same WARNING/CRITICAL/ALL_CLEAR can fire again |
| `ALERT_ALL_CLEAR` | no | `true`/`false` — WhatsApp when level returns to normal |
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
| POST | `/api/readings` | `X-Device-Key` | Ingest reading (may WhatsApp) |
| GET | `/api/readings?range=24h\|7d` | session | Dashboard data |
| POST | `/api/alerts` | `X-Device-Key` | Legacy SMS result (ignored unless SMS enabled) |
| GET | `/api/alerts` | session | Alert history (channel + delivery) |
| POST | `/api/alerts/test` | session | Send test WhatsApp |
| GET | `/api/whatsapp/status` | session | WhatsApp config status |
| GET | `/api/config` | `X-Device-Key` | Thresholds + `smsEnabled` |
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
| `devices` | `deviceId`, name, location, API key hash/prefix, `mountingHeightCm`, `warningCm`, `criticalCm`, `offlineMinutes` |
| `readings` | `distanceCm`, `waterLevelCm`, `batteryV`, `signalRssi`, `recordedAt` |
| `recipients` | `phoneNumber` (`+63…`), label, `whatsappEnabled`, `smsEnabled` |
| `alerts` | level, `thresholdType` (WARNING / CRITICAL / ALL_CLEAR), `channel` (WHATSAPP / SMS), status, `providerMessageId`, `requestPayload` |
| `app_settings` | extensible JSON blob |

Migrations live in `prisma/migrations/` (includes `20261213051104_whatsapp_alert_channel`).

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

WhatsApp setup guide: [docs/whatsapp-setup.md](docs/whatsapp-setup.md).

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
