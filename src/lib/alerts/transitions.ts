import {
  allClearEnabled,
} from "@/lib/alerts/channels";
import type { LevelStatus } from "@/lib/thresholds";
import type { ThresholdType } from "@prisma/client";

/**
 * Detect state transitions that should notify:
 * - rising into WARNING or CRITICAL
 * - escalating WARNING → CRITICAL
 * - optional ALL_CLEAR when returning to NORMAL
 */
export function detectAlertEvent(
  previous: LevelStatus,
  current: LevelStatus,
): ThresholdType | null {
  if (previous === current) return null;

  if (current === "CRITICAL" && previous !== "CRITICAL") return "CRITICAL";
  if (current === "WARNING" && previous === "NORMAL") return "WARNING";

  if (
    allClearEnabled() &&
    current === "NORMAL" &&
    (previous === "WARNING" || previous === "CRITICAL")
  ) {
    return "ALL_CLEAR";
  }

  return null;
}
