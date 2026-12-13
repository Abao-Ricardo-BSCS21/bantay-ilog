/**
 * Periodic Telegram-only water-level status updates.
 * Separate from threshold alerts — does not touch Alert history or cooldowns.
 */
import type { Device, StatusUpdateMinLevel } from "@prisma/client";
import {
  formatManilaDateTime,
  statusEmoji,
} from "@/lib/alerts/payload";
import {
  getTelegramRuntimeConfig,
  parseTelegramChatIds,
  sendTelegramMessage,
} from "@/lib/alerts/telegram";
import { prisma } from "@/lib/prisma";
import {
  deviceThresholds,
  statusForLevel,
  statusLabel,
  type LevelStatus,
} from "@/lib/thresholds";

const LEVEL_RANK: Record<LevelStatus | StatusUpdateMinLevel, number> = {
  NORMAL: 0,
  WARNING_1: 1,
  WARNING_2: 2,
  WARNING_3: 3,
  CRITICAL: 4,
};

/** Steady if |delta| < this many cm. */
export const STATUS_DELTA_STEADY_CM = 0.5;

export type LevelTrend = "rising" | "falling" | "steady";

export type StatusUpdateParams = {
  deviceName: string;
  status: LevelStatus;
  waterLevelCm: number;
  distanceCm: number;
  deltaCm: number;
  trend: LevelTrend;
  recordedAt: Date;
  location?: string | null;
};

function envFlagTrue(name: string, defaultValue = true): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return defaultValue;
  const v = raw.toLowerCase().trim();
  return v !== "0" && v !== "false" && v !== "no" && v !== "off";
}

/** Global kill-switch. Default true; set TELEGRAM_STATUS_UPDATES=false to disable. */
export function telegramStatusUpdatesGloballyEnabled(): boolean {
  return envFlagTrue("TELEGRAM_STATUS_UPDATES", true);
}

export function levelRank(status: LevelStatus | StatusUpdateMinLevel): number {
  return LEVEL_RANK[status] ?? 0;
}

/** True when current band is at or above the configured minimum. */
export function meetsStatusUpdateMinLevel(
  current: LevelStatus,
  minLevel: StatusUpdateMinLevel | LevelStatus,
): boolean {
  return levelRank(current) >= levelRank(minLevel);
}

/**
 * Whether the interval has elapsed since lastStatusUpdateAt.
 * null lastAt means never sent → due.
 */
export function isStatusUpdateIntervalDue(
  lastStatusUpdateAt: Date | null | undefined,
  intervalMinutes: number,
  now: Date = new Date(),
): boolean {
  const minutes = Math.max(1, Math.min(1440, intervalMinutes || 1));
  if (!lastStatusUpdateAt) return true;
  const elapsedMs = now.getTime() - lastStatusUpdateAt.getTime();
  return elapsedMs >= minutes * 60 * 1000;
}

export function classifyLevelTrend(deltaCm: number): LevelTrend {
  if (deltaCm >= STATUS_DELTA_STEADY_CM) return "rising";
  if (deltaCm <= -STATUS_DELTA_STEADY_CM) return "falling";
  return "steady";
}

export function trendArrow(trend: LevelTrend): string {
  switch (trend) {
    case "rising":
      return "⬆️";
    case "falling":
      return "⬇️";
    default:
      return "➡️";
  }
}

/** Compact label for status lines (W1 / Normal / Critical). */
export function statusUpdateLabel(status: LevelStatus): string {
  switch (status) {
    case "WARNING_1":
      return "W1";
    case "WARNING_2":
      return "W2";
    case "WARNING_3":
      return "W3";
    case "CRITICAL":
      return "Critical";
    default:
      return "Normal";
  }
}

/** Green circle for Normal in status updates (alerts still use ✅ for ALL_CLEAR). */
export function statusUpdateEmoji(status: LevelStatus): string {
  if (status === "NORMAL") return "🟢";
  return statusEmoji(status);
}

function formatDelta(deltaCm: number): string {
  const sign = deltaCm > 0 ? "+" : "";
  return `${sign}${deltaCm.toFixed(1)} cm`;
}

