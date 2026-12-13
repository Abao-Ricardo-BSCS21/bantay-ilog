"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { WaterLevelGauge } from "@/components/WaterLevelGauge";
import { TrendChart } from "@/components/TrendChart";
import { StatusBadge } from "@/components/StatusBadge";
import type { LevelStatus } from "@/lib/thresholds";

type ReadingsResponse = {
  device: {
    deviceId: string;
    name: string;
    location: string | null;
    warning1Cm: number;
    warning2Cm: number;
    warning3Cm: number;
    criticalCm: number;
    mountingHeightCm: number;
    offlineMinutes: number;
  };
  latest: {
    waterLevelCm: number;
    distanceCm: number;
    batteryV: number | null;
    signalRssi: number | null;
    status: LevelStatus;
    recordedAt: string;
  } | null;
  connectivity: {
    online: boolean;
    lastSeenAt: string | null;
    offlineAfterMinutes: number;
  };
  history: Array<{
    recordedAt: string;
    waterLevelCm: number;
  }>;
  range: string;
  serverTime: string;
};

export function DashboardClient() {
  const [range, setRange] = useState<"24h" | "7d">("24h");
  const [data, setData] = useState<ReadingsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (selectedRange: "24h" | "7d") => {
    try {
      const res = await fetch(`/api/readings?range=${selectedRange}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error((await res.json()).error ?? "Failed to load");
      }
      const json = (await res.json()) as ReadingsResponse;
      setData(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void load(range);
    const poll = setInterval(() => void load(range), 8000);

    let es: EventSource | null = null;
    try {
      es = new EventSource("/api/stream");
      es.addEventListener("update", () => {
        void load(range);
      });
    } catch {
      /* polling fallback */
    }

    return () => {
      clearInterval(poll);
      es?.close();
    };
  }, [load, range]);

  if (loading && !data) {
    return (
      <div className="panel animate-rise p-8 text-[var(--text-muted)]">
        Loading river gauge…
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="panel p-8 text-[var(--critical)]">
        Could not load dashboard: {error}
      </div>
    );
  }

  if (!data) return null;

  const status = data.latest?.status ?? "NORMAL";

  return (
    <div className="space-y-6">
      <div className="animate-rise flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl text-[var(--text)] sm:text-4xl">
            {data.device.name}
          </h1>
          <p className="mt-1 text-[var(--text-muted)]">
            {data.device.location ?? data.device.deviceId}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={data.connectivity.online ? "ONLINE" : "OFFLINE"} />
          <span className="text-sm text-[var(--text-muted)]">
            {data.connectivity.lastSeenAt
              ? `Updated ${formatDistanceToNow(new Date(data.connectivity.lastSeenAt), { addSuffix: true })}`
              : "No readings yet"}
          </span>
        </div>
      </div>

      <div className="animate-rise-delay">
        <WaterLevelGauge
          waterLevelCm={data.latest?.waterLevelCm ?? null}
          warning1Cm={data.device.warning1Cm}
          warning2Cm={data.device.warning2Cm}
          warning3Cm={data.device.warning3Cm}
          criticalCm={data.device.criticalCm}
          status={status}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Metric
          label="Battery"
          value={
            data.latest?.batteryV != null
              ? `${data.latest.batteryV.toFixed(2)} V`
              : "—"
          }
        />
        <Metric
          label="Signal RSSI"
          value={
            data.latest?.signalRssi != null
              ? `${data.latest.signalRssi} dBm`
              : "—"
          }
        />
        <Metric
          label="Sensor distance"
          value={
            data.latest
              ? `${data.latest.distanceCm.toFixed(1)} cm`
              : "—"
          }
        />
      </div>

      <section className="panel animate-rise p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-xl">
              Level trend
            </h2>
            <p className="text-sm text-[var(--text-muted)]">
              Near-real-time poll every ~8s · mounting height{" "}
              {data.device.mountingHeightCm} cm
            </p>
          </div>
          <div className="flex rounded-full border border-[var(--line)] p-1">
            {(["24h", "7d"] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={`rounded-full px-3 py-1 text-sm ${
                  range === r
                    ? "bg-[var(--brand)] text-[#062019]"
                    : "text-[var(--text-muted)]"
                }`}
                onClick={() => setRange(r)}
              >
                {r === "24h" ? "Last 24h" : "Last 7d"}
              </button>
            ))}
          </div>
        </div>
        {data.history.length === 0 ? (
          <p className="text-[var(--text-muted)]">No readings in this range.</p>
        ) : (
          <TrendChart
            data={data.history}
            warning1Cm={data.device.warning1Cm}
            warning2Cm={data.device.warning2Cm}
            warning3Cm={data.device.warning3Cm}
            criticalCm={data.device.criticalCm}
            range={range}
          />
        )}
      </section>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel px-4 py-4">
      <div className="text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">
        {label}
      </div>
      <div className="mt-2 text-2xl font-semibold">{value}</div>
    </div>
  );
}
