import { generateDeviceApiKey } from "@/lib/api-keys";
import { requireAdminSession } from "@/lib/auth";
import { handleRouteError, jsonError, jsonOk } from "@/lib/http";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: Params) {
  try {
    await requireAdminSession();
    const { id } = await params;
    const existing = await prisma.device.findUnique({ where: { id } });
    if (!existing) return jsonError("Device not found", 404);

    const key = generateDeviceApiKey();
    const device = await prisma.device.update({
      where: { id },
      data: {
        apiKeyHash: key.hash,
        apiKeyPrefix: key.prefix,
      },
    });

    return jsonOk({
      deviceId: device.deviceId,
      apiKeyPrefix: device.apiKeyPrefix,
      apiKey: key.rawKey,
      note: "Previous key is now invalid. Store the new key securely.",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
