export type LevelStatus = "NORMAL" | "WARNING" | "CRITICAL";

export function statusForLevel(
  waterLevelCm: number,
  warningCm: number,
  criticalCm: number,
): LevelStatus {
  if (waterLevelCm >= criticalCm) return "CRITICAL";
  if (waterLevelCm >= warningCm) return "WARNING";
  return "NORMAL";
}

export function statusColor(status: LevelStatus): string {
  switch (status) {
    case "CRITICAL":
      return "#c23b22";
    case "WARNING":
      return "#c9851a";
    default:
      return "#1f7a5c";
  }
}

export function waterLevelFromDistance(
  distanceCm: number,
  mountingHeightCm: number,
): number {
  return Math.max(0, mountingHeightCm - distanceCm);
}
