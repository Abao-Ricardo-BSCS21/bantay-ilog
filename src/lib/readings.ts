import type { Device, Reading } from "@prisma/client";
import {
  deviceThresholds,
  statusForLevel,
  type LevelStatus,
} from "@/lib/thresholds";

export type DeviceStatusView = {
  online: boolean;
  lastSeenAt: string | null;
  offlineAfterMinutes: number;
};

export function deviceOnlineStatus(
  lastReading: Reading | null | undefined,
  offlineMinutes: number,
): DeviceStatusView {
  if (!lastReading) {
    return {
      online: false,
      lastSeenAt: null,
      offlineAfterMinutes: offlineMinutes,
    };
  }
  const ageMs = Date.now() - lastReading.recordedAt.getTime();
  const online = ageMs <= offlineMinutes * 60 * 1000;
  return {
    online,
    lastSeenAt: lastReading.recordedAt.toISOString(),
    offlineAfterMinutes: offlineMinutes,
  };
}

export function readingStatus(
  reading: Pick<Reading, "waterLevelCm">,
  device: Pick<
    Device,
    "warning1Cm" | "warning2Cm" | "warning3Cm" | "criticalCm"
  >,
): LevelStatus {
  return statusForLevel(reading.waterLevelCm, deviceThresholds(device));
}
