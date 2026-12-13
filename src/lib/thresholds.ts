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

const LEVEL_RANK: Record<LevelStatus, number> = {
  NORMAL: 0,
  WARNING_1: 1,
  WARNING_2: 2,
  WARNING_3: 3,
  CRITICAL: 4,
};

/** Lower edge (cm) of a band — used for downward hysteresis. */
export function bandFloorCm(
  level: LevelStatus,
  thresholds: ThresholdFields,
): number {
  switch (level) {
    case "CRITICAL":
      return thresholds.criticalCm;
    case "WARNING_3":
      return thresholds.warning3Cm;
    case "WARNING_2":
      return thresholds.warning2Cm;
    case "WARNING_1":
      return thresholds.warning1Cm;
    default:
      return 0;
  }
}

/**
 * Optional boundary hysteresis (ALERT_HYSTERESIS_CM, default 0 = off).
 * When leaving a higher band downward, water must fall below
 * (band floor − hysteresis) before the level drops. Upward crossings
 * use the normal thresholds immediately.
 */
export function statusForLevelWithHysteresis(
  waterLevelCm: number,
  thresholds: ThresholdFields,
  previous: LevelStatus | null | undefined,
  hysteresisCm = 0,
): LevelStatus {
  const raw = statusForLevel(waterLevelCm, thresholds);
  if (!previous || hysteresisCm <= 0 || raw === previous) return raw;

  const prevRank = LEVEL_RANK[previous];
  const rawRank = LEVEL_RANK[raw];

  // Upward: accept immediately
  if (rawRank > prevRank) return raw;

  // Downward: stay at previous until below previous floor − hysteresis
  const floor = bandFloorCm(previous, thresholds);
  if (waterLevelCm >= floor - hysteresisCm) return previous;
  return raw;
}

/** Read ALERT_HYSTERESIS_CM (cm). Default 0 = disabled. */
export function alertHysteresisCm(
  raw: string | undefined = process.env.ALERT_HYSTERESIS_CM,
): number {
  const n = Number(raw ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function statusColor(
  status: LevelStatus | "ALL_CLEAR" | "LEVEL_DOWN",
): string {
  switch (status) {
    case "CRITICAL":
      return "#c23b22";
    case "WARNING_3":
      return "#e07830";
    case "WARNING_2":
      return "#c9851a";
    case "WARNING_1":
      return "#d4c84a";
    case "LEVEL_DOWN":
      return "#4eb6d4";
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
    case "LEVEL_DOWN":
      return "Level down";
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
