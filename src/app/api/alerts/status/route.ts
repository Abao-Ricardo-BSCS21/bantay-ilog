import {
  enabledChannelList,
  isSmsChannelEnabled,
  isTelegramChannelEnabled,
  isWhatsAppChannelEnabled,
} from "@/lib/alerts/channels";
import { describeSemaphoreConfig } from "@/lib/alerts/semaphore";
import { describeSmsConfig, deviceSmsIngestEnabled } from "@/lib/alerts/sms";
import { describeTelegramConfig } from "@/lib/alerts/telegram";
import { describeWhatsAppConfig } from "@/lib/alerts/whatsapp";
import { requireAdminSession } from "@/lib/auth";
import { handleRouteError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

function withDisabled<T extends { status: string }>(
  enabled: boolean,
  info: T,
): T & { channelEnabled: boolean; status: string } {
  return {
    ...info,
    channelEnabled: enabled,
    status: enabled ? info.status : "disabled",
  };
}

/** Admin: configured channels without revealing secrets. */
export async function GET() {
  try {
    await requireAdminSession();
    const [smsRecipients, waRecipients] = await Promise.all([
      prisma.recipient.count({ where: { active: true, smsEnabled: true } }),
      prisma.recipient.count({
        where: { active: true, whatsappEnabled: true },
      }),
    ]);

    return jsonOk({
      channels: enabledChannelList(),
      telegram: withDisabled(
        isTelegramChannelEnabled(),
        describeTelegramConfig(),
      ),
      sms: {
        ...withDisabled(isSmsChannelEnabled(), describeSemaphoreConfig()),
        activeRecipientCount: smsRecipients,
        deviceIngest: deviceSmsIngestEnabled(),
        deviceIngestNote: describeSmsConfig().note,
      },
      whatsapp: {
        ...withDisabled(isWhatsAppChannelEnabled(), describeWhatsAppConfig()),
        activeRecipientCount: waRecipients,
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
