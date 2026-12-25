"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Download,
  Gauge,
  Lock,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  QuotaDailyVolumeChart,
  QuotaRadialGauge,
} from "@/components/charts/quota-charts";
import { useAppContext } from "@/components/providers/app-provider";
import {
  Card,
  EmptyState,
  PageSkeleton,
  StatusBadge,
  cn,
  formatUtcShort,
} from "@/components/ui/primitives";
import { careerOsApi } from "@/lib/api";
import type { QuotaStatus, SendLogEntry } from "@/types/careeros";

function formatCountdown(targetIso: string | null, nowMs: number): string {
  if (!targetIso) return "No pending unlock timer";
  const targetMs = new Date(targetIso).getTime();
  if (Number.isNaN(targetMs)) return targetIso;
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  if (diffSec === 0) return "Slot freeing now — refresh status";
  const hours = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return `${String(hours).padStart(2, "0")}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
}

export function QuotaWorkspace() {
  const { auth, quotaStatus, setQuotaSnapshot } = useAppContext();

  const [localQuota, setLocalQuota] = useState<QuotaStatus | null>(quotaStatus);
  const [logs, setLogs] = useState<SendLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  const loadQuota = useCallback(async () => {
    if (!auth.authorized) return;
    setLoading(true);
    setError(null);
    try {
      const [status, logItems] = await Promise.all([
        careerOsApi.getQuotaStatus(),
        careerOsApi.getQuotaLogs(),
      ]);
      setLocalQuota(status);
      setQuotaSnapshot(status);
      setLogs(logItems);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load quota telemetry."
      );
    } finally {
      setLoading(false);
    }
  }, [auth.authorized, setQuotaSnapshot]);

  useEffect(() => {
    if (!auth.authorized) return;
    let cancelled = false;
    const init = async () => {
      try {
        const [status, logItems] = await Promise.all([
          careerOsApi.getQuotaStatus(),
          careerOsApi.getQuotaLogs(),
        ]);
        if (cancelled) return;
        setLocalQuota(status);
        setQuotaSnapshot(status);
        setLogs(logItems);
        setError(null);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load quota telemetry."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [auth.authorized, setQuotaSnapshot]);

  const handleExportCsv = async () => {
    setExporting(true);
    setError(null);
    try {
      await careerOsApi.downloadQuotaCsv();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not export send-log CSV."
      );
    } finally {
      setExporting(false);
    }
  };

  if (loading && !localQuota) {
    return <PageSkeleton rows={4} />;
  }

  const q = localQuota ?? {
    used_last_24h: 0,
    hard_cap: 400,
    remaining: 400,
    warning_threshold: 301,
    lock_threshold: 351,
    zone: "GREEN" as const,
    is_locked: false,
    next_slot_frees_at: null,
    daily_series: [],
  };

  const zoneTone =
    q.zone === "RED" ? "rose" : q.zone === "AMBER" ? "amber" : "emerald";

  return (
    <div className="space-y-5">
      {/* Zone / Lock Countdown Banner */}
      {(q.is_locked || q.zone === "AMBER" || q.zone === "RED") && (
        <div
          className={cn(
            "flex flex-col justify-between gap-3 rounded-xl border px-4 py-3.5 text-xs sm:flex-row sm:items-center",
            q.zone === "RED" || q.is_locked
              ? "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200"
              : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200"
          )}
        >
          <div className="flex items-start gap-2.5">
            {q.is_locked ? (
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <div>
              <p className="font-semibold">
                {q.is_locked
                  ? `Hard Lock Active (${q.used_last_24h} / ${q.hard_cap})`
                  : `Warning Zone Reached (${q.used_last_24h} / ${q.hard_cap})`}
              </p>
              <p className="mt-0.5 opacity-90">
                {q.is_locked
                  ? "Outbound n8n webhook dispatches are paused until rolling 24h window slots expire."
                  : `Approaching safety lock threshold at ${q.lock_threshold} messages per rolling 24h.`}
              </p>
            </div>
          </div>

          <div className="shrink-0 rounded-lg border border-current/20 bg-white/70 px-3 py-1.5 font-mono text-xs font-semibold tabular-nums dark:bg-zinc-900/70">
            Next Slot Frees: {formatCountdown(q.next_slot_frees_at, nowMs)}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Gauge + Daily Volume Chart */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="p-4 sm:p-5 lg:col-span-5">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
                Rolling 24h Safety Gauge
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Append-only send history vs 400/24h Gmail ceiling
              </p>
            </div>
            <StatusBadge tone={zoneTone}>{q.zone}</StatusBadge>
          </div>

          <QuotaRadialGauge
            used={q.used_last_24h}
            hardCap={q.hard_cap}
            zone={q.zone}
          />

          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-200 pt-3 text-center text-[11px] dark:border-zinc-800">
            <div className="rounded-lg bg-emerald-50/70 px-2 py-1.5 dark:bg-emerald-950/20">
              <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                Safe
              </p>
              <p className="font-mono text-emerald-800 dark:text-emerald-200">
                0–{q.warning_threshold - 1}
              </p>
            </div>
            <div className="rounded-lg bg-amber-50/70 px-2 py-1.5 dark:bg-amber-950/20">
              <p className="font-semibold text-amber-700 dark:text-amber-300">
                Warning
              </p>
              <p className="font-mono text-amber-800 dark:text-amber-200">
                {q.warning_threshold}–{q.lock_threshold - 1}
              </p>
            </div>
            <div className="rounded-lg bg-rose-50/70 px-2 py-1.5 dark:bg-rose-950/20">
              <p className="font-semibold text-rose-700 dark:text-rose-300">
                Hard Lock
              </p>
              <p className="font-mono text-rose-800 dark:text-rose-200">
                {q.lock_threshold}–{q.hard_cap}
              </p>
            </div>
          </div>
        </Card>

        <Card className="p-4 sm:p-5 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
                Daily Dispatch Volume
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Live sends, dry-run simulations, and blocked attempts.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadQuota()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
              <button
                id="export-quota-csv-button"
                type="button"
                onClick={() => void handleExportCsv()}
                disabled={exporting}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                {exporting ? "Exporting..." : "Export CSV"}
              </button>
            </div>
          </div>

          {q.daily_series.length > 0 ? (
            <QuotaDailyVolumeChart series={q.daily_series} />
          ) : (
            <div className="flex h-[220px] items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
              <span className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                Remaining capacity: {q.remaining} / {q.hard_cap} slots
              </span>
            </div>
          )}
        </Card>
      </div>

      {/* Send-Log History Table */}
      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
              Append-Only Send-Log Ledger
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Immutable audit log enforcing rolling 24-hour send ceiling.
            </p>
          </div>
          <StatusBadge tone="neutral" className="font-mono">
            {logs.length} entries
          </StatusBadge>
        </div>

        {logs.length === 0 ? (
          <EmptyState
            icon={<Gauge className="h-5 w-5" />}
            title="No outbound send events recorded yet"
            description="Verified dispatches from the Email Craft Linter will appear here in append-only chronological order."
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                    <th className="py-2.5 pr-3">Sent At (UTC)</th>
                    <th className="px-3 py-2.5">Recipient</th>
                    <th className="px-3 py-2.5">Track</th>
                    <th className="px-3 py-2.5">Subject</th>
                    <th className="py-2.5 pl-3 text-right">Mode / Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/70">
                  {logs.map((entry) => (
                    <tr key={entry.id}>
                      <td className="py-2.5 pr-3 font-mono text-[11px] whitespace-nowrap text-slate-600 dark:text-zinc-400">
                        {formatUtcShort(entry.sent_at)}
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-slate-900 dark:text-zinc-100">
                          {entry.recipient_name || "Contact"}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                          {entry.recipient_email}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge
                          tone={
                            entry.track === "corporate" ? "indigo" : "emerald"
                          }
                        >
                          {entry.track}
                        </StatusBadge>
                      </td>
                      <td className="max-w-xs truncate px-3 py-2.5 text-slate-700 dark:text-zinc-300">
                        {entry.subject}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {entry.dry_run && (
                            <StatusBadge tone="indigo">DRY-RUN</StatusBadge>
                          )}
                          <StatusBadge
                            tone={
                              entry.status.toLowerCase().includes("block") ||
                              entry.status.toLowerCase().includes("fail")
                                ? "rose"
                                : "emerald"
                            }
                          >
                            {entry.status}
                          </StatusBadge>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-2.5 md:hidden">
              {logs.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-lg border border-slate-200 p-3 text-xs dark:border-zinc-800"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-slate-900 dark:text-zinc-100">
                      {entry.recipient_name || entry.recipient_email}
                    </span>
                    <StatusBadge tone={entry.dry_run ? "indigo" : "emerald"}>
                      {entry.dry_run ? "DRY-RUN" : entry.status}
                    </StatusBadge>
                  </div>
                  <p className="mt-1 truncate text-slate-600 dark:text-zinc-300">
                    {entry.subject}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-slate-400">
                    {formatUtcShort(entry.sent_at)}
                  </p>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
