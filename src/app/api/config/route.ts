import {
  isSmsChannelEnabled,
  isTelegramChannelEnabled,
  isWhatsAppChannelEnabled,
} from "@/lib/alerts/channels";
import { describeSmsConfig, deviceSmsIngestEnabled } from "@/lib/alerts/sms";
import { authenticateDevice } from "@/lib/device-auth";
import { handleRouteError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { effectiveNearWarningCm } from "@/lib/thresholds";
import { NextRequest } from "next/server";

/**
 * Device pulls thresholds. By default smsEnabled=false so the ESP32 only
 * posts readings; the server sends Telegram / Semaphore SMS on crossings.
 */
export async function GET(req: NextRequest) {
  try {
    const device = await authenticateDevice(req);
    const smsEnabled = deviceSmsIngestEnabled();

    const recipients = await prisma.recipient.findMany({
      where: { active: true },
      select: {
        phoneNumber: true,
        label: true,
        whatsappEnabled: true,
        smsEnabled: true,
      },
      orderBy: { createdAt: "asc" },
    });

    const smsRecipients = recipients
      .filter((r) => r.smsEnabled)
      .map((r) => r.phoneNumber);

    return jsonOk({
      deviceId: device.deviceId,
      mountingHeightCm: device.mountingHeightCm,
      nearWarningCm: effectiveNearWarningCm(
        device.warningCm,
        device.nearWarningCm,
      ),
      warningCm: device.warningCm,
      criticalCm: device.criticalCm,
      offlineMinutes: device.offlineMinutes,
      // Device modem SMS ingest only — server SMS is Semaphore
      smsEnabled,
      whatsappServerSide: isWhatsAppChannelEnabled(),
      telegramServerSide: isTelegramChannelEnabled(),
      smsServerSide: isSmsChannelEnabled(),
      recipients: smsEnabled ? smsRecipients : [],
      recipientDetails: recipients,
      sms: describeSmsConfig(),
      pollHintSec: 300,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
