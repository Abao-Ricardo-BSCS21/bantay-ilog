"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { StatusBadge } from "@/components/StatusBadge";

type AlertRow = {
  id: string;
  deviceId: string | null;
  deviceName: string | null;
  waterLevelCm: number;
  thresholdType: "WARNING" | "CRITICAL" | "ALL_CLEAR";
  thresholdCm: number;
  recipientPhone: string;
  status: "RECORDED" | "SENT" | "FAILED" | "SKIPPED";
  source: "DEVICE" | "SERVER";
  channel: "SMS" | "WHATSAPP";
  message: string | null;
  providerMessageId: string | null;
  errorMessage: string | null;
  createdAt: string;
};

export function AlertsClient() {
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-3xl">
          Alert history
        </h1>
        <p className="mt-1 text-[var(--text-muted)]">
          Server WhatsApp deliveries (default) and legacy device SMS reports when
          enabled.
        </p>
      </div>

      {error ? (
        <div className="panel p-4 text-[var(--critical)]">{error}</div>
      ) : null}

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
            {alerts.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-[var(--text-muted)]">
                  No alerts yet.
                </td>
              </tr>
            ) : (
              alerts.map((a) => (
                <tr key={a.id}>
                  <td className="whitespace-nowrap">
                    {format(new Date(a.createdAt), "yyyy-MM-dd HH:mm")}
                  </td>
                  <td>{a.waterLevelCm.toFixed(1)} cm</td>
                  <td>
                    <StatusBadge status={a.thresholdType} />{" "}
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
