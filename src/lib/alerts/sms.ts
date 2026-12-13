/**
 * ============================================================================
 * LEGACY DEVICE-MODEM SMS PATH — isolated so it can be removed cleanly.
 * ============================================================================
 * Historically the ESP32/A7670C sent SMS via TNT SIM and POSTed results to
 * POST /api/alerts. Server-side SMS is now Semaphore (see semaphore.ts).
 *
 * Enable device reporting with DEVICE_SMS_INGEST=true. ALERT_CHANNELS=sms
 * means Semaphore, not this ingest path.
 *
 * To remove device SMS entirely later:
 *  1. Delete this file
 *  2. Remove POST /api/alerts DEVICE ingest
 * ============================================================================
 */

export function deviceSmsIngestEnabled(): boolean {
  return ["1", "true", "yes", "on"].includes(
    (process.env.DEVICE_SMS_INGEST ?? "").toLowerCase(),
  );
}

/** @deprecated Use deviceSmsIngestEnabled — name kept for older imports */
export function smsAlertsEnabled(): boolean {
  return deviceSmsIngestEnabled();
}

/**
 * Device-facing config note. Server SMS status lives on /api/alerts/status.
 */
export function describeSmsConfig() {
  const ingest = deviceSmsIngestEnabled();
  return {
    enabled: ingest,
    ingest,
    note: ingest
      ? "Device SMS ingest enabled — ESP32 may POST /api/alerts after AT+CMGS"
      : "Device SMS ingest disabled. Server sends Semaphore SMS when ALERT_CHANNELS includes sms.",
  };
}
