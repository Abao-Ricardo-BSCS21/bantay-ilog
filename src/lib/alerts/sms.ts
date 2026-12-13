/**
 * ============================================================================
 * LEGACY SMS PATH — isolated so it can be removed cleanly.
 * ============================================================================
 * Historically the ESP32/A7670C sent SMS via TNT SIM and POSTed results to
 * POST /api/alerts. Server-side WhatsApp is now the default. This module is
 * only consulted when ALERT_CHANNELS includes "sms".
 *
 * To remove SMS entirely later:
 *  1. Delete this file
 *  2. Drop smsEnabled from Recipient + AlertChannel.SMS usage
 *  3. Remove device POST /api/alerts SMS ingest (or keep as no-op)
 * ============================================================================
 */

import { isSmsChannelEnabled } from "@/lib/alerts/channels";

export function smsAlertsEnabled(): boolean {
  return isSmsChannelEnabled();
}

/**
 * Placeholder for future server-side SMS (e.g. Twilio).
 * Device-originated SMS reporting still goes through POST /api/alerts when enabled.
 */
export function describeSmsConfig() {
  return {
    enabled: smsAlertsEnabled(),
    note: smsAlertsEnabled()
      ? "SMS channel enabled — device may POST /api/alerts after AT+CMGS"
      : "SMS disabled (default). Server sends WhatsApp instead.",
  };
}
