import { generateDeviceApiKey } from "@/lib/api-keys";
import { requireAdminSession } from "@/lib/auth";
import { handleRouteError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { deviceOnlineStatus } from "@/lib/readings";
import { deviceCreateSchema } from "@/lib/validators";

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
          warningCm: d.warningCm,
          criticalCm: d.criticalCm,
          offlineMinutes: d.offlineMinutes,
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

    const device = await prisma.device.create({
      data: {
        deviceId: body.deviceId,
        name: body.name,
        location: body.location,
        apiKeyHash: key.hash,
        apiKeyPrefix: key.prefix,
        mountingHeightCm: body.mountingHeightCm ?? 400,
        warningCm: body.warningCm ?? 250,
        criticalCm: body.criticalCm ?? 320,
        offlineMinutes: body.offlineMinutes ?? 15,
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
