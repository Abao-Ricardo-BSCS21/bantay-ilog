import { generateDeviceApiKey } from "@/lib/api-keys";
import { requireAdminSession } from "@/lib/auth";
import { handleRouteError, jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { deviceOnlineStatus } from "@/lib/readings";
import { deviceCreateSchema, resolvedThresholds } from "@/lib/validators";

export async function GET() {
  try {
    await requireAdminSession();
    const devices = await prisma.device.findMany({
      orderBy: { createdAt: "asc" },
      include: {
        readings: {
          orderBy: { recordedAt: "desc" },
          take: 1,
        },
      },
    });

    return jsonOk({
      devices: devices.map((d) => {
        const latest = d.readings[0] ?? null;
        return {
          id: d.id,
          deviceId: d.deviceId,
          name: d.name,
          location: d.location,
          apiKeyPrefix: d.apiKeyPrefix,
          mountingHeightCm: d.mountingHeightCm,
          warning1Cm: d.warning1Cm,
          warning2Cm: d.warning2Cm,
          warning3Cm: d.warning3Cm,
          criticalCm: d.criticalCm,
          offlineMinutes: d.offlineMinutes,
          statusUpdatesEnabled: d.statusUpdatesEnabled,
          statusUpdateIntervalMinutes: d.statusUpdateIntervalMinutes,
          statusUpdateMinLevel: d.statusUpdateMinLevel,
          active: d.active,
          createdAt: d.createdAt.toISOString(),
          connectivity: deviceOnlineStatus(latest, d.offlineMinutes),
          latestWaterLevelCm: latest?.waterLevelCm ?? null,
        };
      }),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(req: Request) {
  try {
    await requireAdminSession();
    const body = deviceCreateSchema.parse(await req.json());
    const key = generateDeviceApiKey();
    const thresholds = resolvedThresholds(body);
    if (thresholds.error) return jsonError(thresholds.error);

    const device = await prisma.device.create({
      data: {
        deviceId: body.deviceId,
        name: body.name,
        location: body.location,
        apiKeyHash: key.hash,
        apiKeyPrefix: key.prefix,
        mountingHeightCm: body.mountingHeightCm ?? 400,
        warning1Cm: thresholds.warning1Cm,
        warning2Cm: thresholds.warning2Cm,
        warning3Cm: thresholds.warning3Cm,
        criticalCm: thresholds.criticalCm,
        offlineMinutes: body.offlineMinutes ?? 15,
        statusUpdatesEnabled: body.statusUpdatesEnabled ?? true,
        statusUpdateIntervalMinutes: body.statusUpdateIntervalMinutes ?? 1,
        statusUpdateMinLevel: body.statusUpdateMinLevel ?? "NORMAL",
      },
    });

    return jsonOk(
      {
        device: {
          id: device.id,
          deviceId: device.deviceId,
          name: device.name,
          apiKeyPrefix: device.apiKeyPrefix,
        },
        apiKey: key.rawKey,
        note: "Store this API key now; it will not be shown again.",
      },
      { status: 201 },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
