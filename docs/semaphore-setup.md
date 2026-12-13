# Semaphore SMS (Bantay Ilog)

Server-side SMS uses the Philippine **Semaphore** API
([semaphore.co](https://www.semaphore.co)). Recipients are the **active** numbers
in Settings with the **SMS** toggle on.

`ALERT_CHANNELS=sms` means Semaphore — not SMS from the ESP32 modem.

## 1. Sign up and credits

1. Create an account at [https://semaphore.co](https://www.semaphore.co).
2. Open the dashboard and copy your **API key** → `SEMAPHORE_API_KEY`.
3. Buy SMS credits (Semaphore will not send without a balance).

## 2. Sender name (optional)

1. In Semaphore, request a **Sender Name** (the name recipients see instead of a number).
2. Wait for approval (this can take a business day).
3. Put the approved name in `SEMAPHORE_SENDER_NAME`.
4. If the env var is empty, Bantay Ilog **omits** `sendername` and Semaphore uses
   your account default.

## 3. Environment

```bash
ALERT_CHANNELS=telegram,sms
SEMAPHORE_API_KEY=your-api-key
SEMAPHORE_SENDER_NAME=BANTAYILOG
SEMAPHORE_DRY_RUN=false
```

For local demos without spending credits:

```bash
SEMAPHORE_DRY_RUN=true
```

## 4. Recipients

In **Settings → Recipients**, add Philippine mobiles:

- `+639171234567`
- `09171234567` (accepted and stored as `+63…`)

Turn **SMS** on for each number that should get Semaphore messages. WhatsApp
can stay on or off independently.

Semaphore accepts `09xxxxxxxxx` or `63xxxxxxxxx` in the API; Bantay Ilog converts
from E.164 automatically.

## 5. Test

1. Settings → SMS (Semaphore) → **Send test alert**, or **Test SMS** on a recipient.
2. Check the phone, or Alert history if dry-run.

**Do not start the message with the word `TEST`.** Semaphore silently drops those.
The in-app test uses “Check SMS alert (Bantay Ilog)” instead.

Messages are kept under 160 characters where possible.

## API used

`POST https://api.semaphore.co/api/v4/messages` as form fields:

| Field | Source |
| --- | --- |
| `apikey` | `SEMAPHORE_API_KEY` |
| `number` | Recipient phone (09xx or 639xx, comma-separated if bulk) |
| `message` | Alert body |
| `sendername` | `SEMAPHORE_SENDER_NAME` only when non-empty |
