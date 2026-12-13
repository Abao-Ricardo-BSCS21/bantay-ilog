import type { AlertChannel, Device, ThresholdType } from "@prisma/client";
import {
  alertCooldownMinutes,
  appDashboardUrl,
  isSmsChannelEnabled,
  isTelegramChannelEnabled,
  isWhatsAppChannelEnabled,
} from "@/lib/alerts/channels";
import type { AlertMessageParams } from "@/lib/alerts/payload";
import { sendSemaphoreSms, toSemaphoreNumber } from "@/lib/alerts/semaphore";
import { parseTelegramChatIds, sendTelegramAlert } from "@/lib/alerts/telegram";
import { detectAlertEvent } from "@/lib/alerts/transitions";
import { sendWhatsAppAlert } from "@/lib/alerts/whatsapp";
import { prisma } from "@/lib/prisma";
import {
  effectiveNearWarningCm,
  statusForLevel,
  type LevelStatus,
} from "@/lib/thresholds";

export { detectAlertEvent } from "@/lib/alerts/transitions";

export type ThresholdDispatchResult = {
  previousStatus: LevelStatus;
  currentStatus: LevelStatus;
  event: ThresholdType | null;
  alertsCreated: number;
};

function thresholdCmFor(
  event: ThresholdType,
  device: Device,
  waterLevelCm: number,
): number {
  if (event === "CRITICAL") return device.criticalCm;
  if (event === "WARNING") return device.warningCm;
  if (event === "NEAR_WARNING") {
    return effectiveNearWarningCm(device.warningCm, device.nearWarningCm);
  }
  return waterLevelCm;
}

function deviceStatus(device: Device, waterLevelCm: number): LevelStatus {
  return statusForLevel(
    waterLevelCm,
    device.warningCm,
    device.criticalCm,
    device.nearWarningCm,
  );
}

function buildParams(
  device: Device,
  waterLevelCm: number,
  event: ThresholdType,
  recordedAt: Date,
): AlertMessageParams {
  const thresholdCm = thresholdCmFor(event, device, waterLevelCm);
  const distanceCm = Math.max(0, device.mountingHeightCm - waterLevelCm);
  return {
    deviceName: device.name,
    waterLevelCm,
    status: event,
    thresholdCm,
    recordedAt,
    location: device.location,
    distanceCm,
    dashboardUrl: appDashboardUrl(),
  };
}

async function recentlyNotified(
  deviceId: string,
  thresholdType: ThresholdType,
): Promise<boolean> {
  const since = new Date(Date.now() - alertCooldownMinutes() * 60 * 1000);
  const recent = await prisma.alert.findFirst({
    where: {
      deviceId,
      thresholdType,
      source: "SERVER",
      createdAt: { gte: since },
      status: { in: ["SENT", "RECORDED", "SKIPPED"] },
    },
  });
  return Boolean(recent);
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
 * notify enabled channels on upward transitions (with per-device+level cooldown).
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
  const currentStatus = deviceStatus(device, waterLevelCm);

  const event = detectAlertEvent(previousStatus, currentStatus);
  if (!event) {
    return {
      previousStatus,
      currentStatus,
      event: null,
      alertsCreated: 0,
    };
  }

  if (await recentlyNotified(device.id, event)) {
    return {
      previousStatus,
      currentStatus,
      event,
      alertsCreated: 0,
    };
  }

  const params = buildParams(device, waterLevelCm, event, recordedAt);
  const tasks: Array<Promise<number>> = [];

  if (isTelegramChannelEnabled()) {
    tasks.push(
      sendTelegramToChats(device, waterLevelCm, event, params).catch((err) => {
        console.error("[alerts] telegram channel error", err);
        return 0;
      }),
    );
  }
  if (isSmsChannelEnabled()) {
    tasks.push(
      sendSmsToRecipients(device, waterLevelCm, event, params).catch((err) => {
        console.error("[alerts] sms channel error", err);
        return 0;
      }),
    );
  }
  if (isWhatsAppChannelEnabled()) {
    tasks.push(
      sendWhatsAppToRecipients(device, waterLevelCm, event, params).catch(
        (err) => {
          console.error("[alerts] whatsapp channel error", err);
          return 0;
        },
      ),
    );
  }

  const counts = await Promise.all(tasks);
  const alertsCreated = counts.reduce((sum, n) => sum + n, 0);

  return {
    previousStatus,
    currentStatus,
    event,
    alertsCreated,
  };
}

async function sendTelegramToChats(
  device: Device,
  waterLevelCm: number,
  event: ThresholdType,
  params: AlertMessageParams,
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
        message: `${event}: ${waterLevelCm.toFixed(1)} cm`,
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
          message: `${event}: ${waterLevelCm.toFixed(1)} cm`,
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
        message: `${event}: ${waterLevelCm.toFixed(1)} cm`,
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
        message: `${event}: ${waterLevelCm.toFixed(1)} cm`,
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
