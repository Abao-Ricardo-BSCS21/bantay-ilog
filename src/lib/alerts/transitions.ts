import { allClearEnabled } from "@/lib/alerts/channels";
import type { LevelStatus } from "@/lib/thresholds";
import type { ThresholdType } from "@prisma/client";

const RANK: Record<LevelStatus, number> = {
  NORMAL: 0,
  NEAR_WARNING: 1,
  WARNING: 2,
  CRITICAL: 3,
};

const UPWARD: Record<Exclude<LevelStatus, "NORMAL">, ThresholdType> = {
  NEAR_WARNING: "NEAR_WARNING",
  WARNING: "WARNING",
  CRITICAL: "CRITICAL",
};

/**
 * Detect state transitions that should notify:
 * - any upward step (NORMAL→NEAR_WARNING, →WARNING, →CRITICAL)
 * - a jump straight to a higher level sends that higher level only
 * - optional ALL_CLEAR when returning to NORMAL
 * - downward steps that are not ALL_CLEAR do not notify
 */
export function detectAlertEvent(
  previous: LevelStatus,
  current: LevelStatus,
): ThresholdType | null {
  if (previous === current) return null;

  if (RANK[current] > RANK[previous] && current !== "NORMAL") {
    return UPWARD[current];
  }

  if (allClearEnabled() && current === "NORMAL" && RANK[previous] > 0) {
    return "ALL_CLEAR";
  }

  return null;
}
