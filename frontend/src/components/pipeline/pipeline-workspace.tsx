"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Briefcase,
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  FileSpreadsheet,
  Globe2,
  GraduationCap,
  Inbox,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import {
  FunnelBarChart,
  type FunnelStageDatum,
} from "@/components/charts/funnel-chart";
import {
  AddTargetDrawer,
  VisaBadge,
} from "@/components/pipeline/add-target-drawer";
import { useAppContext } from "@/components/providers/app-provider";
import {
  Card,
  EmptyState,
  PageSkeleton,
  StatusBadge,
  cn,
} from "@/components/ui/primitives";
import { ApiError, careerOsApi } from "@/lib/api";
import { BANGLADESH_TAGS, FUNNEL_STAGES } from "@/lib/config";
import type {
  FollowUpItem,
  FunnelStage,
  TargetRecord,
  TrackType,
} from "@/types/careeros";

const SHORT_STAGE_LABELS: Record<FunnelStage, string> = {
  Discovered: "Discovered",
  Filtered: "Filtered",
  Drafted: "Drafted",
  Sent: "Sent",
  "Follow-Up Due": "Follow-Up",
  Replied: "Replied",
  Interview: "Interview",
  "Offer / Accepted": "Offer",
  Archived: "Archived",
};

export function PipelineWorkspace() {
  const { auth, quotaStatus, refreshGlobals } = useAppContext();

  const [targets, setTargets] = useState<TargetRecord[]>([]);
  const [followupsDue, setFollowupsDue] = useState<FollowUpItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [trackFilter, setTrackFilter] = useState<"all" | TrackType>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | FunnelStage>("all");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{
    tone: "emerald" | "rose" | "indigo";
    message: string;
  } | null>(null);
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [syncingGmail, setSyncingGmail] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!auth.authorized) return;
    setLoading(true);
    try {
      const [fetchedTargets, fetchedFollowups] = await Promise.all([
        careerOsApi.getTargets(),
        careerOsApi.getFollowupsDue().catch(() => [] as FollowUpItem[]),
      ]);
      setTargets(fetchedTargets);
      setFollowupsDue(fetchedFollowups);
    } catch {
      // AppShell handles offline state cleanly via refreshGlobals
    } finally {
      setLoading(false);
    }
  }, [auth.authorized]);

  useEffect(() => {
    if (!auth.authorized) return;
    let cancelled = false;
    const init = async () => {
      try {
        const [fetchedTargets, fetchedFollowups] = await Promise.all([
          careerOsApi.getTargets(),
          careerOsApi.getFollowupsDue().catch(() => [] as FollowUpItem[]),
        ]);
        if (cancelled) return;
        setTargets(fetchedTargets);
        setFollowupsDue(fetchedFollowups);
      } catch {
        // Offline handled by AppShell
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
  }, [auth.authorized]);

  const filteredTargets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return targets.filter((item) => {
      if (trackFilter !== "all" && item.track !== trackFilter) return false;
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (tagFilter && !item.tags.includes(tagFilter)) return false;
      if (q.length > 0) {
        const haystack = [
          item.name,
          item.contact_name,
          item.contact_email,
          item.role_title,
          item.country,
          item.role_category,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [targets, trackFilter, statusFilter, tagFilter, searchQuery]);

  const chartData = useMemo<FunnelStageDatum[]>(() => {
    const scoped =
      trackFilter === "all"
        ? targets
        : targets.filter((t) => t.track === trackFilter);
    return FUNNEL_STAGES.map((stage) => ({
      stage,
      shortLabel: SHORT_STAGE_LABELS[stage],
      count: scoped.filter((t) => t.status === stage).length,
    }));
  }, [targets, trackFilter]);

  const kpis = useMemo(() => {
    const active = targets.filter((t) => t.status !== "Archived");
    const corpCount = active.filter((t) => t.track === "corporate").length;
    const acadCount = active.filter((t) => t.track === "scholarship").length;
    const visaEligible = active.filter(
      (t) => t.visa_verdict === "PASS" || t.track === "scholarship"
    ).length;
    const dueCount = Math.max(
      followupsDue.length,
      active.filter((t) => t.status === "Follow-Up Due").length
    );

    return {
      activeCount: active.length,
      corpCount,
      acadCount,
      visaEligible,
      dueCount,
    };
  }, [targets, followupsDue]);

  const handleStatusChange = async (id: string, nextStatus: FunnelStage) => {
    setUpdatingId(id);
    try {
      const updated = await careerOsApi.updateTarget(id, { status: nextStatus });
      setTargets((prev) => prev.map((t) => (t.id === id ? updated : t)));
    } catch (err) {
      setSyncNotice({
        tone: "rose",
        message:
          err instanceof ApiError
            ? err.detail
            : "Could not update target stage.",
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteTarget = async (target: TargetRecord) => {
    setUpdatingId(target.id);
    try {
      await careerOsApi.deleteTarget(target.id);
      setTargets((prev) => prev.filter((t) => t.id !== target.id));
      setSyncNotice({
        tone: "indigo",
        message: `Removed "${target.name}" from pipeline.`,
      });
    } catch (err) {
      setSyncNotice({
        tone: "rose",
        message:
          err instanceof ApiError ? err.detail : "Failed to delete target.",
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleSyncSheets = async () => {
    setSyncingSheets(true);
    setSyncNotice(null);
    try {
      const res = await careerOsApi.syncSheets(true);
      setSyncNotice({
        tone: "emerald",
        message: `${res.message} (${res.synced_count} processed, ${res.skipped_duplicates} duplicates skipped).`,
      });
      await Promise.all([loadData(), refreshGlobals()]);
    } catch (err) {
      setSyncNotice({
        tone: "rose",
        message:
          err instanceof Error ? err.message : "Google Sheets dry-run sync failed.",
      });
    } finally {
      setSyncingSheets(false);
    }
  };

  const handleSyncGmail = async () => {
    setSyncingGmail(true);
    setSyncNotice(null);
    try {
      const res = await careerOsApi.syncGmail(true);
      setSyncNotice({
        tone: "emerald",
        message: `${res.message} (${res.synced_count} metadata records inspected).`,
      });
      await Promise.all([loadData(), refreshGlobals()]);
    } catch (err) {
      setSyncNotice({
        tone: "rose",
        message:
          err instanceof Error ? err.message : "Gmail metadata dry-run sync failed.",
      });
    } finally {
      setSyncingGmail(false);
    }
  };

  if (loading && targets.length === 0) {
    return <PageSkeleton rows={5} />;
  }

  const usedQuota = quotaStatus?.used_last_24h ?? 0;
  const hardCap = quotaStatus?.hard_cap ?? 400;
  const quotaTone =
    quotaStatus?.zone === "RED"
      ? "rose"
      : quotaStatus?.zone === "AMBER"
        ? "amber"
        : "emerald";

  return (
    <div className="space-y-5">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Total Active Targets
            </span>
            <Briefcase className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100">
            {kpis.activeCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            {kpis.corpCount} Corporate · {kpis.acadCount} PhD / Scholarship
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Visa Eligible
            </span>
            <Globe2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100">
            {kpis.visaEligible}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Cleared Dhaka-embassy & academic rules
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Follow-Ups Due
            </span>
            <CalendarClock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100">
            {kpis.dueCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            <Link
              href="/prep"
              className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Open Follow-Up Radar →
            </Link>
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Rolling 24h Quota
            </span>
            <StatusBadge tone={quotaTone}>
              {quotaStatus?.zone ?? "GREEN"}
            </StatusBadge>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-zinc-100">
            {usedQuota}{" "}
            <span className="text-sm font-normal text-slate-400 dark:text-zinc-500">
              / {hardCap}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Hard lock activates at {quotaStatus?.lock_threshold ?? 351}
          </p>
        </Card>
      </div>

      {/* Sync Notification Banner */}
      {syncNotice && (
        <div
          className={cn(
            "flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs",
            syncNotice.tone === "emerald"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-200"
              : syncNotice.tone === "rose"
                ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200"
                : "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-950/30 dark:text-indigo-200"
          )}
        >
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {syncNotice.message}
          </span>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="text-xs font-semibold opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Funnel Bar Chart + Controls */}
      <Card className="p-4 sm:p-5">
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
              9-Stage Application Funnel
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Distribution across discovery, linting, outreach, and interviews.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              id="sync-sheets-button"
              type="button"
              onClick={() => void handleSyncSheets()}
              disabled={syncingSheets}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <FileSpreadsheet
                className={cn("h-3.5 w-3.5", syncingSheets && "animate-pulse")}
              />
              {syncingSheets ? "Syncing..." : "Sync Sheets (Dry-Run)"}
            </button>
            <button
              id="sync-gmail-button"
              type="button"
              onClick={() => void handleSyncGmail()}
              disabled={syncingGmail}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <Mail
                className={cn("h-3.5 w-3.5", syncingGmail && "animate-pulse")}
              />
              {syncingGmail ? "Syncing..." : "Sync Gmail (Dry-Run)"}
            </button>
            <button
              id="open-add-target-button"
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white transition-colors hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Target
            </button>
          </div>
        </div>

        <FunnelBarChart data={chartData} />
      </Card>

      {/* Filter Toolbar & Target Table */}
      <Card className="p-4 sm:p-5">
        <div className="space-y-3 border-b border-slate-200 pb-4 dark:border-zinc-800">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
            {/* Track Switcher */}
            <div
              role="group"
              aria-label="Track switcher"
              className="inline-flex w-full flex-wrap rounded-lg border border-slate-200 bg-slate-100/80 p-1 md:w-auto dark:border-zinc-800 dark:bg-zinc-900"
            >
              {(
                [
                  { id: "all", label: "All Tracks" },
                  { id: "corporate", label: "Corporate Engineering" },
                  { id: "scholarship", label: "2027 PhD / Scholarship" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTrackFilter(tab.id)}
                  className={cn(
                    "flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors md:flex-initial",
                    trackFilter === tab.id
                      ? "bg-white text-slate-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100"
                      : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Search & Bangladesh Tag Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-initial">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  id="pipeline-search-input"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search org, role, country..."
                  className="h-8 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>

              {BANGLADESH_TAGS.map((tag) => {
                const active = tagFilter === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setTagFilter(active ? null : tag)}
                    className={cn(
                      "h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors",
                      active
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-500/15 dark:text-indigo-300"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                    )}
                  >
                    {tag}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => void loadData()}
                title="Refresh pipeline"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Stage Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={cn(
                "rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors",
                statusFilter === "all"
                  ? "border-slate-900 bg-slate-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
              )}
            >
              All ({targets.length})
            </button>
            {FUNNEL_STAGES.map((stage) => {
              const count = targets.filter((t) => t.status === stage).length;
              const active = statusFilter === stage;
              return (
                <button
                  key={stage}
                  type="button"
                  onClick={() => setStatusFilter(active ? "all" : stage)}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors",
                    active
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-500/15 dark:text-indigo-300"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                  )}
                >
                  {stage} <span className="font-mono opacity-75">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Target List */}
        {filteredTargets.length === 0 ? (
          <div className="pt-4">
            <EmptyState
              icon={<Inbox className="h-5 w-5" />}
              title="No matching targets in this view"
              description="Adjust your track, stage, or search filters, or add a new outreach target with live Duplicate Radar & Visa Pre-Filter."
              action={
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Target
                </button>
              }
            />
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto pt-2 md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                    <th className="py-2.5 pr-3">Organization & Contact</th>
                    <th className="px-3 py-2.5">Role / Track</th>
                    <th className="px-3 py-2.5">Country & Visa</th>
                    <th className="px-3 py-2.5">Stage</th>
                    <th className="py-2.5 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/70">
                  {filteredTargets.map((item) => (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-slate-50/80 dark:hover:bg-zinc-900/40"
                    >
                      <td className="py-3 pr-3 align-top">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-zinc-100">
                          <span>{item.name}</span>
                          {item.demo_record && (
                            <StatusBadge tone="neutral">DEMO</StatusBadge>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                          {item.contact_name || "Hiring / Lab Contact"} ·{" "}
                          <span className="font-mono">
                            {item.contact_email || "No email"}
                          </span>
                        </p>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <p className="font-medium text-slate-800 dark:text-zinc-200">
                          {item.role_title}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <StatusBadge
                            tone={
                              item.track === "corporate" ? "indigo" : "emerald"
                            }
                          >
                            {item.track === "corporate" ? (
                              <Briefcase className="h-3 w-3" />
                            ) : (
                              <GraduationCap className="h-3 w-3" />
                            )}
                            {item.track === "corporate"
                              ? "Corporate"
                              : "2027 PhD"}
                          </StatusBadge>
                          {item.tags.map((tag) => (
                            <StatusBadge key={tag} tone="neutral">
                              {tag}
                            </StatusBadge>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <p className="font-medium text-slate-700 dark:text-zinc-300">
                          {item.country}
                        </p>
                        <div className="mt-1">
                          <VisaBadge verdict={item.visa_verdict} />
                        </div>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <select
                          aria-label={`Stage for ${item.name}`}
                          disabled={updatingId === item.id}
                          value={item.status}
                          onChange={(e) =>
                            void handleStatusChange(
                              item.id,
                              e.target.value as FunnelStage
                            )
                          }
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                        >
                          {FUNNEL_STAGES.map((stage) => (
                            <option key={stage} value={stage}>
                              {stage}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 pl-3 text-right align-top">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            href={`/linter?targetId=${encodeURIComponent(item.id)}`}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                          >
                            <FileCheck2 className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                            Draft Email
                          </Link>
                          <Link
                            href={`/prep?targetId=${encodeURIComponent(item.id)}`}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                          >
                            <CalendarClock className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                            Interview Prep
                          </Link>
                          <button
                            type="button"
                            onClick={() => void handleDeleteTarget(item)}
                            disabled={updatingId === item.id}
                            aria-label={`Delete ${item.name}`}
                            title="Delete target"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-zinc-800 dark:hover:border-rose-500/30 dark:hover:bg-rose-950/30 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Layout (Zero Horizontal Overflow at 390px) */}
            <div className="space-y-3 pt-3 md:hidden">
              {filteredTargets.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">
                        {item.name}
                      </p>
                      <p className="truncate text-xs text-slate-600 dark:text-zinc-300">
                        {item.role_title}
                      </p>
                    </div>
                    <VisaBadge verdict={item.visa_verdict} />
                  </div>

                  <p className="mt-1.5 truncate font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                    {item.country} · {item.contact_email || "No email"}
                  </p>

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <StatusBadge
                      tone={item.track === "corporate" ? "indigo" : "emerald"}
                    >
                      {item.track === "corporate" ? "Corporate" : "2027 PhD"}
                    </StatusBadge>
                    {item.tags.map((tag) => (
                      <StatusBadge key={tag} tone="neutral">
                        {tag}
                      </StatusBadge>
                    ))}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-3 dark:border-zinc-800">
                    <select
                      aria-label={`Stage for ${item.name}`}
                      disabled={updatingId === item.id}
                      value={item.status}
                      onChange={(e) =>
                        void handleStatusChange(
                          item.id,
                          e.target.value as FunnelStage
                        )
                      }
                      className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                    >
                      {FUNNEL_STAGES.map((stage) => (
                        <option key={stage} value={stage}>
                          {stage}
                        </option>
                      ))}
                    </select>
                    <Link
                      href={`/linter?targetId=${encodeURIComponent(item.id)}`}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                    >
                      Draft
                    </Link>
                    <Link
                      href={`/prep?targetId=${encodeURIComponent(item.id)}`}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                    >
                      Prep
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      <AddTargetDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onCreated={(created) => {
          setTargets((prev) => [created, ...prev]);
          setSyncNotice({
            tone: "emerald",
            message: `Added "${created.name}" (${created.track}) to pipeline.`,
          });
        }}
      />
    </div>
  );
}
