export type LevelStatus =
  | "NORMAL"
  | "WARNING_1"
  | "WARNING_2"
  | "WARNING_3"
  | "CRITICAL";

export type ThresholdFields = {
  warning1Cm: number;
  warning2Cm: number;
  warning3Cm: number;
  criticalCm: number;
};

/** Defaults used when creating a device (aligned with migration backfill). */
export const DEFAULT_THRESHOLDS: ThresholdFields = {
  warning1Cm: 200,
  warning2Cm: 250,
  warning3Cm: 285,
  criticalCm: 320,
};

/**
 * Derive leveled thresholds from a legacy warningCm / criticalCm pair.
 * warning1 = 80% of warning, warning2 = warning, warning3 = midpoint.
 */
export function deriveThresholdsFromLegacy(
  warningCm: number,
  criticalCm: number,
): ThresholdFields {
  return {
    warning1Cm: Math.round(warningCm * 0.8 * 10) / 10,
    warning2Cm: warningCm,
    warning3Cm: Math.round(((warningCm + criticalCm) / 2) * 10) / 10,
    criticalCm,
  };
}

export function statusForLevel(
  waterLevelCm: number,
  thresholds: ThresholdFields,
): LevelStatus {
  if (waterLevelCm >= thresholds.criticalCm) return "CRITICAL";
  if (waterLevelCm >= thresholds.warning3Cm) return "WARNING_3";
  if (waterLevelCm >= thresholds.warning2Cm) return "WARNING_2";
  if (waterLevelCm >= thresholds.warning1Cm) return "WARNING_1";
  return "NORMAL";
}

export function statusColor(status: LevelStatus | "ALL_CLEAR"): string {
  switch (status) {
    case "CRITICAL":
      return "#c23b22";
    case "WARNING_3":
      return "#e07830";
    case "WARNING_2":
      return "#c9851a";
    case "WARNING_1":
      return "#d4c84a";
    default:
      return "#1f7a5c";
  }
}

/** Human-readable label for dashboard / badges. */
export function statusLabel(status: string): string {
  switch (status) {
    case "WARNING_1":
      return "Warning Level 1";
    case "WARNING_2":
      return "Warning Level 2";
    case "WARNING_3":
      return "Warning Level 3";
    case "CRITICAL":
      return "Critical";
    case "ALL_CLEAR":
      return "All clear";
    case "NORMAL":
      return "Normal";
    case "ONLINE":
      return "Online";
    case "OFFLINE":
      return "Offline";
    default:
      return status;
  }
}

export function validateThresholdOrder(
  warning1Cm: number,
  warning2Cm: number,
  warning3Cm: number,
  criticalCm: number,
): string | null {
  if (
    !(
      warning1Cm < warning2Cm &&
      warning2Cm < warning3Cm &&
      warning3Cm < criticalCm
    )
  ) {
    return "warning1Cm < warning2Cm < warning3Cm < criticalCm is required";
  }
  return null;
}

export function waterLevelFromDistance(
  distanceCm: number,
  mountingHeightCm: number,
): number {
  return Math.max(0, mountingHeightCm - distanceCm);
}

export function deviceThresholds(
  device: ThresholdFields,
): ThresholdFields {
  return {
    warning1Cm: device.warning1Cm,
    warning2Cm: device.warning2Cm,
    warning3Cm: device.warning3Cm,
    criticalCm: device.criticalCm,
  };
}
