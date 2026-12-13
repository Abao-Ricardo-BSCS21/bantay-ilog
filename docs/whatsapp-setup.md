# WhatsApp Cloud API setup (Bantay Ilog)

WhatsApp is an **optional** channel. Add `whatsapp` to `ALERT_CHANNELS` (for example `telegram,sms,whatsapp`). Default channels are Telegram + Semaphore SMS.

River WhatsApp alerts are sent **by the server** via the Meta WhatsApp Business Cloud API. The ESP32 only posts readings to `POST /api/readings` — it does **not** need to send SMS.

## 1. Meta app + WhatsApp product

1. Go to [Meta for Developers](https://developers.facebook.com/) and create an app.
2. Add the **WhatsApp** product.
3. In **API Setup**, note:
   - **Phone number ID** → `WHATSAPP_PHONE_NUMBER_ID`
   - **Temporary access token** (or better: a System User permanent token) → `WHATSAPP_TOKEN`
4. Add recipient numbers under the app’s allowed test list (or use a production WhatsApp Business number).

## 2. Environment

```bash
ALERT_CHANNELS=telegram,sms,whatsapp
WHATSAPP_TOKEN=EAAB...
WHATSAPP_PHONE_NUMBER_ID=1234567890
WHATSAPP_API_VERSION=v21.0
WHATSAPP_TEMPLATE_NAME=bantay_ilog_alert
WHATSAPP_TEMPLATE_LANG=en
WHATSAPP_MESSAGE_MODE=template
WHATSAPP_DRY_RUN=false
```

For local demos without credentials:

```bash
WHATSAPP_DRY_RUN=true
```

Dry-run logs the Graph payload and stores alert rows with `providerMessageId` like `dry-run-…` and `status=SENT`.

## 3. Message template (required outside the 24h window)

Business-initiated messages need an **approved template**. Create one in WhatsApp Manager, for example:

- Name: `bantay_ilog_alert`
- Language: `en`
- Body:
  ```text
  Bantay Ilog alert
  Device: {{1}}
  Water level: {{2}} cm
  Status: {{3}}
  Time (UTC): {{4}}
  ```

Map:

| Param | Value |
|-------|--------|
| {{1}} | Device name |
| {{2}} | Water level cm |
| {{3}} | WARNING LEVEL 1 / 2 / 3 / CRITICAL / ALL_CLEAR |
| {{4}} | Timestamp UTC |

Set `WHATSAPP_MESSAGE_MODE=text` only for testing inside an open 24-hour customer-care window.

## 4. Flow

1. ESP32 posts `{ deviceId, distanceCm, waterLevelCm, … }` with `X-Device-Key`.
2. Server detects upward steps NORMAL→WARNING_1 / →WARNING_2 / →WARNING_3 / →CRITICAL (and optional ALL_CLEAR).
3. Server WhatsApps each recipient with `whatsappEnabled=true`.
4. Rows appear on **Alerts** with `channel=WHATSAPP` and delivery status.

`GET /api/config` returns `smsEnabled: false` by default so firmware should skip `AT+CMGS`.

## 5. Test from Settings

Use **Send test WhatsApp message** (calls `POST /api/alerts/test`). In dry-run mode this records a payload without calling Meta.
