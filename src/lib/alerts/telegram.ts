/**
 * Telegram Bot API client.
 * POST https://api.telegram.org/bot<TOKEN>/sendMessage
 */
import {
  buildTelegramAlert,
  type AlertMessageParams,
} from "@/lib/alerts/payload";

export type ChannelConfigStatus =
  | "configured"
  | "dry-run"
  | "missing"
  | "disabled";

export type TelegramSendResult = {
  ok: boolean;
  status: "SENT" | "FAILED" | "SKIPPED";
  providerMessageId?: string;
  errorMessage?: string;
  dryRun?: boolean;
  payload: Record<string, unknown>;
};

export type TelegramRuntimeConfig = {
  token?: string;
  chatIds: string[];
  dryRun: boolean;
};

function envFlag(name: string): boolean {
  return ["1", "true", "yes", "on"].includes(
    (process.env[name] ?? "").toLowerCase(),
  );
}

export function parseTelegramChatIds(
  raw: string | undefined = process.env.TELEGRAM_CHAT_IDS,
): string[] {
  if (!raw?.trim()) return [];
  return raw
    .split(/[,;\s]+/)
    .map((id) => id.trim())
    .filter(Boolean);
}

export function getTelegramRuntimeConfig(): TelegramRuntimeConfig {
  return {
    token: process.env.TELEGRAM_BOT_TOKEN?.trim() || undefined,
    chatIds: parseTelegramChatIds(),
    dryRun: envFlag("TELEGRAM_DRY_RUN"),
  };
}

export function getTelegramConfigStatus(
  cfg: TelegramRuntimeConfig = getTelegramRuntimeConfig(),
): ChannelConfigStatus {
  if (cfg.dryRun) return "dry-run";
  if (!cfg.token || cfg.chatIds.length === 0) return "missing";
  return "configured";
}

export function describeTelegramConfig() {
  const cfg = getTelegramRuntimeConfig();
  const status = getTelegramConfigStatus(cfg);
  return {
    status,
    botTokenSet: Boolean(cfg.token),
    chatIdCount: cfg.chatIds.length,
    dryRun: cfg.dryRun,
  };
}

export type TelegramMessageOptions = {
  /** Silent push (no sound/vibration). Used for NORMAL periodic status. */
  disableNotification?: boolean;
  disableWebPagePreview?: boolean;
};

export function buildTelegramPayload(
  chatId: string,
  params: AlertMessageParams,
  options?: TelegramMessageOptions,
) {
  return buildTelegramTextPayload(chatId, buildTelegramAlert(params), options);
}

export function buildTelegramTextPayload(
  chatId: string,
  text: string,
  options?: TelegramMessageOptions,
) {
  return {
    chat_id: chatId,
    text,
    disable_web_page_preview: options?.disableWebPagePreview ?? false,
    ...(options?.disableNotification ? { disable_notification: true } : {}),
  };
}

/**
 * Low-level send (or dry-run). Used by threshold alerts and periodic status.
 * Never throws for missing credentials.
 */
export async function sendTelegramMessage(
  chatId: string,
  text: string,
  options?: TelegramMessageOptions,
): Promise<TelegramSendResult> {
  const cfg = getTelegramRuntimeConfig();
  const payload = buildTelegramTextPayload(chatId, text, options);

  if (cfg.dryRun) {
    const providerMessageId = `dry-run-tg-${Date.now()}`;
    console.info(
      "[telegram:dry-run] would send to",
      chatId,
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

  if (!cfg.token) {
    const errorMessage =
      "Telegram not configured: set TELEGRAM_BOT_TOKEN (or TELEGRAM_DRY_RUN=true)";
    console.warn(`[telegram] ${errorMessage}`);
    return { ok: false, status: "SKIPPED", errorMessage, payload };
  }

  const url = `https://api.telegram.org/bot${cfg.token}/sendMessage`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: { message_id?: number };
      description?: string;
    };

    if (!res.ok || body.ok === false) {
      const errorMessage =
        body.description ?? `Telegram Bot API HTTP ${res.status}`;
      console.error("[telegram] send failed", errorMessage);
      return { ok: false, status: "FAILED", errorMessage, payload };
    }

    const providerMessageId =
      body.result?.message_id != null
        ? String(body.result.message_id)
        : undefined;
    return { ok: true, status: "SENT", providerMessageId, payload };
  } catch (err) {
    const errorMessage =
      err instanceof Error ? err.message : "Telegram network error";
    console.error("[telegram] send error", errorMessage);
    return { ok: false, status: "FAILED", errorMessage, payload };
  }
}

/**
 * Send (or dry-run) a threshold alert Telegram message.
 */
export async function sendTelegramAlert(
  chatId: string,
  params: AlertMessageParams,
  options?: TelegramMessageOptions,
): Promise<TelegramSendResult> {
  return sendTelegramMessage(chatId, buildTelegramAlert(params), options);
}
