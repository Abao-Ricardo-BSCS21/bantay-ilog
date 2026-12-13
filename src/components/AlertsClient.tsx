"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { StatusBadge } from "@/components/StatusBadge";
import type { LevelStatus } from "@/lib/thresholds";

type ThresholdFilter =
  | "ALL"
  | "WARNING_1"
  | "WARNING_2"
  | "WARNING_3"
  | "CRITICAL"
  | "ALL_CLEAR"
  | "LEVEL_DOWN";
type ChannelFilter = "ALL" | "TELEGRAM" | "SMS" | "WHATSAPP";

type AlertRow = {
  id: string;
  deviceId: string | null;
  deviceName: string | null;
  waterLevelCm: number;
  thresholdType:
    | "WARNING_1"
    | "WARNING_2"
    | "WARNING_3"
    | "CRITICAL"
    | "ALL_CLEAR"
    | "LEVEL_DOWN";
  thresholdCm: number;
  recipientPhone: string;
  status: "RECORDED" | "SENT" | "FAILED" | "SKIPPED";
  source: "DEVICE" | "SERVER";
  channel: "SMS" | "WHATSAPP" | "TELEGRAM";
  message: string | null;
  providerMessageId: string | null;
  errorMessage: string | null;
  createdAt: string;
};

const TYPE_FILTERS: Array<{ id: ThresholdFilter; label: string }> = [
  { id: "ALL", label: "All levels" },
  { id: "WARNING_1", label: "Warning Level 1" },
  { id: "WARNING_2", label: "Warning Level 2" },
  { id: "WARNING_3", label: "Warning Level 3" },
  { id: "CRITICAL", label: "Critical" },
  { id: "LEVEL_DOWN", label: "Level down" },
  { id: "ALL_CLEAR", label: "All clear" },
];

const CHANNEL_FILTERS: Array<{ id: ChannelFilter; label: string }> = [
  { id: "ALL", label: "All channels" },
  { id: "TELEGRAM", label: "Telegram" },
  { id: "SMS", label: "SMS" },
  { id: "WHATSAPP", label: "WhatsApp" },
];

export function AlertsClient() {
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<ThresholdFilter>("ALL");
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("ALL");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/alerts?limit=200", { cache: "no-store" });
        if (!res.ok) throw new Error((await res.json()).error ?? "Failed");
        const json = await res.json();
        if (!cancelled) setAlerts(json.alerts);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load");
        }
      }
    }
    void load();
    const t = setInterval(load, 10000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  const visible = useMemo(
    () =>
      alerts.filter((a) => {
        if (typeFilter !== "ALL" && a.thresholdType !== typeFilter) return false;
        if (channelFilter !== "ALL" && a.channel !== channelFilter) return false;
        return true;
      }),
    [alerts, typeFilter, channelFilter],
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-3xl">
          Alert history
        </h1>
        <p className="mt-1 text-[var(--text-muted)]">
          Server deliveries (Telegram, Semaphore SMS, WhatsApp) and legacy device
          SMS reports when ingest is enabled.
        </p>
      </div>

      {error ? (
        <div className="panel p-4 text-[var(--critical)]">{error}</div>
      ) : null}

      <div className="flex flex-col gap-2">
        <FilterRow
          items={TYPE_FILTERS}
          value={typeFilter}
          onChange={setTypeFilter}
        />
        <FilterRow
          items={CHANNEL_FILTERS}
          value={channelFilter}
          onChange={setChannelFilter}
        />
      </div>

      <div className="panel table-wrap p-2 sm:p-4">
        <table className="data">
          <thead>
            <tr>
              <th>Time</th>
              <th>Level</th>
              <th>Threshold</th>
              <th>Channel</th>
              <th>Recipient</th>
              <th>Delivery</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-[var(--text-muted)]">
                  No alerts yet.
                </td>
              </tr>
            ) : (
              visible.map((a) => (
                <tr key={a.id}>
                  <td className="whitespace-nowrap">
                    {format(new Date(a.createdAt), "yyyy-MM-dd HH:mm")}
                  </td>
                  <td>{a.waterLevelCm.toFixed(1)} cm</td>
                  <td>
                    <StatusBadge
                      status={
                        a.thresholdType as
                          | LevelStatus
                          | "ALL_CLEAR"
                          | "LEVEL_DOWN"
                      }
                    />{" "}
                    <span className="text-[var(--text-muted)]">
                      ({a.thresholdCm} cm)
                    </span>
                  </td>
                  <td className="font-semibold tracking-wide">{a.channel}</td>
                  <td className="font-mono text-sm">{a.recipientPhone}</td>
                  <td>
                    <span
                      className={
                        a.status === "FAILED" || a.status === "SKIPPED"
                          ? "text-[var(--critical)]"
                          : a.status === "SENT"
                            ? "text-[var(--normal)]"
                            : "text-[var(--text-muted)]"
                      }
                      title={a.errorMessage ?? a.providerMessageId ?? undefined}
                    >
                      {a.status}
                    </span>
                    {a.providerMessageId ? (
                      <div className="max-w-[10rem] truncate font-mono text-[10px] text-[var(--text-muted)]">
                        {a.providerMessageId}
                      </div>
                    ) : null}
                  </td>
                  <td className="text-[var(--text-muted)]">{a.source}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function FilterRow<T extends string>({
  items,
  value,
  onChange,
}: {
  items: Array<{ id: T; label: string }>;
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${
            value === item.id
              ? "border-[var(--brand)] bg-[var(--brand)] text-[#062019]"
              : "border-[var(--line)] text-[var(--text-muted)]"
          }`}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
