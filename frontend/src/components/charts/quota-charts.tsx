"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  PolarAngleAxis,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useIsClient } from "@/lib/theme";
import type { DailyQuotaPoint, QuotaZone } from "@/types/careeros";

const ZONE_FILL: Record<QuotaZone, string> = {
  GREEN: "#10b981",
  AMBER: "#f59e0b",
  RED: "#ef4444",
};

interface DailyTooltipItem {
  name?: string;
  value?: number;
  color?: string;
}

function DailyVolumeTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: DailyTooltipItem[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md dark:border-zinc-700 dark:bg-zinc-900">
      <p className="font-mono font-semibold text-slate-900 dark:text-zinc-100">
        {label}
      </p>
      <div className="mt-1 space-y-0.5">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-zinc-300">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color ?? "#6366f1" }}
              />
              {entry.name}
            </span>
            <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-zinc-100">
              {entry.value ?? 0}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function QuotaRadialGauge({
  used,
  hardCap,
  zone,
}: {
  used: number;
  hardCap: number;
  zone: QuotaZone;
}) {
  const isClient = useIsClient();
  const safeCap = hardCap > 0 ? hardCap : 400;
  const pct = Math.min(100, Math.round((used / safeCap) * 100));
  const chartData = [{ name: "24h Quota", value: used, fill: ZONE_FILL[zone] }];

  if (!isClient) {
    return (
      <div className="h-[220px] w-full animate-pulse rounded-lg bg-slate-100 dark:bg-zinc-800/50" />
    );
  }

  return (
    <div className="relative h-[220px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={200}>
        <RadialBarChart
          cx="50%"
          cy="52%"
          innerRadius="72%"
          outerRadius="96%"
          barSize={16}
          data={chartData}
          startAngle={210}
          endAngle={-30}
        >
          <PolarAngleAxis
            type="number"
            domain={[0, safeCap]}
            angleAxisId={0}
            tick={false}
          />
          <RadialBar
            background={{ fill: "rgba(148,163,184,0.18)" }}
            dataKey="value"
            cornerRadius={8}
          />
        </RadialBarChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-2">
        <span className="font-mono text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100">
          {used}
          <span className="text-sm font-medium text-slate-400 dark:text-zinc-500">
            /{safeCap}
          </span>
        </span>
        <span className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-zinc-400">
          {pct}% rolling 24h
        </span>
      </div>
    </div>
  );
}

export function QuotaDailyVolumeChart({
  series,
}: {
  series: DailyQuotaPoint[];
}) {
  const isClient = useIsClient();

  if (!isClient) {
    return (
      <div className="h-[220px] w-full animate-pulse rounded-lg bg-slate-100 dark:bg-zinc-800/50" />
    );
  }

  return (
    <div className="h-[220px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={200}>
        <BarChart
          data={series}
          margin={{ top: 8, right: 8, left: -18, bottom: 4 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="rgba(148,163,184,0.22)"
          />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 11, fill: "#64748b" }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: "#64748b" }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(99, 102, 241, 0.08)" }}
            content={<DailyVolumeTooltip />}
          />
          <Bar
            dataKey="sent"
            name="Live Sent"
            stackId="vol"
            fill="#4f46e5"
            radius={[0, 0, 0, 0]}
            maxBarSize={32}
          />
          <Bar
            dataKey="dry_run"
            name="Dry-Run"
            stackId="vol"
            fill="#10b981"
            radius={[4, 4, 0, 0]}
            maxBarSize={32}
          />
          <Bar
            dataKey="blocked"
            name="Blocked"
            stackId="vol"
            fill="#ef4444"
            radius={[4, 4, 0, 0]}
            maxBarSize={32}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
