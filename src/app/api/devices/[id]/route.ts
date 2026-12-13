import { requireAdminSession } from "@/lib/auth";
import { handleRouteError, jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { deviceUpdateSchema, resolvedThresholds } from "@/lib/validators";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  try {
    await requireAdminSession();
    const { id } = await params;
    const body = deviceUpdateSchema.parse(await req.json());

    const existing = await prisma.device.findUnique({ where: { id } });
    if (!existing) return jsonError("Device not found", 404);

    const thresholds = resolvedThresholds(body, existing);
    if (thresholds.error) return jsonError(thresholds.error);

    const device = await prisma.device.update({
      where: { id },
      data: body,
    });

    return jsonOk({
      device: {
        id: device.id,
        deviceId: device.deviceId,
        name: device.name,
        location: device.location,
        mountingHeightCm: device.mountingHeightCm,
        warning1Cm: device.warning1Cm,
        warning2Cm: device.warning2Cm,
        warning3Cm: device.warning3Cm,
        criticalCm: device.criticalCm,
        offlineMinutes: device.offlineMinutes,
        statusUpdatesEnabled: device.statusUpdatesEnabled,
        statusUpdateIntervalMinutes: device.statusUpdateIntervalMinutes,
        statusUpdateMinLevel: device.statusUpdateMinLevel,
        active: device.active,
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  try {
    await requireAdminSession();
    const { id } = await params;
    await prisma.device.delete({ where: { id } });
    return jsonOk({ ok: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
