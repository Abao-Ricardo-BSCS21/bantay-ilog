import { allClearEnabled } from "@/lib/alerts/channels";
import type { LevelStatus } from "@/lib/thresholds";
import type { ThresholdType } from "@prisma/client";

export const LEVEL_ORDER: LevelStatus[] = [
  "NORMAL",
  "WARNING_1",
  "WARNING_2",
  "WARNING_3",
  "CRITICAL",
];

export const LEVEL_RANK: Record<LevelStatus, number> = {
  NORMAL: 0,
  WARNING_1: 1,
  WARNING_2: 2,
  WARNING_3: 3,
  CRITICAL: 4,
};

const UPWARD_TYPE: Record<Exclude<LevelStatus, "NORMAL">, ThresholdType> = {
  WARNING_1: "WARNING_1",
  WARNING_2: "WARNING_2",
  WARNING_3: "WARNING_3",
  CRITICAL: "CRITICAL",
};

/**
 * One notify step produced by a level change.
 * - Upward jump: one entry per level crossed (ascending).
 * - Downward (not to NORMAL): single LEVEL_DOWN naming the destination band.
 * - Down to NORMAL: optional ALL_CLEAR.
 */
export type AlertTransition = {
  /** Value stored on Alert.thresholdType */
  thresholdType: ThresholdType;
  /** Band this message is about (destination for down / crossed level for up) */
  level: LevelStatus;
  direction: "up" | "down" | "clear";
};

/**
 * Detect all notifications for a previous → current level change.
 * No cooldown — every level change produces events (subject to ALL_CLEAR flag).
 */
export function detectAlertEvents(
  previous: LevelStatus,
  current: LevelStatus,
): AlertTransition[] {
  if (previous === current) return [];

  const prevRank = LEVEL_RANK[previous];
  const currRank = LEVEL_RANK[current];

  if (currRank > prevRank) {
    const events: AlertTransition[] = [];
    for (let rank = prevRank + 1; rank <= currRank; rank++) {
      const level = LEVEL_ORDER[rank]!;
      if (level === "NORMAL") continue;
      events.push({
        thresholdType: UPWARD_TYPE[level],
        level,
        direction: "up",
      });
    }
    return events;
  }

  // Downward
  if (current === "NORMAL") {
    if (!allClearEnabled()) return [];
    return [
      {
        thresholdType: "ALL_CLEAR",
        level: "NORMAL",
        direction: "clear",
      },
    ];
  }

  // One clear message naming the new (lower) level
  return [
    {
      thresholdType: "LEVEL_DOWN",
      level: current,
      direction: "down",
    },
  ];
}

/**
 * @deprecated Prefer detectAlertEvents — returns only the last upward /
 * ALL_CLEAR event for older call sites.
 */
export function detectAlertEvent(
  previous: LevelStatus,
  current: LevelStatus,
): ThresholdType | null {
  const events = detectAlertEvents(previous, current);
  if (events.length === 0) return null;
  return events[events.length - 1]!.thresholdType;
}
