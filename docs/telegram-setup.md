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

Each alert includes an emoji for the level, device name, water level (cm),
threshold, ultrasonic distance to surface, time in **Asia/Manila (PHT)**, and a
dashboard link when `APP_URL` is set.

| Level | Emoji |
| --- | --- |
| Warning Level 1 | 🟡 |
| Warning Level 2 | 🟠 |
| Warning Level 3 | 🟧 |
| Critical | 🔴 |
| All clear | ✅ |
