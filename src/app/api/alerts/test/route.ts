import {
  isSmsChannelEnabled,
  isTelegramChannelEnabled,
  isWhatsAppChannelEnabled,
} from "@/lib/alerts/channels";
import type { AlertMessageParams } from "@/lib/alerts/payload";
import { sendSemaphoreSms, toSemaphoreNumber } from "@/lib/alerts/semaphore";
import {
  getTelegramRuntimeConfig,
  parseTelegramChatIds,
  sendTelegramAlert,
} from "@/lib/alerts/telegram";
import { sendWhatsAppAlert } from "@/lib/alerts/whatsapp";
import { requireAdminSession } from "@/lib/auth";
import { handleRouteError, jsonError, jsonOk } from "@/lib/http";
import { isValidPhilippinePhone, normalizePhilippinePhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import { alertTestSchema } from "@/lib/validators";
import type { AlertChannel } from "@prisma/client";

type TestChannel = "telegram" | "sms" | "whatsapp";

type ChannelSendResult = {
  ok: boolean;
  status: "SENT" | "FAILED" | "SKIPPED";
  providerMessageId?: string;
  errorMessage?: string;
  dryRun?: boolean;
  payload: unknown;
};

type TestOk = {
  ok: boolean;
  channel: string;
  alertId: string;
  status: string;
  dryRun: boolean;
  providerMessageId?: string;
  errorMessage?: string;
  payload: unknown;
  sent?: number;
  results?: TestOk[];
};

/** Admin: send a test alert on one channel (respects dry-run). */
export async function POST(req: Request) {
  try {
    await requireAdminSession();
    const body = alertTestSchema.parse(await req.json().catch(() => ({})));
    const channel: TestChannel = body.channel ?? "whatsapp";

    if (channel === "telegram" && !isTelegramChannelEnabled()) {
      return jsonError("Telegram channel is not in ALERT_CHANNELS");
    }
    if (channel === "sms" && !isSmsChannelEnabled()) {
      return jsonError("SMS channel is not in ALERT_CHANNELS");
    }
    if (channel === "whatsapp" && !isWhatsAppChannelEnabled()) {
      return jsonError("WhatsApp channel is not in ALERT_CHANNELS");
    }

    const device = await prisma.device.findFirst({
      where: { active: true },
      orderBy: { createdAt: "asc" },
    });

    const warning2Cm = device?.warning2Cm ?? 250;
    const params: AlertMessageParams = {
      deviceName: device?.name ?? "Bantay Ilog test",
      waterLevelCm: warning2Cm,
      status: "WARNING_2",
      thresholdCm: warning2Cm,
      recordedAt: new Date(),
      location: device?.location ?? "Capiz / Roxas",
      distanceCm: device
        ? Math.max(0, device.mountingHeightCm - warning2Cm)
        : 150,
    };

    if (channel === "telegram") {
      const chatIds = parseTelegramChatIds();
      if (chatIds.length === 0) {
        if (!getTelegramRuntimeConfig().dryRun) {
          return jsonError(
            "No TELEGRAM_CHAT_IDS configured. Message the bot, then copy chat.id from getUpdates.",
          );
        }
        chatIds.push("(dry-run)");
      }
      const results: TestOk[] = [];
      for (const chatId of chatIds) {
        const result = await sendTelegramAlert(chatId, params);
        results.push(
          await persistTest({
            deviceId: device?.id,
            waterLevelCm: warning2Cm,
            recipient: chatId,
            channel: "TELEGRAM",
            result,
            message: "Check Telegram alert (Bantay Ilog)",
          }),
        );
      }
      const last = results[results.length - 1];
      return jsonOk({ ...last, sent: results.length, results });
    }

    if (channel === "sms") {
      const phone = await resolvePhone(body, true);
      if (!phone || !isValidPhilippinePhone(phone)) {
        return jsonError(
          "Provide a valid Philippine mobile (+639… / 09…) or add an SMS recipient first",
        );
      }
      const number = toSemaphoreNumber(phone);
      if (!number) {
        return jsonError(
          "Could not format number for Semaphore (09xx or 639xx)",
        );
      }
      const result = await sendSemaphoreSms(number, params);
      return jsonOk(
        await persistTest({
          deviceId: device?.id,
          waterLevelCm: warning2Cm,
          recipient: phone,
          channel: "SMS",
          result,
          message: "Check SMS alert (Bantay Ilog)",
        }),
      );
    }

    const phone = await resolvePhone(body, false);
    if (!phone || !isValidPhilippinePhone(phone)) {
      return jsonError(
        "Provide a valid Philippine WhatsApp number (+639…) or add a recipient first",
      );
    }
    const result = await sendWhatsAppAlert(phone, params);
    return jsonOk(
      await persistTest({
        deviceId: device?.id,
        waterLevelCm: warning2Cm,
        recipient: phone,
        channel: "WHATSAPP",
        result,
        message: "Check WhatsApp alert (Bantay Ilog)",
      }),
    );
  } catch (error) {
    return handleRouteError(error);
  }
}

async function persistTest(args: {
  deviceId?: string;
  waterLevelCm: number;
  recipient: string;
  channel: AlertChannel;
  result: ChannelSendResult;
  message: string;
}): Promise<TestOk> {
  const alert = await prisma.alert.create({
    data: {
      deviceId: args.deviceId,
      waterLevelCm: args.waterLevelCm,
      thresholdType: "WARNING_2",
      thresholdCm: args.waterLevelCm,
      recipientPhone: args.recipient,
      status: args.result.status,
      source: "SERVER",
      channel: args.channel,
      message: args.message,
      providerMessageId: args.result.providerMessageId,
      errorMessage: args.result.errorMessage,
      requestPayload: JSON.stringify(args.result.payload),
    },
  });
  return {
    ok: args.result.ok,
    channel: args.channel.toLowerCase(),
    alertId: alert.id,
    status: args.result.status,
    dryRun: args.result.dryRun ?? false,
    providerMessageId: args.result.providerMessageId,
    errorMessage: args.result.errorMessage,
    payload: args.result.payload,
  };
}

async function resolvePhone(
  body: { phoneNumber?: string; recipientId?: string },
  requireSms: boolean,
): Promise<string | null> {
  let phone = body.phoneNumber
    ? normalizePhilippinePhone(body.phoneNumber)
    : null;

  if (!phone && body.recipientId) {
    const recipient = await prisma.recipient.findUnique({
      where: { id: body.recipientId },
    });
    phone = recipient?.phoneNumber ?? null;
  }

  if (!phone) {
    const first = await prisma.recipient.findFirst({
      where: requireSms
        ? { active: true, smsEnabled: true }
        : { active: true, whatsappEnabled: true },
      orderBy: { createdAt: "asc" },
    });
    phone = first?.phoneNumber ?? null;
  }
  return phone;
}
