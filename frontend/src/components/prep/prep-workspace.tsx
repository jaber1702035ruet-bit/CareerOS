"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Briefcase,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileCheck2,
  GraduationCap,
  Loader2,
  NotebookPen,
  Save,
  Sparkles,
} from "lucide-react";
import { useAppContext } from "@/components/providers/app-provider";
import {
  Card,
  EmptyState,
  PageSkeleton,
  StatusBadge,
  cn,
  formatUtcShort,
} from "@/components/ui/primitives";
import { ApiError, careerOsApi } from "@/lib/api";
import { INTERVIEW_QUESTION_BANK, type InterviewQuestionItem } from "@/lib/config";
import type {
  FollowUpItem,
  FunnelStage,
  InterviewPrep,
  TargetRecord,
} from "@/types/careeros";

const QUESTION_CATEGORIES: ReadonlyArray<InterviewQuestionItem["category"]> = [
  "Industrial QC",
  "Foundry / Machining",
  "Process Development",
  "Thermal / Mechanical Thesis",
];

function formatInterviewCountdown(
  interviewIso: string | null,
  nowMs: number
): { label: string; tone: "emerald" | "amber" | "indigo" | "neutral" } {
  if (!interviewIso) {
    return { label: "Not scheduled yet", tone: "neutral" };
  }
  const targetMs = new Date(interviewIso).getTime();
  if (Number.isNaN(targetMs)) {
    return { label: interviewIso, tone: "neutral" };
  }
  const diffSec = Math.floor((targetMs - nowMs) / 1000);
  if (diffSec <= 0) {
    return { label: "Interview window reached", tone: "amber" };
  }
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const parts =
    days > 0
      ? `${days}d ${hours}h ${mins}m`
      : `${String(hours).padStart(2, "0")}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  return {
    label: `T-minus ${parts}`,
    tone: days === 0 ? "amber" : "emerald",
  };
}

function toLocalDatetimeInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function PrepWorkspace() {
  const searchParams = useSearchParams();
  const initialTargetId = searchParams.get("targetId") ?? "";

  const { auth } = useAppContext();

  const [targets, setTargets] = useState<TargetRecord[]>([]);
  const [followups, setFollowups] = useState<FollowUpItem[]>([]);
  const [selectedTargetId, setSelectedTargetId] = useState(initialTargetId);

  const [prep, setPrep] = useState<InterviewPrep | null>(null);
  const [companyBrief, setCompanyBrief] = useState("");
  const [roleRequirements, setRoleRequirements] = useState("");
  const [quickNotes, setQuickNotes] = useState("");
  const [interviewAtInput, setInterviewAtInput] = useState("");
  const [starAnswers, setStarAnswers] = useState<Record<string, string>>({});

  const [activeCategory, setActiveCategory] =
    useState<InterviewQuestionItem["category"]>("Industrial QC");
  const [expandedQuestionId, setExpandedQuestionId] = useState<string | null>(
    INTERVIEW_QUESTION_BANK[0].id
  );

  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [updatingFollowupId, setUpdatingFollowupId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const skipNextAutosave = useRef(true);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!auth.authorized) return;
    let cancelled = false;

    const init = async () => {
      try {
        const [allTargets, dueItems] = await Promise.all([
          careerOsApi.getTargets(),
          careerOsApi.getFollowupsDue().catch(() => [] as FollowUpItem[]),
        ]);
        if (cancelled) return;
        setTargets(allTargets);
        setFollowups(dueItems);

        const interviewTarget = allTargets.find((t) => t.status === "Interview");
        const chosenId =
          initialTargetId && allTargets.some((t) => t.id === initialTargetId)
            ? initialTargetId
            : interviewTarget?.id ?? allTargets[0]?.id ?? "";

        if (chosenId) {
          setSelectedTargetId(chosenId);
        }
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
  }, [auth.authorized, initialTargetId]);

  const selectedTarget = useMemo(
    () => targets.find((t) => t.id === selectedTargetId) ?? null,
    [targets, selectedTargetId]
  );

  // Load interview prep record whenever selectedTargetId changes
  useEffect(() => {
    if (!auth.authorized || !selectedTargetId) return;
    let cancelled = false;
    skipNextAutosave.current = true;

    const loadPrep = async () => {
      try {
        const record = await careerOsApi.getInterviewPrep(selectedTargetId);
        if (cancelled) return;
        setPrep(record);
        setCompanyBrief(record.company_brief);
        setRoleRequirements(record.role_requirements);
        setQuickNotes(record.quick_notes);
        setStarAnswers(record.star_answers);
        const targetMatch = targets.find((t) => t.id === selectedTargetId);
        setInterviewAtInput(
          toLocalDatetimeInput(
            record.interview_at ?? targetMatch?.interview_at ?? null
          )
        );
        setSaveState("idle");
      } catch {
        if (cancelled) return;
        const targetMatch = targets.find((t) => t.id === selectedTargetId);
        setPrep(null);
        setCompanyBrief(
          targetMatch
            ? `${targetMatch.name} (${targetMatch.country}) — ${targetMatch.role_category}`
            : ""
        );
        setRoleRequirements(targetMatch?.job_description ?? "");
        setQuickNotes(targetMatch?.notes ?? "");
        setStarAnswers({});
        setInterviewAtInput(
          toLocalDatetimeInput(targetMatch?.interview_at ?? null)
        );
      } finally {
        window.setTimeout(() => {
          skipNextAutosave.current = false;
        }, 50);
      }
    };

    void loadPrep();
    return () => {
      cancelled = true;
    };
  }, [auth.authorized, selectedTargetId, targets]);

  const persistPrep = useCallback(
    async (explicit = false) => {
      if (!selectedTargetId) return;
      setSaveState("saving");
      const isoInterview = interviewAtInput
        ? new Date(interviewAtInput).toISOString()
        : null;
      try {
        const saved = await careerOsApi.putInterviewPrep(selectedTargetId, {
          interview_at: isoInterview,
          company_brief: companyBrief,
          role_requirements: roleRequirements,
          quick_notes: quickNotes,
          star_answers: starAnswers,
        });
        setPrep(saved);
        setSaveState("saved");
        if (explicit) {
          setTargets((prev) =>
            prev.map((t) =>
              t.id === selectedTargetId ? { ...t, interview_at: isoInterview } : t
            )
          );
        }
      } catch {
        setSaveState("error");
      }
    },
    [
      selectedTargetId,
      interviewAtInput,
      companyBrief,
      roleRequirements,
      quickNotes,
      starAnswers,
    ]
  );

  // Debounced auto-save for notes, brief, requirements, and STAR responses
  useEffect(() => {
    if (skipNextAutosave.current || !selectedTargetId || !auth.authorized) {
      return;
    }
    const timer = window.setTimeout(() => {
      void persistPrep(false);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [
    selectedTargetId,
    auth.authorized,
    companyBrief,
    roleRequirements,
    quickNotes,
    starAnswers,
    interviewAtInput,
    persistPrep,
  ]);

  const handleFollowupStatus = async (
    targetId: string,
    nextStatus: FunnelStage
  ) => {
    setUpdatingFollowupId(targetId);
    try {
      const updated = await careerOsApi.updateTarget(targetId, {
        status: nextStatus,
      });
      setTargets((prev) => prev.map((t) => (t.id === targetId ? updated : t)));
      setFollowups((prev) =>
        prev.filter((item) => item.target.id !== targetId)
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setSaveState("error");
      }
    } finally {
      setUpdatingFollowupId(null);
    }
  };

  const categoryQuestions = useMemo(
    () =>
      INTERVIEW_QUESTION_BANK.filter((q) => q.category === activeCategory),
    [activeCategory]
  );

  const interviewTargets = useMemo(() => {
    const interviews = targets.filter((t) => t.status === "Interview");
    const others = targets.filter((t) => t.status !== "Interview");
    return [...interviews, ...others];
  }, [targets]);

  if (loading && targets.length === 0) {
    return <PageSkeleton rows={4} />;
  }

  const effectiveInterviewIso = interviewAtInput
    ? new Date(interviewAtInput).toISOString()
    : prep?.interview_at ?? selectedTarget?.interview_at ?? null;
  const countdown = formatInterviewCountdown(effectiveInterviewIso, nowMs);

  return (
    <div className="space-y-5">
      {/* Smart Follow-Up Radar */}
      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
              Smart Follow-Up Radar
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Flags Sent targets exceeding 7d (Corporate) or 10–14d (Academic) reply windows.
            </p>
          </div>
          <StatusBadge tone={followups.length > 0 ? "amber" : "emerald"}>
            {followups.length} overdue
          </StatusBadge>
        </div>

        {followups.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="h-5 w-5 text-emerald-600" />}
            title="Zero overdue follow-ups"
            description="All sent applications and academic outreach threads are currently within their response threshold."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {followups.map((item) => (
              <div
                key={item.target.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200/90 bg-amber-50/40 p-3.5 text-xs dark:border-amber-500/30 dark:bg-amber-950/15"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">
                        {item.target.name}
                      </p>
                      <p className="truncate text-slate-600 dark:text-zinc-300">
                        {item.target.role_title} · {item.target.country}
                      </p>
                    </div>
                    <StatusBadge tone="amber">
                      +{item.overdue_by_days}d overdue
                    </StatusBadge>
                  </div>
                  <p className="mt-1.5 font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                    Sent {item.days_since_sent}d ago (threshold:{" "}
                    {item.threshold_days}d) ·{" "}
                    {item.target.contact_email || "No email"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-amber-200/70 pt-2.5 dark:border-amber-500/20">
                  <Link
                    href={`/linter?targetId=${encodeURIComponent(item.target.id)}`}
                    className="inline-flex h-7 items-center gap-1 rounded-md bg-indigo-600 px-2.5 text-[11px] font-medium text-white hover:bg-indigo-700"
                  >
                    <FileCheck2 className="h-3 w-3" />
                    Draft Follow-Up
                  </Link>
                  <button
                    type="button"
                    disabled={updatingFollowupId === item.target.id}
                    onClick={() =>
                      void handleFollowupStatus(item.target.id, "Replied")
                    }
                    className="inline-flex h-7 items-center rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                  >
                    Mark Replied
                  </button>
                  <button
                    type="button"
                    disabled={updatingFollowupId === item.target.id}
                    onClick={() =>
                      void handleFollowupStatus(item.target.id, "Archived")
                    }
                    className="inline-flex h-7 items-center rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-500 hover:text-rose-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400"
                  >
                    Archive
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Interview Prep Workspace */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center dark:border-zinc-800">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
              Interview Prep Workspace
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Live countdown, company/lab dossier, engineering STAR bank, and auto-saved scratchpad.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={countdown.tone} className="font-mono">
              <Clock className="h-3 w-3" />
              {countdown.label}
            </StatusBadge>

            <StatusBadge
              tone={
                saveState === "saving"
                  ? "indigo"
                  : saveState === "saved"
                    ? "emerald"
                    : saveState === "error"
                      ? "rose"
                      : "neutral"
              }
            >
              {saveState === "saving" && (
                <Loader2 className="h-3 w-3 animate-spin" />
              )}
              {saveState === "saving"
                ? "Saving..."
                : saveState === "saved"
                  ? "Saved"
                  : saveState === "error"
                    ? "Save Failed"
                    : "Auto-Save Ready"}
            </StatusBadge>
          </div>
        </div>

        {/* Target Selector & Schedule Input */}
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-7">
            <label
              htmlFor="prep-target-select"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
            >
              Active Prep Target
            </label>
            <select
              id="prep-target-select"
              value={selectedTargetId}
              onChange={(e) => setSelectedTargetId(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            >
              {interviewTargets.length === 0 && (
                <option value="">No targets available</option>
              )}
              {interviewTargets.map((t) => (
                <option key={t.id} value={t.id}>
                  [{t.status}] {t.name} — {t.role_title} ({t.country})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="prep-interview-datetime"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
            >
              Interview Date & Time
            </label>
            <input
              id="prep-interview-datetime"
              type="datetime-local"
              value={interviewAtInput}
              onChange={(e) => setInterviewAtInput(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div className="flex items-end md:col-span-2">
            <button
              id="save-interview-prep-button"
              type="button"
              onClick={() => void persistPrep(true)}
              disabled={!selectedTargetId || saveState === "saving"}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              Save Now
            </button>
          </div>
        </div>

        {selectedTarget && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
            <StatusBadge
              tone={
                selectedTarget.track === "corporate" ? "indigo" : "emerald"
              }
            >
              {selectedTarget.track === "corporate" ? (
                <Briefcase className="h-3 w-3" />
              ) : (
                <GraduationCap className="h-3 w-3" />
              )}
              {selectedTarget.track === "corporate"
                ? "Corporate Engineering"
                : "2027 PhD / Scholarship"}
            </StatusBadge>
            <span>
              Contact: {selectedTarget.contact_name || "Panel"} (
              <span className="font-mono">
                {selectedTarget.contact_email || "N/A"}
              </span>
              )
            </span>
            {prep?.updated_at && (
              <span className="font-mono text-[11px]">
                · Last synced: {formatUtcShort(prep.updated_at)}
              </span>
            )}
          </div>
        )}

        {/* Company Brief + Role Requirements + Scratchpad */}
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div>
              <label
                htmlFor="prep-company-brief"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Company / Research Lab Brief
              </label>
              <textarea
                id="prep-company-brief"
                rows={4}
                value={companyBrief}
                onChange={(e) => setCompanyBrief(e.target.value)}
                placeholder="Products, plant equipment, research papers, or lab focus..."
                className="w-full rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="prep-role-requirements"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Role Requirements & Key Metrics
              </label>
              <textarea
                id="prep-role-requirements"
                rows={4}
                value={roleRequirements}
                onChange={(e) => setRoleRequirements(e.target.value)}
                placeholder="Core responsibilities, tolerances, simulation tools, or KPI expectations..."
                className="w-full rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="prep-quick-notes"
                className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                <NotebookPen className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                Auto-Saving Quick-Notes Scratchpad
              </label>
              <textarea
                id="prep-quick-notes"
                rows={5}
                value={quickNotes}
                onChange={(e) => setQuickNotes(e.target.value)}
                placeholder="Live questions to ask panel, salary/stipend bands, follow-up points (auto-saves every 700ms)..."
                className="w-full rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          {/* STAR & Technical Question Bank */}
          <div className="lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-300">
                    STAR & Technical Question Bank
                  </h3>
                </div>
                <CalendarClock className="h-4 w-4 text-slate-400" />
              </div>

              {/* Discipline Tabs */}
              <div className="mb-3 flex flex-wrap gap-1.5">
                {QUESTION_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors",
                      activeCategory === cat
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-500/15 dark:text-indigo-300"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                    )}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Accordion Prompts */}
              <div className="space-y-2.5">
                {categoryQuestions.map((q) => {
                  const open = expandedQuestionId === q.id;
                  const draftAnswer = starAnswers[q.id] ?? "";
                  return (
                    <div
                      key={q.id}
                      className="rounded-lg border border-slate-200 bg-white dark:border-zinc-800 dark:bg-[#111216]"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedQuestionId(open ? null : q.id)
                        }
                        className="flex w-full items-start justify-between gap-3 p-3 text-left text-xs font-medium text-slate-900 dark:text-zinc-100"
                      >
                        <span>{q.prompt}</span>
                        {open ? (
                          <ChevronUp className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        ) : (
                          <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        )}
                      </button>

                      {open && (
                        <div className="space-y-2.5 border-t border-slate-100 px-3 pt-2.5 pb-3 text-xs dark:border-zinc-800">
                          <div className="rounded-md bg-slate-50 p-2.5 dark:bg-zinc-900/70">
                            <p className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-400">
                              STAR Framing Cue
                            </p>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-700 dark:text-zinc-300">
                              {q.starFocus}
                            </p>
                            <p className="mt-1.5 font-mono text-[10px] text-slate-500 dark:text-zinc-400">
                              Anchor: {q.technicalAnchor}
                            </p>
                          </div>

                          <div>
                            <label
                              htmlFor={`star-answer-${q.id}`}
                              className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-zinc-400"
                            >
                              Your Tailored Response Outline (Auto-Saved)
                            </label>
                            <textarea
                              id={`star-answer-${q.id}`}
                              rows={3}
                              value={draftAnswer}
                              onChange={(e) =>
                                setStarAnswers((prev) => ({
                                  ...prev,
                                  [q.id]: e.target.value,
                                }))
                              }
                              placeholder="Draft concrete metrics, CAD/CFD evidence, or plant context for this question..."
                              className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
