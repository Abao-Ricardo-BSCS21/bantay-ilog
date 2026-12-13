import type { LevelStatus } from "@/lib/thresholds";

export type AlertEventKind = "WARNING" | "CRITICAL" | "ALL_CLEAR";

export type WhatsAppAlertParams = {
  deviceName: string;
  waterLevelCm: number;
  status: AlertEventKind | LevelStatus;
  thresholdCm: number;
  recordedAt: Date;
  location?: string | null;
};

/** Human-readable body used in text mode (24h session window) and dry-run logs. */
export function buildPlainTextAlert(params: WhatsAppAlertParams): string {
  const time = params.recordedAt.toISOString().replace("T", " ").slice(0, 19) + " UTC";
  const place = params.location ? ` (${params.location})` : "";

  if (params.status === "ALL_CLEAR" || params.status === "NORMAL") {
    return [
      `Bantay Ilog — ALL CLEAR`,
      `${params.deviceName}${place}`,
      `Water level back to normal: ${params.waterLevelCm.toFixed(1)} cm`,
      `Time: ${time}`,
    ].join("\n");
  }

  return [
    `Bantay Ilog — ${params.status}`,
    `${params.deviceName}${place}`,
    `Water level: ${params.waterLevelCm.toFixed(1)} cm`,
    `Threshold: ${params.thresholdCm} cm`,
    `Time: ${time}`,
  ].join("\n");
}

/**
 * Template components for Meta Cloud API.
 * Expected body placeholders (order):
 *   {{1}} device name
 *   {{2}} water level cm
 *   {{3}} status (WARNING / CRITICAL / ALL_CLEAR)
 *   {{4}} time (UTC string)
 */
export function buildTemplateBodyParameters(
  params: WhatsAppAlertParams,
): Array<{ type: "text"; text: string }> {
  const time = params.recordedAt.toISOString().replace("T", " ").slice(0, 19) + " UTC";
  const status =
    params.status === "NORMAL" ? "ALL_CLEAR" : String(params.status);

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
