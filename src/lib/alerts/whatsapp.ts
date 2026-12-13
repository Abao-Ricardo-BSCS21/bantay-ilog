/**
 * Meta WhatsApp Business Cloud API client.
 * Docs: POST https://graph.facebook.com/{version}/{PHONE_NUMBER_ID}/messages
 */
import {
  buildWhatsAppTemplatePayload,
  buildWhatsAppTextPayload,
  type WhatsAppAlertParams,
  type WhatsAppGraphPayload,
} from "@/lib/alerts/payload";

export type WhatsAppConfigStatus =
  | "configured"
  | "dry-run"
  | "missing"
  | "disabled";

export type WhatsAppSendResult = {
  ok: boolean;
  status: "SENT" | "FAILED" | "SKIPPED";
  providerMessageId?: string;
  errorMessage?: string;
  dryRun?: boolean;
  payload: WhatsAppGraphPayload;
};

export type WhatsAppRuntimeConfig = {
  token?: string;
  phoneNumberId?: string;
  apiVersion: string;
  templateName?: string;
  templateLang: string;
  dryRun: boolean;
  /** template (default) or text (24h session window testing) */
  messageMode: "template" | "text";
};

export function getWhatsAppRuntimeConfig(): WhatsAppRuntimeConfig {
  const mode = (process.env.WHATSAPP_MESSAGE_MODE ?? "template").toLowerCase();
  return {
    token: process.env.WHATSAPP_TOKEN?.trim() || undefined,
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || undefined,
    apiVersion: process.env.WHATSAPP_API_VERSION?.trim() || "v21.0",
    templateName: process.env.WHATSAPP_TEMPLATE_NAME?.trim() || undefined,
    templateLang: process.env.WHATSAPP_TEMPLATE_LANG?.trim() || "en",
    dryRun: ["1", "true", "yes", "on"].includes(
      (process.env.WHATSAPP_DRY_RUN ?? "").toLowerCase(),
    ),
    messageMode: mode === "text" ? "text" : "template",
  };
}

export function getWhatsAppConfigStatus(
  cfg: WhatsAppRuntimeConfig = getWhatsAppRuntimeConfig(),
): WhatsAppConfigStatus {
  if (cfg.dryRun) return "dry-run";
  if (!cfg.token || !cfg.phoneNumberId) return "missing";
  if (cfg.messageMode === "template" && !cfg.templateName) return "missing";
  return "configured";
}

export function describeWhatsAppConfig() {
  const cfg = getWhatsAppRuntimeConfig();
  const status = getWhatsAppConfigStatus(cfg);
  return {
    status,
    apiVersion: cfg.apiVersion,
    phoneNumberIdSet: Boolean(cfg.phoneNumberId),
    tokenSet: Boolean(cfg.token),
    dryRun: cfg.dryRun,
    messageMode: cfg.messageMode,
    templateName: cfg.templateName ?? null,
    templateLang: cfg.templateLang,
  };
}

export function buildOutboundPayload(
  toE164: string,
  params: WhatsAppAlertParams,
  cfg: WhatsAppRuntimeConfig = getWhatsAppRuntimeConfig(),
): WhatsAppGraphPayload {
  if (cfg.messageMode === "text") {
    return buildWhatsAppTextPayload({ toE164, params });
  }
  return buildWhatsAppTemplatePayload({
    toE164,
    templateName: cfg.templateName ?? "bantay_ilog_alert",
    languageCode: cfg.templateLang,
    params,
  });
}

/**
 * Send (or dry-run) a WhatsApp alert. Never throws for missing credentials —
 * returns SKIPPED/FAILED with a clear errorMessage instead.
 */
export async function sendWhatsAppAlert(
  toE164: string,
  params: WhatsAppAlertParams,
): Promise<WhatsAppSendResult> {
  const cfg = getWhatsAppRuntimeConfig();
  const payload = buildOutboundPayload(toE164, params, cfg);

  if (cfg.dryRun) {
    const providerMessageId = `dry-run-${Date.now()}`;
    console.info(
      "[whatsapp:dry-run] would send to",
      toE164,
      JSON.stringify(payload),
    );
    return {
      ok: true,
      status: "SENT",
      providerMessageId,
      dryRun: true,
      payload,
    };
  }

  if (!cfg.token || !cfg.phoneNumberId) {
    const errorMessage =
      "WhatsApp not configured: set WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID (or WHATSAPP_DRY_RUN=true)";
    console.warn(`[whatsapp] ${errorMessage}`);
    return { ok: false, status: "SKIPPED", errorMessage, payload };
  }

  if (cfg.messageMode === "template" && !cfg.templateName) {
    const errorMessage =
      "WhatsApp template mode requires WHATSAPP_TEMPLATE_NAME (approved template)";
    console.warn(`[whatsapp] ${errorMessage}`);
    return { ok: false, status: "SKIPPED", errorMessage, payload };
  }

  const url = `https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const body = (await res.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string; code?: number };
    };

    if (!res.ok) {
      const errorMessage =
        body.error?.message ??
        `WhatsApp Graph API HTTP ${res.status}`;
      console.error("[whatsapp] send failed", errorMessage);
      return { ok: false, status: "FAILED", errorMessage, payload };
    }

    const providerMessageId = body.messages?.[0]?.id;
    return {
      ok: true,
      status: "SENT",
      providerMessageId,
      payload,
    };
  } catch (err) {
    const errorMessage =
      err instanceof Error ? err.message : "WhatsApp network error";
    console.error("[whatsapp] send error", errorMessage);
    return { ok: false, status: "FAILED", errorMessage, payload };
  }
}
