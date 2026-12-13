import { allClearEnabled } from "@/lib/alerts/channels";
import type { LevelStatus } from "@/lib/thresholds";
import type { ThresholdType } from "@prisma/client";

const RANK: Record<LevelStatus, number> = {
  NORMAL: 0,
  WARNING_1: 1,
  WARNING_2: 2,
  WARNING_3: 3,
  CRITICAL: 4,
};

const UPWARD: Record<Exclude<LevelStatus, "NORMAL">, ThresholdType> = {
  WARNING_1: "WARNING_1",
  WARNING_2: "WARNING_2",
  WARNING_3: "WARNING_3",
  CRITICAL: "CRITICAL",
};

/**
 * Detect state transitions that should notify:
 * - any upward step (NORMAL→W1→W2→W3→CRITICAL)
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
