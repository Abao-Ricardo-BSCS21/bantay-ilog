/**
 * Semaphore (semaphore.co) Philippine SMS API.
 * POST https://api.semaphore.co/api/v4/messages
 * Form fields: apikey, number, message, sendername (optional).
 */
import { buildSmsAlert, type AlertMessageParams } from "@/lib/alerts/payload";
import { normalizePhilippinePhone } from "@/lib/phone";

export type ChannelConfigStatus =
  | "configured"
  | "dry-run"
  | "missing"
  | "disabled";

export type SemaphoreSendResult = {
  ok: boolean;
  status: "SENT" | "FAILED" | "SKIPPED";
  providerMessageId?: string;
  errorMessage?: string;
  dryRun?: boolean;
  payload: Record<string, unknown>;
};

export type SemaphoreRuntimeConfig = {
  apiKey?: string;
  senderName?: string;
  dryRun: boolean;
};

function envFlag(name: string): boolean {
  return ["1", "true", "yes", "on"].includes(
    (process.env[name] ?? "").toLowerCase(),
  );
}

export function getSemaphoreRuntimeConfig(): SemaphoreRuntimeConfig {
  return {
    apiKey: process.env.SEMAPHORE_API_KEY?.trim() || undefined,
    senderName: process.env.SEMAPHORE_SENDER_NAME?.trim() || undefined,
    dryRun: envFlag("SEMAPHORE_DRY_RUN"),
  };
}

export function getSemaphoreConfigStatus(
  cfg: SemaphoreRuntimeConfig = getSemaphoreRuntimeConfig(),
): ChannelConfigStatus {
  if (cfg.dryRun) return "dry-run";
  if (!cfg.apiKey) return "missing";
  return "configured";
}

export function describeSemaphoreConfig() {
  const cfg = getSemaphoreRuntimeConfig();
  const status = getSemaphoreConfigStatus(cfg);
  return {
    status,
    apiKeySet: Boolean(cfg.apiKey),
    senderNameSet: Boolean(cfg.senderName),
    dryRun: cfg.dryRun,
  };
}

/** Semaphore accepts 09xx or 639xx (no leading +). */
export function toSemaphoreNumber(raw: string): string | null {
  const e164 = normalizePhilippinePhone(raw);
  if (!e164) {
    const trimmed = raw.trim().replace(/[\s\-()]/g, "");
    if (/^09\d{9}$/.test(trimmed) || /^639\d{9}$/.test(trimmed)) return trimmed;
    return null;
  }
  return e164.replace(/^\+/, "");
}

export function buildSemaphoreFormFields(
  number: string,
  params: AlertMessageParams,
  cfg: SemaphoreRuntimeConfig = getSemaphoreRuntimeConfig(),
): Record<string, string> {
  const fields: Record<string, string> = {
    number,
    message: buildSmsAlert(params),
  };
  if (cfg.senderName) fields.sendername = cfg.senderName;
  return fields;
}

/**
 * Send (or dry-run) one Semaphore SMS. Never throws for missing credentials.
 * `number` may be comma-separated 09xx / 639xx values.
 */
export async function sendSemaphoreSms(
  number: string,
  params: AlertMessageParams,
): Promise<SemaphoreSendResult> {
  const cfg = getSemaphoreRuntimeConfig();
  const fields = buildSemaphoreFormFields(number, params, cfg);
  const payload: Record<string, unknown> = {
    url: "https://api.semaphore.co/api/v4/messages",
    ...fields,
    apikey: cfg.apiKey ? "[set]" : "[missing]",
  };

  if (cfg.dryRun) {
    const providerMessageId = `dry-run-sms-${Date.now()}`;
    console.info(
      "[semaphore:dry-run] would send to",
      number,
      JSON.stringify({ ...fields, message: fields.message }),
    );
    return {
      ok: true,
      status: "SENT",
      providerMessageId,
      dryRun: true,
      payload,
    };
  }

  if (!cfg.apiKey) {
    const errorMessage =
      "Semaphore not configured: set SEMAPHORE_API_KEY (or SEMAPHORE_DRY_RUN=true)";
    console.warn(`[semaphore] ${errorMessage}`);
    return { ok: false, status: "SKIPPED", errorMessage, payload };
  }

  const body = new URLSearchParams();
  body.set("apikey", cfg.apiKey);
  body.set("number", number);
  body.set("message", fields.message);
  if (cfg.senderName) body.set("sendername", cfg.senderName);

  try {
    const res = await fetch("https://api.semaphore.co/api/v4/messages", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    const json = (await res.json().catch(() => null)) as
      | Array<{ message_id?: number | string; status?: string; recipient?: string }>
      | { message?: string; error?: string }
      | null;

    if (!res.ok) {
      const errorMessage =
        json && !Array.isArray(json)
          ? (json.message ?? json.error ?? `Semaphore HTTP ${res.status}`)
          : `Semaphore HTTP ${res.status}`;
      console.error("[semaphore] send failed", errorMessage);
      return { ok: false, status: "FAILED", errorMessage, payload };
    }

    const first = Array.isArray(json) ? json[0] : undefined;
    const providerMessageId =
      first?.message_id != null ? String(first.message_id) : undefined;
    const networkStatus = first?.status?.toLowerCase();
    if (networkStatus === "failed") {
      return {
        ok: false,
        status: "FAILED",
        providerMessageId,
        errorMessage: "Semaphore reported Failed",
        payload: { ...payload, response: json },
      };
    }

    return {
      ok: true,
      status: "SENT",
      providerMessageId,
      payload: { ...payload, response: json },
    };
  } catch (err) {
    const errorMessage =
      err instanceof Error ? err.message : "Semaphore network error";
    console.error("[semaphore] send error", errorMessage);
    return { ok: false, status: "FAILED", errorMessage, payload };
  }
}
