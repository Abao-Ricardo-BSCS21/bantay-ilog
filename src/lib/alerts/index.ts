import type { AlertChannel, Device, ThresholdType } from "@prisma/client";
import {
  appDashboardUrl,
  isSmsChannelEnabled,
  isTelegramChannelEnabled,
  isWhatsAppChannelEnabled,
} from "@/lib/alerts/channels";
import type { AlertMessageParams } from "@/lib/alerts/payload";
import { sendSemaphoreSms, toSemaphoreNumber } from "@/lib/alerts/semaphore";
import { parseTelegramChatIds, sendTelegramAlert } from "@/lib/alerts/telegram";
import {
  detectAlertEvents,
  type AlertTransition,
} from "@/lib/alerts/transitions";
import { sendWhatsAppAlert } from "@/lib/alerts/whatsapp";
import { prisma } from "@/lib/prisma";
import {
  alertHysteresisCm,
  bandFloorCm,
  deviceThresholds,
  statusForLevelWithHysteresis,
  type LevelStatus,
} from "@/lib/thresholds";

export { detectAlertEvent, detectAlertEvents } from "@/lib/alerts/transitions";

export type ThresholdDispatchResult = {
  previousStatus: LevelStatus;
  currentStatus: LevelStatus;
  /** Last event type, or null if none */
  event: ThresholdType | null;
  /** All threshold types fired for this reading (ascending for jumps) */
  events: ThresholdType[];
  alertsCreated: number;
};

function thresholdCmForLevel(
  level: LevelStatus,
  device: Device,
  waterLevelCm: number,
): number {
  const fields = deviceThresholds(device);
  if (level === "NORMAL") return waterLevelCm;
  return bandFloorCm(level, fields);
}

function deviceStatus(
  device: Device,
  waterLevelCm: number,
  previous?: LevelStatus | null,
): LevelStatus {
  return statusForLevelWithHysteresis(
    waterLevelCm,
    deviceThresholds(device),
    previous,
    alertHysteresisCm(),
  );
}

function buildParams(
  device: Device,
  waterLevelCm: number,
  transition: AlertTransition,
  recordedAt: Date,
): AlertMessageParams {
  const thresholdCm = thresholdCmForLevel(
    transition.level,
    device,
    waterLevelCm,
  );
  const distanceCm = Math.max(0, device.mountingHeightCm - waterLevelCm);
  return {
    deviceName: device.name,
    waterLevelCm,
    status: transition.level === "NORMAL" ? "ALL_CLEAR" : transition.level,
    thresholdCm,
    recordedAt,
    location: device.location,
    distanceCm,
    dashboardUrl: appDashboardUrl(),
    direction: transition.direction,
  };
}

function historyMessage(
  transition: AlertTransition,
  waterLevelCm: number,
): string {
  if (transition.direction === "clear") {
    return `ALL_CLEAR: ${waterLevelCm.toFixed(1)} cm`;
  }
  if (transition.direction === "down") {
    return `LEVEL_DOWN→${transition.level}: ${waterLevelCm.toFixed(1)} cm`;
  }
  return `${transition.thresholdType}: ${waterLevelCm.toFixed(1)} cm`;
}

async function recordDelivery(args: {
  deviceId: string;
  waterLevelCm: number;
  event: ThresholdType;
  thresholdCm: number;
  recipient: string;
  channel: AlertChannel;
  result: {
    status: "SENT" | "FAILED" | "SKIPPED";
    providerMessageId?: string;
    errorMessage?: string;
    payload: unknown;
  };
  message: string;
}) {
  await prisma.alert.create({
    data: {
      deviceId: args.deviceId,
      waterLevelCm: args.waterLevelCm,
      thresholdType: args.event,
      thresholdCm: args.thresholdCm,
      recipientPhone: args.recipient,
      status: args.result.status,
      source: "SERVER",
      channel: args.channel,
      message: args.message.slice(0, 320),
      providerMessageId: args.result.providerMessageId,
      errorMessage: args.result.errorMessage,
      requestPayload: JSON.stringify(args.result.payload),
    },
  });
}

/**
 * After a reading is stored: compare prior status → new status, then
 * notify enabled channels on every level change (no cooldown).
 * Upward jumps send one alert per crossed level (ascending).
 * Downward sends one LEVEL_DOWN (or ALL_CLEAR to NORMAL).
 * A failure in one channel does not block the others.
 */
