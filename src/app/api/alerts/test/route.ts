import { requireAdminSession } from "@/lib/auth";
import { handleRouteError, jsonError, jsonOk } from "@/lib/http";
import { isValidPhilippinePhone, normalizePhilippinePhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import { sendWhatsAppAlert } from "@/lib/alerts/whatsapp";
import { z } from "zod";

const bodySchema = z.object({
  phoneNumber: z.string().min(10).max(20).optional(),
  recipientId: z.string().optional(),
});

/** Admin: send a test WhatsApp message (respects dry-run). */
export async function POST(req: Request) {
  try {
    await requireAdminSession();
    const body = bodySchema.parse(await req.json().catch(() => ({})));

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
        where: { active: true, whatsappEnabled: true },
        orderBy: { createdAt: "asc" },
      });
      phone = first?.phoneNumber ?? null;
    }

    if (!phone || !isValidPhilippinePhone(phone)) {
      return jsonError(
        "Provide a valid Philippine WhatsApp number (+639…) or add a recipient first",
      );
    }

    const device = await prisma.device.findFirst({
      where: { active: true },
      orderBy: { createdAt: "asc" },
    });

    const result = await sendWhatsAppAlert(phone, {
      deviceName: device?.name ?? "Bantay Ilog test",
      waterLevelCm: device ? device.warningCm : 250,
      status: "WARNING",
      thresholdCm: device?.warningCm ?? 250,
      recordedAt: new Date(),
      location: device?.location ?? "Capiz / Roxas",
    });

    const alert = await prisma.alert.create({
      data: {
        deviceId: device?.id,
        waterLevelCm: device?.warningCm ?? 250,
        thresholdType: "WARNING",
        thresholdCm: device?.warningCm ?? 250,
        recipientPhone: phone,
        status: result.status,
        source: "SERVER",
        channel: "WHATSAPP",
        message: "TEST WhatsApp alert",
        providerMessageId: result.providerMessageId,
        errorMessage: result.errorMessage,
        requestPayload: JSON.stringify(result.payload),
      },
    });

    return jsonOk({
      ok: result.ok,
      alertId: alert.id,
      status: result.status,
      dryRun: result.dryRun ?? false,
      providerMessageId: result.providerMessageId,
      errorMessage: result.errorMessage,
      payload: result.payload,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
