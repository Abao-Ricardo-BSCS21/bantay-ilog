/**
 * Alert channel configuration.
 * ALERT_CHANNELS is a comma-separated list of telegram, sms, whatsapp.
 * Default: telegram,sms. SMS is Semaphore (server-side), not the device modem.
 */

export type AlertChannelName = "telegram" | "sms" | "whatsapp";

export function parseAlertChannels(
  raw: string | undefined = process.env.ALERT_CHANNELS,
): Set<AlertChannelName> {
  const value = (raw ?? "telegram,sms").toLowerCase().trim();
  if (!value || value === "none") return new Set();

  const parts = value.split(/[,+\s]+/).map((p) => p.trim()).filter(Boolean);
  const channels = new Set<AlertChannelName>();
  for (const part of parts) {
    if (part === "telegram" || part === "tg") channels.add("telegram");
    if (part === "sms" || part === "semaphore") channels.add("sms");
    if (part === "whatsapp" || part === "wa") channels.add("whatsapp");
  }
  return channels;
}

export function isTelegramChannelEnabled(): boolean {
  return parseAlertChannels().has("telegram");
}

export function isWhatsAppChannelEnabled(): boolean {
  return parseAlertChannels().has("whatsapp");
}

export function isSmsChannelEnabled(): boolean {
  return parseAlertChannels().has("sms");
}

export function enabledChannelList(): AlertChannelName[] {
  return [...parseAlertChannels()];
}

/**
 * @deprecated Level-change alerts no longer use a cooldown.
 * Kept so older docs/env files do not break imports; always returns 0.
 */
export function alertCooldownMinutes(): number {
  return 0;
}

export function allClearEnabled(): boolean {
  const v = (process.env.ALERT_ALL_CLEAR ?? "true").toLowerCase();
  return v !== "0" && v !== "false" && v !== "no";
}

export function appDashboardUrl(): string | null {
  const raw = process.env.APP_URL?.trim();
  if (!raw) return null;
  return raw.replace(/\/$/, "");
}