/** Compact Telegram status body (periodic updates only). */
export function buildTelegramStatusUpdate(params: StatusUpdateParams): string {
  const emoji = statusUpdateEmoji(params.status);
  const label = statusUpdateLabel(params.status);
  const full = statusLabel(params.status);
  const place = params.location ? ` (${params.location})` : "";
  const arrow = trendArrow(params.trend);
  const time = formatManilaDateTime(params.recordedAt);

  return [
    `${emoji} ${label} (${full}) — ${params.deviceName}${place}`,
    `Water: ${params.waterLevelCm.toFixed(1)} cm ${arrow} ${formatDelta(params.deltaCm)}`,
    `Distance: ${params.distanceCm.toFixed(1)} cm`,
    `Time: ${time}`,
  ].join("\n");
}

export function buildTelegramOfflineNotice(args: {
  deviceName: string;
  offlineMinutes: number;
  lastSeenAt: Date | null;
  location?: string | null;
  at?: Date;
}): string {
  const place = args.location ? ` (${args.location})` : "";
  const time = formatManilaDateTime(args.at ?? new Date());
  const last =
    args.lastSeenAt != null
      ? formatManilaDateTime(args.lastSeenAt)
      : "never";
  return [
    `⚫ Device offline — ${args.deviceName}${place}`,
    `No reading for ≥ ${args.offlineMinutes} min`,
    `Last seen: ${last}`,
    `Time: ${time}`,
  ].join("\n");
}

export function buildTelegramOnlineNotice(args: {
  deviceName: string;
  waterLevelCm: number;
  status: LevelStatus;
  location?: string | null;
  recordedAt: Date;
}): string {
  const place = args.location ? ` (${args.location})` : "";
  const time = formatManilaDateTime(args.recordedAt);
  return [
    `🟢 Device back online — ${args.deviceName}${place}`,
    `Water: ${args.waterLevelCm.toFixed(1)} cm (${statusUpdateLabel(args.status)})`,
    `Time: ${time}`,
  ].join("\n");
}

async function sendTelegramTextToAllChats(
  text: string,
  options?: { disableNotification?: boolean },
): Promise<number> {
  const cfg = getTelegramRuntimeConfig();
  const chatIds = cfg.chatIds.length > 0 ? cfg.chatIds : parseTelegramChatIds();
  if (chatIds.length === 0 && !cfg.dryRun) return 0;
  // Dry-run with no chat ids: still log once
  const targets = chatIds.length > 0 ? chatIds : cfg.dryRun ? ["dry-run"] : [];
  if (targets.length === 0) return 0;

  let sent = 0;
  for (const chatId of targets) {
    const result = await sendTelegramMessage(chatId, text, options);
    console.info(
      `[telegram:status] ${result.status} chat=${chatId} id=${result.providerMessageId ?? "-"}`,
    );
    if (result.status === "SENT" || result.status === "SKIPPED") sent += 1;
  }
  return sent;
}

/**
 * Atomically claim a status-update slot for this device (at most one per interval).
 * Returns true if this caller won the race and should send.
 */
export async function claimStatusUpdateSlot(
  device: Pick<
    Device,
    "id" | "statusUpdatesEnabled" | "statusUpdateIntervalMinutes" | "lastStatusUpdateAt"
  >,
  now: Date = new Date(),
): Promise<boolean> {
  if (!device.statusUpdatesEnabled) return false;
  if (!telegramStatusUpdatesGloballyEnabled()) return false;
  if (
    !isStatusUpdateIntervalDue(
      device.lastStatusUpdateAt,
      device.statusUpdateIntervalMinutes,
      now,
    )
  ) {
    return false;
  }

  const minutes = Math.max(
    1,
    Math.min(1440, device.statusUpdateIntervalMinutes || 1),
  );
  const cutoff = new Date(now.getTime() - minutes * 60 * 1000);

  const result = await prisma.device.updateMany({
    where: {
      id: device.id,
      statusUpdatesEnabled: true,
      OR: [
        { lastStatusUpdateAt: null },
        { lastStatusUpdateAt: { lte: cutoff } },
      ],
    },
    data: { lastStatusUpdateAt: now },
  });

  return result.count === 1;
}

async function priorLevelNearOneMinute(
  deviceId: string,
  recordedAt: Date,
  currentWaterLevelCm: number,
): Promise<{ priorCm: number; deltaCm: number; trend: LevelTrend }> {
  const windowStart = new Date(recordedAt.getTime() - 90_000);
  const windowEnd = new Date(recordedAt.getTime() - 30_000);

  const near = await prisma.reading.findFirst({
    where: {
      deviceId,
      recordedAt: { gte: windowStart, lte: windowEnd },
    },
    orderBy: { recordedAt: "desc" },
  });

  const prior =
    near ??
    (await prisma.reading.findFirst({
      where: {
        deviceId,
        recordedAt: { lt: recordedAt },
      },
      orderBy: { recordedAt: "desc" },
    }));

  const priorCm = prior?.waterLevelCm ?? currentWaterLevelCm;
  const deltaCm = currentWaterLevelCm - priorCm;
  return { priorCm, deltaCm, trend: classifyLevelTrend(deltaCm) };
}

