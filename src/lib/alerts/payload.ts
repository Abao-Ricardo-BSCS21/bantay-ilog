import { appDashboardUrl } from "@/lib/alerts/channels";
import type { LevelStatus } from "@/lib/thresholds";

export type AlertEventKind =
  | "WARNING_1"
  | "WARNING_2"
  | "WARNING_3"
  | "CRITICAL"
  | "ALL_CLEAR"
  | "LEVEL_DOWN";

export type AlertDirection = "up" | "down" | "clear";

export type AlertMessageParams = {
  deviceName: string;
  waterLevelCm: number;
  /** Destination / crossed band (for LEVEL_DOWN, the level dropped to) */
  status: AlertEventKind | LevelStatus;
  thresholdCm: number;
  recordedAt: Date;
  location?: string | null;
  distanceCm?: number | null;
  dashboardUrl?: string | null;
  /** up = rising alert; down = dropped to this band; clear = ALL_CLEAR */
  direction?: AlertDirection;
};

/** @deprecated Use AlertMessageParams — kept for WhatsApp call sites */
export type WhatsAppAlertParams = AlertMessageParams;

const MANILA_TZ = "Asia/Manila";

export function formatManilaDateTime(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: MANILA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")} PHT`;
}

export function statusEmoji(status: string, direction?: AlertDirection): string {
  if (direction === "down" || status === "LEVEL_DOWN") return "⬇️";
  switch (status) {
    case "CRITICAL":
      return "🔴";
    case "WARNING_3":
      return "🟧";
    case "WARNING_2":
      return "🟠";
    case "WARNING_1":
      return "🟡";
    case "ALL_CLEAR":
    case "NORMAL":
      return "✅";
    default:
      return "ℹ️";
  }
}

function bandHeadline(status: string): string {
  switch (status) {
    case "ALL_CLEAR":
    case "NORMAL":
      return "ALL CLEAR";
    case "WARNING_1":
      return "WARNING LEVEL 1";
    case "WARNING_2":
      return "WARNING LEVEL 2";
    case "WARNING_3":
      return "WARNING LEVEL 3";
    case "CRITICAL":
      return "CRITICAL";
    case "LEVEL_DOWN":
      return "LEVEL DOWN";
    default:
      return String(status);
  }
}

/** Full headline for Telegram / WhatsApp text. */
export function eventHeadline(
  status: string,
  direction?: AlertDirection,
): string {
  if (direction === "clear" || status === "ALL_CLEAR" || status === "NORMAL") {
    return "ALL CLEAR";
  }
  if (direction === "down" || status === "LEVEL_DOWN") {
    const band =
      status === "LEVEL_DOWN" ? "LOWER LEVEL" : bandHeadline(status);
    return `DROPPED TO ${band}`;
  }
  return bandHeadline(status);
}

/** Compact label for SMS (keep under 160 chars overall). */
export function smsEventLabel(
  status: string,
  direction?: AlertDirection,
): string {
  if (direction === "clear" || status === "ALL_CLEAR" || status === "NORMAL") {
    return "ALL CLEAR";
  }
  const band =
    status === "WARNING_1"
      ? "W1"
      : status === "WARNING_2"
        ? "W2"
        : status === "WARNING_3"
          ? "W3"
          : status === "CRITICAL"
            ? "CRITICAL"
            : String(status).slice(0, 12);
  if (direction === "down" || status === "LEVEL_DOWN") {
    return `DOWN ${band === "LEVEL_DOWN" ? "" : band}`.trim();
  }
  return band;
}

export function resolveDashboardUrl(params: AlertMessageParams): string | null {
  return params.dashboardUrl ?? appDashboardUrl();
}

