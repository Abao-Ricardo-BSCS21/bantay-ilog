import { statusLabel, type LevelStatus } from "@/lib/thresholds";

type BadgeStatus =
  | LevelStatus
  | "ONLINE"
  | "OFFLINE"
  | "ALL_CLEAR"
  | "LEVEL_DOWN";

const styles: Record<
  BadgeStatus,
  { background: string; color: string; borderColor: string }
> = {
  NORMAL: {
    background: "rgba(47,187,132,0.16)",
    color: "#7dffc4",
    borderColor: "rgba(47,187,132,0.35)",
  },
  ALL_CLEAR: {
    background: "rgba(78,182,212,0.16)",
    color: "#9adcf0",
    borderColor: "rgba(78,182,212,0.4)",
  },
  LEVEL_DOWN: {
    background: "rgba(78,182,212,0.16)",
    color: "#9adcf0",
    borderColor: "rgba(78,182,212,0.4)",
  },
  WARNING_1: {
    background: "rgba(212,200,74,0.18)",
    color: "#f5e98a",
    borderColor: "rgba(212,200,74,0.45)",
  },
  WARNING_2: {
    background: "rgba(224,162,58,0.16)",
    color: "#ffd48a",
    borderColor: "rgba(224,162,58,0.4)",
  },
  WARNING_3: {
    background: "rgba(224,120,48,0.18)",
    color: "#ffc08a",
    borderColor: "rgba(224,120,48,0.45)",
  },
  CRITICAL: {
    background: "rgba(224,85,61,0.16)",
    color: "#ffb4a8",
    borderColor: "rgba(224,85,61,0.4)",
  },
  ONLINE: {
    background: "rgba(47,187,132,0.16)",
    color: "#7dffc4",
    borderColor: "rgba(47,187,132,0.35)",
  },
  OFFLINE: {
    background: "rgba(155,181,176,0.12)",
    color: "#9bb5b0",
    borderColor: "rgba(155,181,176,0.3)",
  },
};

export function StatusBadge({ status }: { status: BadgeStatus }) {
  return (
    <span
      className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide"
      style={styles[status] ?? styles.NORMAL}
    >
      {statusLabel(status)}
    </span>
  );
}
