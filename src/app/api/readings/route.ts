import { dispatchThresholdAlerts } from "@/lib/alerts";
import {
  checkAndNotifyOfflineDevices,
  maybeSendBackOnlineNotice,
  maybeSendPeriodicStatusUpdate,
} from "@/lib/alerts/status-updates";
import { requireAdminSession } from "@/lib/auth";
import { authenticateDevice } from "@/lib/device-auth";
import { handleRouteError, jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { deviceOnlineStatus, readingStatus } from "@/lib/readings";
import { readingIngestSchema } from "@/lib/validators";
import { NextRequest } from "next/server";

function parseTimestamp(value: string | number | undefined): Date {
  if (value === undefined) return new Date();
  if (typeof value === "number") {
    return new Date(value < 1e12 ? value * 1000 : value);
  }
  return new Date(value);
}

/** Device ingest — tiny JSON payload for A7670C AT+HTTP / WiFi */
export async function POST(req: NextRequest) {
  try {
    const body = readingIngestSchema.parse(await req.json());
    const device = await authenticateDevice(req, body.deviceId);

    const recordedAt = parseTimestamp(body.timestamp);
    const reading = await prisma.reading.create({
      data: {
        deviceId: device.id,
        distanceCm: body.distanceCm,
        waterLevelCm: body.waterLevelCm,
        batteryV: body.batteryV,
        signalRssi: body.signalRssi,
        recordedAt,
      },
    });

    const dispatch = await dispatchThresholdAlerts(
      device,
      body.waterLevelCm,
      recordedAt,
    );

    // Connectivity + periodic Telegram status (never SMS/WhatsApp; not Alert rows)
    let statusUpdateSent = false;
    let backOnlineSent = false;
    try {
      backOnlineSent = await maybeSendBackOnlineNotice(device, {
        waterLevelCm: body.waterLevelCm,
        recordedAt,
      });
      statusUpdateSent = await maybeSendPeriodicStatusUpdate(device, {
        waterLevelCm: body.waterLevelCm,
        distanceCm: body.distanceCm,
        recordedAt,
      });
      // Opportunistic offline scan for other devices (dashboard may also poll)
      void checkAndNotifyOfflineDevices().catch((err) =>
        console.error("[telegram:status] offline scan error", err),
      );
    } catch (err) {
      console.error("[telegram:status] status update error", err);
    }

    return jsonOk(
      {
        ok: true,
        id: reading.id,
        status: readingStatus(reading, device),
        alertsCreated: dispatch.alertsCreated,
        alertEvent: dispatch.event,
        alertEvents: dispatch.events,
        previousStatus: dispatch.previousStatus,
        currentStatus: dispatch.currentStatus,
        statusUpdateSent,
        backOnlineSent,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}

/** Admin: latest reading + optional history */
export async function GET(req: NextRequest) {
  try {
    await requireAdminSession();
    const { searchParams } = req.nextUrl;
    const range = searchParams.get("range") ?? "24h";
    const devicePublicId = searchParams.get("deviceId");

    const device = await prisma.device.findFirst({
      where: devicePublicId
        ? { deviceId: devicePublicId, active: true }
        : { active: true },
      orderBy: { createdAt: "asc" },
    });

    if (!device) return jsonError("No device found", 404);

    const hours = range === "7d" ? 24 * 7 : 24;
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);

    const [latest, history] = await Promise.all([
      prisma.reading.findFirst({
        where: { deviceId: device.id },
        orderBy: { recordedAt: "desc" },
      }),
      prisma.reading.findMany({
        where: { deviceId: device.id, recordedAt: { gte: since } },
        orderBy: { recordedAt: "asc" },
        select: {
          id: true,
          waterLevelCm: true,
          distanceCm: true,
          batteryV: true,
          signalRssi: true,
          recordedAt: true,
        },
      }),
    ]);

    // Dashboard poll is a natural place to detect offline devices
    void checkAndNotifyOfflineDevices().catch((err) =>
      console.error("[telegram:status] offline scan error", err),
    );

    return jsonOk({
      device: {
        id: device.id,
        deviceId: device.deviceId,
        name: device.name,
        location: device.location,
        warning1Cm: device.warning1Cm,
        warning2Cm: device.warning2Cm,
        warning3Cm: device.warning3Cm,
        criticalCm: device.criticalCm,
        mountingHeightCm: device.mountingHeightCm,
        offlineMinutes: device.offlineMinutes,
        statusUpdatesEnabled: device.statusUpdatesEnabled,
        statusUpdateIntervalMinutes: device.statusUpdateIntervalMinutes,
        statusUpdateMinLevel: device.statusUpdateMinLevel,
      },
      latest: latest
        ? {
            ...latest,
            status: readingStatus(latest, device),
            recordedAt: latest.recordedAt.toISOString(),
          }
        : null,
      connectivity: deviceOnlineStatus(latest, device.offlineMinutes),
      history: history.map((r) => ({
        ...r,
        recordedAt: r.recordedAt.toISOString(),
      })),
      range,
      serverTime: new Date().toISOString(),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
