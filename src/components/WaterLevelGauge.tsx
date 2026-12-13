"use client";

import type { LevelStatus } from "@/lib/thresholds";
import { statusColor, statusLabel } from "@/lib/thresholds";

export function WaterLevelGauge({
  waterLevelCm,
  warning1Cm,
  warning2Cm,
  warning3Cm,
  criticalCm,
  status,
}: {
  waterLevelCm: number | null;
  warning1Cm: number;
  warning2Cm: number;
  warning3Cm: number;
  criticalCm: number;
  status: LevelStatus;
}) {
  const max = Math.max(criticalCm * 1.25, waterLevelCm ?? 0, 100);
  const pct = waterLevelCm == null ? 0 : Math.min(100, (waterLevelCm / max) * 100);
  const color = statusColor(status);

  return (
    <div className="panel brand-wash relative overflow-hidden p-6 sm:p-8">
      <div className="relative z-10 flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.18em] text-[var(--text-muted)]">
            Current water level
          </p>
          <div className="mt-2 flex items-end gap-2">
            <span
              className="font-[family-name:var(--font-display)] text-6xl leading-none sm:text-7xl"
              style={{ color }}
            >
              {waterLevelCm == null ? "—" : waterLevelCm.toFixed(1)}
            </span>
            <span className="pb-2 text-lg text-[var(--text-muted)]">cm</span>
          </div>
          <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-black/20 px-3 py-1.5 text-sm">
            <span
              className="live-dot inline-block h-2.5 w-2.5 rounded-full"
              style={{ background: color }}
            />
            <span style={{ color }} className="font-semibold">
              {statusLabel(status)}
            </span>
          </div>
        </div>

        <div
          className="gauge-ring relative mx-auto grid h-44 w-44 place-items-center rounded-full sm:mx-0"
          style={
            {
              "--gauge-pct": pct,
              "--gauge-color": color,
            } as React.CSSProperties
          }
        >
          <div className="grid h-[78%] w-[78%] place-items-center rounded-full bg-[var(--bg-deep)] text-center">
            <div>
              <div className="text-xs uppercase tracking-wider text-[var(--text-muted)]">
                of {max.toFixed(0)} cm scale
              </div>
              <div className="mt-1 text-2xl font-semibold">{pct.toFixed(0)}%</div>
            </div>
          </div>
        </div>
      </div>

      <div className="relative z-10 mt-6 grid gap-3 text-sm text-[var(--text-muted)] sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--line)] bg-black/15 px-3 py-2">
          Warning L1 ≥{" "}
          <strong className="text-[var(--warning-1)]">{warning1Cm} cm</strong>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-black/15 px-3 py-2">
          Warning L2 ≥{" "}
          <strong className="text-[var(--warning-2)]">{warning2Cm} cm</strong>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-black/15 px-3 py-2">
          Warning L3 ≥{" "}
          <strong className="text-[var(--warning-3)]">{warning3Cm} cm</strong>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-black/15 px-3 py-2">
          Critical ≥ <strong className="text-[var(--critical)]">{criticalCm} cm</strong>
        </div>
      </div>
    </div>
  );
}