/**
 * After a reading is stored: maybe send a periodic Telegram status update.
 * Never writes Alert rows; never SMS/WhatsApp.
 */
export async function maybeSendPeriodicStatusUpdate(
  device: Device,
  reading: {
    waterLevelCm: number;
    distanceCm: number;
    recordedAt: Date;
  },
): Promise<boolean> {
  if (!telegramStatusUpdatesGloballyEnabled()) return false;
  if (!device.statusUpdatesEnabled) return false;

  const status = statusForLevel(
    reading.waterLevelCm,
    deviceThresholds(device),
  );
  if (!meetsStatusUpdateMinLevel(status, device.statusUpdateMinLevel)) {
    return false;
  }

  const claimed = await claimStatusUpdateSlot(device, new Date());
  if (!claimed) return false;

  const { deltaCm, trend } = await priorLevelNearOneMinute(
    device.id,
    reading.recordedAt,
    reading.waterLevelCm,
  );

  const text = buildTelegramStatusUpdate({
    deviceName: device.name,
    status,
    waterLevelCm: reading.waterLevelCm,
    distanceCm: reading.distanceCm,
    deltaCm,
    trend,
    recordedAt: reading.recordedAt,
    location: device.location,
  });

  const silent = status === "NORMAL";
  await sendTelegramTextToAllChats(text, {
    disableNotification: silent,
  });
  return true;
}

/**
 * On ingest: if we previously notified offline, claim back-online and notify.
 */
export async function maybeSendBackOnlineNotice(
  device: Device,
  reading: { waterLevelCm: number; recordedAt: Date },
): Promise<boolean> {
  if (!device.offlineNotified) return false;
  if (!telegramStatusUpdatesGloballyEnabled()) {
    // Clear the flag even if Telegram status is globally off, so we don't
    // pile up stale offline state.
    await prisma.device.updateMany({
      where: { id: device.id, offlineNotified: true },
      data: { offlineNotified: false },
    });
    return false;
  }

  const claimed = await prisma.device.updateMany({
    where: { id: device.id, offlineNotified: true },
    data: { offlineNotified: false },
  });
  if (claimed.count !== 1) return false;

  const status = statusForLevel(
    reading.waterLevelCm,
    deviceThresholds(device),
  );
  const text = buildTelegramOnlineNotice({
    deviceName: device.name,
    waterLevelCm: reading.waterLevelCm,
    status,
    location: device.location,
    recordedAt: reading.recordedAt,
  });
  await sendTelegramTextToAllChats(text, { disableNotification: false });
  return true;
}

/**
 * Scan active devices and send one offline notice each when due.
 * Safe to call from dashboard poll / SSE (idempotent via offlineNotified).
 */
export async function checkAndNotifyOfflineDevices(): Promise<number> {
  if (!telegramStatusUpdatesGloballyEnabled()) return 0;

  const devices = await prisma.device.findMany({
    where: { active: true, offlineNotified: false },
  });
  if (devices.length === 0) return 0;

  let notified = 0;
  const now = Date.now();

  for (const device of devices) {
    const latest = await prisma.reading.findFirst({
      where: { deviceId: device.id },
      orderBy: { recordedAt: "desc" },
    });

    const offlineMs = device.offlineMinutes * 60 * 1000;
    const lastAt = latest?.recordedAt ?? null;
    const isOffline =
      lastAt == null
        ? false // never seen — don't spam offline until we've had a reading
        : now - lastAt.getTime() >= offlineMs;

    if (!isOffline) continue;

    const claimed = await prisma.device.updateMany({
      where: { id: device.id, offlineNotified: false },
      data: { offlineNotified: true },
    });
    if (claimed.count !== 1) continue;

    const text = buildTelegramOfflineNotice({
      deviceName: device.name,
      offlineMinutes: device.offlineMinutes,
      lastSeenAt: lastAt,
      location: device.location,
      at: new Date(now),
    });
    await sendTelegramTextToAllChats(text, { disableNotification: false });
    notified += 1;
  }

  return notified;
}
