"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { format } from "date-fns";

type Point = {
  recordedAt: string;
  waterLevelCm: number;
};

export function TrendChart({
  data,
  warning1Cm,
  warning2Cm,
  warning3Cm,
  criticalCm,
  range,
}: {
  data: Point[];
  warning1Cm: number;
  warning2Cm: number;
  warning3Cm: number;
  criticalCm: number;
  range: "24h" | "7d";
}) {
  const chartData = data.map((d) => ({
    ...d,
    label: format(
      new Date(d.recordedAt),
      range === "24h" ? "HH:mm" : "MMM d HH:mm",
    ),
  }));

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="rgba(180,220,210,0.12)" strokeDasharray="3 3" />
          <XAxis
            dataKey="label"
            tick={{ fill: "#9bb5b0", fontSize: 11 }}
            minTickGap={28}
          />
          <YAxis
            tick={{ fill: "#9bb5b0", fontSize: 11 }}
            unit=" cm"
            width={56}
          />
          <Tooltip
            contentStyle={{
              background: "#123038",
              border: "1px solid rgba(180,220,210,0.2)",
              borderRadius: 12,
            }}
            labelStyle={{ color: "#9bb5b0" }}
            formatter={(value) => [`${Number(value).toFixed(1)} cm`, "Water level"]}
          />
          <ReferenceLine
            y={warning1Cm}
            stroke="#d4c84a"
            strokeDasharray="4 4"
            label={{ value: "W1", fill: "#d4c84a", fontSize: 11 }}
          />
          <ReferenceLine
            y={warning2Cm}
            stroke="#e0a23a"
            strokeDasharray="4 4"
            label={{ value: "W2", fill: "#e0a23a", fontSize: 11 }}
          />
          <ReferenceLine
            y={warning3Cm}
            stroke="#e07830"
            strokeDasharray="4 4"
            label={{ value: "W3", fill: "#e07830", fontSize: 11 }}
          />
          <ReferenceLine
            y={criticalCm}
            stroke="#e0553d"
            strokeDasharray="4 4"
            label={{ value: "Critical", fill: "#e0553d", fontSize: 11 }}
          />
          <Line
            type="monotone"
            dataKey="waterLevelCm"
            stroke="#3ecfad"
            strokeWidth={2.4}
            dot={false}
            activeDot={{ r: 4 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
