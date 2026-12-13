# ESP32 + SIMCom A7670C — HTTP reading POST

Keep payloads tiny for `AT+HTTPDATA`. Example body (~90 bytes):

```json
{"deviceId":"capiz-roxas-01","distanceCm":150,"waterLevelCm":250,"batteryV":12.4}
```

## Alerting note (WhatsApp)

**The ESP32 should only post readings.** Threshold WhatsApp alerts are sent by the server.  
`GET /api/config` returns `smsEnabled: false` by default — skip SMS (`AT+CMGS`) unless you explicitly set `ALERT_CHANNELS` to include `sms`.

## AT command sequence (cellular data)

```text
AT+CFUN=1
AT+CGDCONT=1,"IP","internet"
AT+CGACT=1,1
AT+HTTPINIT
AT+HTTPPARA="URL","http://YOUR_HOST/api/readings"
AT+HTTPPARA="CONTENT","application/json"
AT+HTTPPARA="USERDATA","X-Device-Key: blk_YOUR_KEY"
AT+HTTPDATA=88,8000
{"deviceId":"capiz-roxas-01","distanceCm":150,"waterLevelCm":250,"batteryV":12.4}
AT+HTTPACTION=1
AT+HTTPREAD
AT+HTTPTERM
```

`AT+HTTPACTION=1` = HTTP POST. Wait for `+HTTPACTION: 1,200,...` then read the body.

## Water level from HC-SR04

```text
waterLevelCm = mountingHeightCm - distanceCm
```

Pull `mountingHeightCm`, `warningCm`, `criticalCm` from `GET /api/config` with the same `X-Device-Key`. Recipient SMS lists are empty when `smsEnabled` is false.

## Legacy SMS (optional)

Only if `ALERT_CHANNELS` includes `sms` and you still send SMS from the modem: after `AT+CMGS`, you may POST `/api/alerts` with `status: "SENT"` or `"FAILED"`. Prefer server WhatsApp instead — see `docs/whatsapp-setup.md`.
