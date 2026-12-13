import { isSmsChannelEnabled, isWhatsAppChannelEnabled } from "@/lib/alerts/channels";
import { describeSmsConfig } from "@/lib/alerts/sms";
import { authenticateDevice } from "@/lib/device-auth";
import { handleRouteError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { NextRequest } from "next/server";

/**
 * Device pulls thresholds. By default smsEnabled=false so the ESP32 only
 * posts readings; the server sends WhatsApp on threshold crossings.
 */
export async function GET(req: NextRequest) {
  try {
    const device = await authenticateDevice(req);
    const smsEnabled = isSmsChannelEnabled();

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
      warningCm: device.warningCm,
      criticalCm: device.criticalCm,
      offlineMinutes: device.offlineMinutes,
      // Prefer server WhatsApp — device should not send SMS unless enabled
      smsEnabled,
      whatsappServerSide: isWhatsAppChannelEnabled(),
      recipients: smsEnabled ? smsRecipients : [],
      recipientDetails: recipients,
      sms: describeSmsConfig(),
      pollHintSec: 300,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