export async function dispatchThresholdAlerts(
  device: Device,
  waterLevelCm: number,
  recordedAt: Date = new Date(),
): Promise<ThresholdDispatchResult> {
  const prior = await prisma.reading.findFirst({
    where: {
      deviceId: device.id,
      recordedAt: { lt: recordedAt },
    },
    orderBy: { recordedAt: "desc" },
  });

  const previousStatus = prior
    ? deviceStatus(device, prior.waterLevelCm)
    : "NORMAL";
  const currentStatus = deviceStatus(device, waterLevelCm, previousStatus);

  const transitions = detectAlertEvents(previousStatus, currentStatus);
  if (transitions.length === 0) {
    return {
      previousStatus,
      currentStatus,
      event: null,
      events: [],
      alertsCreated: 0,
    };
  }

  let alertsCreated = 0;
  // Sequential so multi-step upward messages arrive in order
  for (const transition of transitions) {
    const params = buildParams(device, waterLevelCm, transition, recordedAt);
    const message = historyMessage(transition, waterLevelCm);
    const tasks: Array<Promise<number>> = [];

    if (isTelegramChannelEnabled()) {
      tasks.push(
        sendTelegramToChats(
          device,
          waterLevelCm,
          transition.thresholdType,
          params,
          message,
        ).catch((err) => {
          console.error("[alerts] telegram channel error", err);
          return 0;
        }),
      );
    }
    if (isSmsChannelEnabled()) {
      tasks.push(
        sendSmsToRecipients(
          device,
          waterLevelCm,
          transition.thresholdType,
          params,
          message,
        ).catch((err) => {
          console.error("[alerts] sms channel error", err);
          return 0;
        }),
      );
    }
    if (isWhatsAppChannelEnabled()) {
      tasks.push(
        sendWhatsAppToRecipients(
          device,
          waterLevelCm,
          transition.thresholdType,
          params,
          message,
        ).catch((err) => {
          console.error("[alerts] whatsapp channel error", err);
          return 0;
        }),
      );
    }

    const counts = await Promise.all(tasks);
    alertsCreated += counts.reduce((sum, n) => sum + n, 0);
  }

  const eventTypes = transitions.map((t) => t.thresholdType);
  return {
    previousStatus,
    currentStatus,
    event: eventTypes[eventTypes.length - 1] ?? null,
    events: eventTypes,
    alertsCreated,
  };
}

async function sendTelegramToChats(
  device: Device,
  waterLevelCm: number,
  event: ThresholdType,
  params: AlertMessageParams,
  message: string,
): Promise<number> {
  const chatIds = parseTelegramChatIds();
  if (chatIds.length === 0) return 0;

  let count = 0;
  for (const chatId of chatIds) {
    try {
      const result = await sendTelegramAlert(chatId, params);
      await recordDelivery({
        deviceId: device.id,
        waterLevelCm,
        event,
        thresholdCm: params.thresholdCm,
        recipient: chatId,
        channel: "TELEGRAM",
        result,
        message,
      });
      count += 1;
    } catch (err) {
      console.error("[alerts] telegram recipient error", chatId, err);
    }
  }
  return count;
}

async function sendSmsToRecipients(
  device: Device,
  waterLevelCm: number,
  event: ThresholdType,
  params: AlertMessageParams,
  message: string,
): Promise<number> {
  const recipients = await prisma.recipient.findMany({
    where: { active: true, smsEnabled: true },
  });
  if (recipients.length === 0) return 0;

  let count = 0;
  for (const recipient of recipients) {
    try {
      const number = toSemaphoreNumber(recipient.phoneNumber);
      if (!number) {
        await recordDelivery({
          deviceId: device.id,
          waterLevelCm,
          event,
          thresholdCm: params.thresholdCm,
          recipient: recipient.phoneNumber,
          channel: "SMS",
          result: {
            status: "SKIPPED",
            errorMessage: "Invalid Philippine mobile number for Semaphore",
            payload: { phoneNumber: recipient.phoneNumber },
          },
          message,
        });
        count += 1;
        continue;
      }
      const result = await sendSemaphoreSms(number, params);
      await recordDelivery({
        deviceId: device.id,
        waterLevelCm,
        event,
        thresholdCm: params.thresholdCm,
        recipient: recipient.phoneNumber,
        channel: "SMS",
        result,
        message,
      });
      count += 1;
    } catch (err) {
      console.error("[alerts] sms recipient error", recipient.phoneNumber, err);
    }
  }
  return count;
}

async function sendWhatsAppToRecipients(
  device: Device,
  waterLevelCm: number,
  event: ThresholdType,
  params: AlertMessageParams,
  message: string,
): Promise<number> {
  const recipients = await prisma.recipient.findMany({
    where: { active: true, whatsappEnabled: true },
  });
  if (recipients.length === 0) return 0;

  let count = 0;
  for (const recipient of recipients) {
    try {
      const result = await sendWhatsAppAlert(recipient.phoneNumber, params);
      await recordDelivery({
        deviceId: device.id,
        waterLevelCm,
        event,
        thresholdCm: params.thresholdCm,
        recipient: recipient.phoneNumber,
        channel: "WHATSAPP",
        result,
        message,
      });
      count += 1;
    } catch (err) {
      console.error(
        "[alerts] whatsapp recipient error",
        recipient.phoneNumber,
        err,
      );
    }
  }
  return count;
}

/** @deprecated Use dispatchThresholdAlerts — kept as a thin alias for older imports */
export async function recordThresholdAlerts(
  device: Device,
  waterLevelCm: number,
): Promise<number> {
  const result = await dispatchThresholdAlerts(device, waterLevelCm);
  return result.alertsCreated;
}