function utcTime(date: Date): string {
  return date.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

function isClear(params: AlertMessageParams): boolean {
  return (
    params.direction === "clear" ||
    params.status === "ALL_CLEAR" ||
    params.status === "NORMAL"
  );
}

function isDown(params: AlertMessageParams): boolean {
  return params.direction === "down" || params.status === "LEVEL_DOWN";
}

/** Human-readable body used in text mode (24h session window) and dry-run logs. */
export function buildPlainTextAlert(params: WhatsAppAlertParams): string {
  const time = utcTime(params.recordedAt);
  const place = params.location ? ` (${params.location})` : "";
  const headline = eventHeadline(params.status, params.direction);

  if (isClear(params)) {
    return [
      `Bantay Ilog — ALL CLEAR`,
      `${params.deviceName}${place}`,
      `Water level back to normal: ${params.waterLevelCm.toFixed(1)} cm`,
      `Time: ${time}`,
    ].join("\n");
  }

  if (isDown(params)) {
    return [
      `Bantay Ilog — ${headline}`,
      `${params.deviceName}${place}`,
      `Water level now: ${params.waterLevelCm.toFixed(1)} cm`,
      `Band threshold: ${params.thresholdCm} cm`,
      `Time: ${time}`,
    ].join("\n");
  }

  return [
    `Bantay Ilog — ${headline}`,
    `${params.deviceName}${place}`,
    `Water level: ${params.waterLevelCm.toFixed(1)} cm`,
    `Threshold: ${params.thresholdCm} cm`,
    `Time: ${time}`,
  ].join("\n");
}

/**
 * Telegram Bot API sendMessage text (Asia/Manila time, emoji per level).
 */
export function buildTelegramAlert(params: AlertMessageParams): string {
  const time = formatManilaDateTime(params.recordedAt);
  const place = params.location ? ` (${params.location})` : "";
  const emoji = statusEmoji(params.status, params.direction);
  const headline = eventHeadline(params.status, params.direction);
  const lines = [
    `${emoji} Bantay Ilog — ${headline}`,
    `${params.deviceName}${place}`,
  ];

  if (isClear(params)) {
    lines.push(`Water level back to normal: ${params.waterLevelCm.toFixed(1)} cm`);
  } else if (isDown(params)) {
    lines.push(`Water level now: ${params.waterLevelCm.toFixed(1)} cm`);
    lines.push(`Band threshold: ${params.thresholdCm} cm`);
  } else {
    lines.push(`Water level: ${params.waterLevelCm.toFixed(1)} cm`);
    lines.push(`Threshold: ${params.thresholdCm} cm`);
  }

  if (params.distanceCm != null && Number.isFinite(params.distanceCm)) {
    lines.push(`Distance to surface: ${params.distanceCm.toFixed(1)} cm`);
  }

  lines.push(`Time: ${time}`);

  const dash = resolveDashboardUrl(params);
  if (dash) lines.push(`Dashboard: ${dash}`);

  return lines.join("\n");
}

/**
 * Semaphore SMS body — keep under 160 characters where possible.
 * Do not start with the word "TEST" (Semaphore silently drops those).
 */
export function buildSmsAlert(params: AlertMessageParams): string {
  const time = formatManilaDateTime(params.recordedAt);
  const name = params.deviceName.slice(0, 28);
  const level = params.waterLevelCm.toFixed(0);
  let text: string;

  if (isClear(params)) {
    text = `Bantay Ilog ALL CLEAR ${name} ${level}cm ${time}`;
  } else {
    const label = smsEventLabel(params.status, params.direction);
    const thr = params.thresholdCm.toFixed(0);
    text = `Bantay Ilog ${label} ${name} ${level}cm (thr ${thr}) ${time}`;
  }

  if (text.length <= 160) return text;
  return text.slice(0, 157) + "...";
}

/**
 * Template components for Meta Cloud API.
 * Expected body placeholders (order):
 *   {{1}} device name
 *   {{2}} water level cm
 *   {{3}} status text
 *   {{4}} time (UTC string)
 */
export function buildTemplateBodyParameters(
  params: WhatsAppAlertParams,
): Array<{ type: "text"; text: string }> {
  const time = utcTime(params.recordedAt);
  const status = eventHeadline(params.status, params.direction);

  return [
    { type: "text", text: params.deviceName.slice(0, 60) },
    { type: "text", text: params.waterLevelCm.toFixed(1) },
    { type: "text", text: status },
    { type: "text", text: time },
  ];
}

export function buildWhatsAppTemplatePayload(args: {
  toE164: string;
  templateName: string;
  languageCode: string;
  params: WhatsAppAlertParams;
}) {
  return {
    messaging_product: "whatsapp" as const,
    to: args.toE164.replace(/^\+/, ""),
    type: "template" as const,
    template: {
      name: args.templateName,
      language: { code: args.languageCode },
      components: [
        {
          type: "body" as const,
          parameters: buildTemplateBodyParameters(args.params),
        },
      ],
    },
  };
}

export function buildWhatsAppTextPayload(args: {
  toE164: string;
  params: WhatsAppAlertParams;
}) {
  return {
    messaging_product: "whatsapp" as const,
    to: args.toE164.replace(/^\+/, ""),
    type: "text" as const,
    text: {
      preview_url: false,
      body: buildPlainTextAlert(args.params),
    },
  };
}

export type WhatsAppGraphPayload =
  | ReturnType<typeof buildWhatsAppTemplatePayload>
  | ReturnType<typeof buildWhatsAppTextPayload>;
