import { NextRequest } from "next/server";
import { hashApiKey } from "@/lib/api-keys";
import { prisma } from "@/lib/prisma";
import type { Device } from "@prisma/client";

export class DeviceAuthError extends Error {
  status = 401;
  constructor(message = "Invalid device key") {
    super(message);
    this.name = "DeviceAuthError";
  }
}

export async function authenticateDevice(
  req: NextRequest,
  expectedDeviceId?: string,
): Promise<Device> {
  const rawKey = req.headers.get("x-device-key");
  if (!rawKey) {
    throw new DeviceAuthError("Missing X-Device-Key header");
  }

  const device = await prisma.device.findFirst({
    where: {
      apiKeyHash: hashApiKey(rawKey),
      active: true,
      ...(expectedDeviceId ? { deviceId: expectedDeviceId } : {}),
    },
  });

  if (!device) {
    throw new DeviceAuthError("Invalid device key");
  }

  if (expectedDeviceId && device.deviceId !== expectedDeviceId) {
    throw new DeviceAuthError("Device ID does not match key");
  }

  return device;
}
