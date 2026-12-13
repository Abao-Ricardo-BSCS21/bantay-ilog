import type { Device, ThresholdType } from "@prisma/client";
import {
  alertCooldownMinutes,
  isSmsChannelEnabled,
  isWhatsAppChannelEnabled,
} from "@/lib/alerts/channels";
import { sendWhatsAppAlert } from "@/lib/alerts/whatsapp";
import type { WhatsAppAlertParams } from "@/lib/alerts/payload";
import { detectAlertEvent } from "@/lib/alerts/transitions";
import { prisma } from "@/lib/prisma";
import { statusForLevel, type LevelStatus } from "@/lib/thresholds";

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
  return waterLevelCm;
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
      channel: "WHATSAPP",
      createdAt: { gte: since },
      status: { in: ["SENT", "RECORDED", "SKIPPED"] },
    },
  });
  return Boolean(recent);
}

/**
 * After a reading is stored: compare prior status → new status, then
 * WhatsApp-notify enabled recipients on transitions (with cooldown).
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
    ? statusForLevel(prior.waterLevelCm, device.warningCm, device.criticalCm)
    : "NORMAL";
  const currentStatus = statusForLevel(
    waterLevelCm,
    device.warningCm,
    device.criticalCm,
  );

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

  let alertsCreated = 0;

  if (isWhatsAppChannelEnabled()) {
    alertsCreated += await sendWhatsAppToRecipients(
      device,
      waterLevelCm,
      event,
      recordedAt,
    );
  }

  // SMS is device-side by default; no server SMS send here.
  // Kept for channel bookkeeping if we later add Twilio.
  void isSmsChannelEnabled;

  return {
    previousStatus,
    currentStatus,
    event,
    alertsCreated,
  };
}

async function sendWhatsAppToRecipients(
  device: Device,
  waterLevelCm: number,
  event: ThresholdType,
  recordedAt: Date,
): Promise<number> {
  const recipients = await prisma.recipient.findMany({
    where: { active: true, whatsappEnabled: true },
  });
  if (recipients.length === 0) return 0;

  const thresholdCm = thresholdCmFor(event, device, waterLevelCm);
  const params: WhatsAppAlertParams = {
    deviceName: device.name,
    waterLevelCm,
    status: event,
    thresholdCm,
    recordedAt,
    location: device.location,
  };

  let count = 0;
  for (const recipient of recipients) {
    const result = await sendWhatsAppAlert(recipient.phoneNumber, params);
    await prisma.alert.create({
      data: {
        deviceId: device.id,
        waterLevelCm,
        thresholdType: event,
        thresholdCm,
        recipientPhone: recipient.phoneNumber,
        status: result.status,
        source: "SERVER",
        channel: "WHATSAPP",
        message: `${event}: ${waterLevelCm.toFixed(1)} cm`,
        providerMessageId: result.providerMessageId,
        errorMessage: result.errorMessage,
        requestPayload: JSON.stringify(result.payload),
      },
    });
    count += 1;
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
