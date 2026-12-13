/**
 * Alert channel configuration.
 * Default is WhatsApp-only. SMS remains available but disabled unless
 * ALERT_CHANNELS includes "sms" (or ALERT_CHANNELS=sms,whatsapp).
 */

export type AlertChannelName = "whatsapp" | "sms";

export function parseAlertChannels(
  raw: string | undefined = process.env.ALERT_CHANNELS,
): Set<AlertChannelName> {
  const value = (raw ?? "whatsapp").toLowerCase().trim();
  if (!value || value === "none") return new Set();

  const parts = value.split(/[,+\s]+/).map((p) => p.trim()).filter(Boolean);
  const channels = new Set<AlertChannelName>();
  for (const part of parts) {
    if (part === "whatsapp" || part === "wa") channels.add("whatsapp");
    if (part === "sms") channels.add("sms");
  }
  return channels;
}

export function isWhatsAppChannelEnabled(): boolean {
  return parseAlertChannels().has("whatsapp");
}

export function isSmsChannelEnabled(): boolean {
  return parseAlertChannels().has("sms");
}

export function alertCooldownMinutes(): number {
  const n = Number(process.env.ALERT_COOLDOWN_MINUTES ?? 30);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

export function allClearEnabled(): boolean {
  const v = (process.env.ALERT_ALL_CLEAR ?? "true").toLowerCase();
  return v !== "0" && v !== "false" && v !== "no";
}
