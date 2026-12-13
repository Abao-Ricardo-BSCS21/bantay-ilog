import { smsAlertsEnabled } from "@/lib/alerts/sms";
import { requireAdminSession } from "@/lib/auth";
import { authenticateDevice } from "@/lib/device-auth";
import { handleRouteError, jsonOk } from "@/lib/http";
import { normalizePhilippinePhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import { alertIngestSchema } from "@/lib/validators";
import { NextRequest } from "next/server";

/**
 * Device-reported SMS send results (LEGACY).
 * Enabled only when ALERT_CHANNELS includes "sms". Otherwise acknowledged
 * and ignored so firmware upgrades can be gradual.
 */
export async function POST(req: NextRequest) {
  try {
    const body = alertIngestSchema.parse(await req.json());
    const device = await authenticateDevice(req, body.deviceId);

    if (!smsAlertsEnabled()) {
      return jsonOk({
        ok: true,
        ignored: true,
        reason:
          "Device SMS ingest disabled (set DEVICE_SMS_INGEST=true to record modem SMS). ESP32 should only POST /api/readings; server sends Telegram / Semaphore SMS.",
        smsEnabled: false,
      });
    }

    const phone =
      normalizePhilippinePhone(body.recipientPhone) ?? body.recipientPhone;

    const alert = await prisma.alert.create({
      data: {
        deviceId: device.id,
        waterLevelCm: body.waterLevelCm,
        thresholdType: body.thresholdType,
        thresholdCm: body.thresholdCm,
        recipientPhone: phone,
        status: body.status,
        source: "DEVICE",
        channel: "SMS",
        message: body.message,
        createdAt: body.timestamp
          ? new Date(
              typeof body.timestamp === "number"
                ? body.timestamp < 1e12
                  ? body.timestamp * 1000
                  : body.timestamp
                : body.timestamp,
            )
          : undefined,
      },
    });

    return jsonOk({ ok: true, id: alert.id, channel: "SMS" }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}

/** Admin alert history */
export async function GET(req: NextRequest) {
  try {
    await requireAdminSession();
    const limit = Math.min(
      Number(req.nextUrl.searchParams.get("limit") ?? 100),
      500,
    );

    const alerts = await prisma.alert.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        device: { select: { deviceId: true, name: true } },
      },
    });

    return jsonOk({
      alerts: alerts.map((a) => ({
        id: a.id,
        deviceId: a.device?.deviceId ?? null,
        deviceName: a.device?.name ?? null,
        waterLevelCm: a.waterLevelCm,
        thresholdType: a.thresholdType,
        thresholdCm: a.thresholdCm,
        recipientPhone: a.recipientPhone,
        status: a.status,
        source: a.source,
        channel: a.channel,
        message: a.message,
        providerMessageId: a.providerMessageId,
        errorMessage: a.errorMessage,
        requestPayload: a.requestPayload,
        createdAt: a.createdAt.toISOString(),
      })),
      smsEnabled: smsAlertsEnabled(),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
