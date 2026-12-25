"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useIsClient } from "@/lib/theme";
import type { FunnelStage } from "@/types/careeros";

export interface FunnelStageDatum {
  stage: FunnelStage;
  shortLabel: string;
  count: number;
}

const STAGE_COLORS: Record<FunnelStage, string> = {
  Discovered: "#64748b",
  Filtered: "#0284c7",
  Drafted: "#4f46e5",
  Sent: "#4338ca",
  "Follow-Up Due": "#d97706",
  Replied: "#0d9488",
  Interview: "#059669",
  "Offer / Accepted": "#10b981",
  Archived: "#94a3b8",
};

interface TooltipPayloadItem {
  value?: number;
  payload?: FunnelStageDatum;
}

function FunnelTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
}) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }
  const item = payload[0]?.payload;
  const count = payload[0]?.value ?? 0;
  if (!item) {
    return null;
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md dark:border-zinc-700 dark:bg-zinc-900">
      <p className="font-semibold text-slate-900 dark:text-zinc-100">
        {item.stage}
      </p>
      <p className="mt-0.5 font-mono text-slate-600 tabular-nums dark:text-zinc-300">
        {count} {count === 1 ? "target" : "targets"}
      </p>
    </div>
  );
}

export function FunnelBarChart({ data }: { data: FunnelStageDatum[] }) {
  const isClient = useIsClient();

  if (!isClient) {
    return (
      <div className="h-[250px] w-full animate-pulse rounded-lg bg-slate-100 dark:bg-zinc-800/50" />
    );
  }

  return (
    <div className="h-[250px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
        <BarChart
          data={data}
          margin={{ top: 8, right: 8, left: -18, bottom: 8 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="rgba(148,163,184,0.22)"
          />
          <XAxis
            dataKey="shortLabel"
            tick={{ fontSize: 11, fill: "#64748b" }}
            tickLine={false}
            axisLine={false}
            interval={0}
            angle={-18}
            textAnchor="end"
            height={46}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: "#64748b" }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(99, 102, 241, 0.08)" }}
            content={<FunnelTooltip />}
          />
          <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={38}>
            {data.map((entry) => (
              <Cell
                key={entry.stage}
                fill={STAGE_COLORS[entry.stage]}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
