export type LevelStatus = "NORMAL" | "NEAR_WARNING" | "WARNING" | "CRITICAL";

export type ThresholdFields = {
  warningCm: number;
  criticalCm: number;
  nearWarningCm?: number | null;
};

/** 80% of warning when nearWarningCm is unset. */
export function effectiveNearWarningCm(
  warningCm: number,
  nearWarningCm?: number | null,
): number {
  if (nearWarningCm != null && Number.isFinite(nearWarningCm)) {
    return nearWarningCm;
  }
  return Math.round(warningCm * 0.8 * 10) / 10;
}

export function statusForLevel(
  waterLevelCm: number,
  warningCm: number,
  criticalCm: number,
  nearWarningCm?: number | null,
): LevelStatus {
  if (waterLevelCm >= criticalCm) return "CRITICAL";
  if (waterLevelCm >= warningCm) return "WARNING";
  const near = effectiveNearWarningCm(warningCm, nearWarningCm);
  if (waterLevelCm >= near) return "NEAR_WARNING";
  return "NORMAL";
}

export function statusColor(status: LevelStatus | "ALL_CLEAR"): string {
  switch (status) {
    case "CRITICAL":
      return "#c23b22";
    case "WARNING":
      return "#c9851a";
    case "NEAR_WARNING":
      return "#d4c84a";
    default:
      return "#1f7a5c";
  }
}

/** Human-readable label for dashboard / badges. */
export function statusLabel(status: string): string {
  switch (status) {
    case "NEAR_WARNING":
      return "Near warning";
    case "WARNING":
      return "Warning";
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
  nearWarningCm: number,
  warningCm: number,
  criticalCm: number,
): string | null {
  if (!(nearWarningCm < warningCm && warningCm < criticalCm)) {
    return "nearWarningCm must be less than warningCm, which must be less than criticalCm";
  }
  return null;
}

export function waterLevelFromDistance(
  distanceCm: number,
  mountingHeightCm: number,
): number {
  return Math.max(0, mountingHeightCm - distanceCm);
}
