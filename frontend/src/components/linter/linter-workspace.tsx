"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileCheck2,
  Loader2,
  Lock,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useAppContext } from "@/components/providers/app-provider";
import { Card, StatusBadge, cn } from "@/components/ui/primitives";
import { ApiError, careerOsApi } from "@/lib/api";
import {
  ATTACHMENT_CHECKLISTS,
  buildCleanSampleDraft,
  getPublicConfig,
} from "@/lib/config";
import { buildHighlightedSegments } from "@/lib/linter-preview";
import type {
  LinterEvaluateResponse,
  LinterIssue,
  TargetRecord,
  TrackType,
} from "@/types/careeros";

export function LinterWorkspace() {
  const searchParams = useSearchParams();
  const initialTargetParam = searchParams.get("targetId") ?? "";

  const { auth, settings, quotaStatus, setQuotaSnapshot } = useAppContext();

  const [targets, setTargets] = useState<TargetRecord[]>([]);
  const [selectedTargetId, setSelectedTargetId] = useState(initialTargetParam);
  const [track, setTrack] = useState<TrackType>("corporate");

  const [minWordsOverride, setMinWordsOverride] = useState<number | null>(null);
  const [maxWordsOverride, setMaxWordsOverride] = useState<number | null>(null);

  const minWords = minWordsOverride ?? settings?.linter_min_words ?? 130;
  const maxWords = maxWordsOverride ?? settings?.linter_max_words ?? 185;

  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [checkedFiles, setCheckedFiles] = useState<string[]>([]);

  const [linterResult, setLinterResult] =
    useState<LinterEvaluateResponse | null>(null);
  const [linting, setLinting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [copied, setCopied] = useState(false);

  const [notice, setNotice] = useState<{
    tone: "emerald" | "rose" | "indigo";
    message: string;
  } | null>(null);

  const subjectInputRef = useRef<HTMLInputElement | null>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!auth.authorized) return;
    let cancelled = false;

    const init = async () => {
      try {
        const list = await careerOsApi.getTargets();
        if (cancelled) return;
        setTargets(list);

        const preferredTarget =
          list.find(
            (t) =>
              t.visa_verdict === "PASS" &&
              (t.status === "Drafted" ||
                t.status === "Filtered" ||
                t.status === "Discovered")
          ) ?? list[0];

        const resolvedId =
          initialTargetParam && list.some((t) => t.id === initialTargetParam)
            ? initialTargetParam
            : preferredTarget?.id ?? "";

        if (resolvedId) {
          setSelectedTargetId(resolvedId);
          const match = list.find((t) => t.id === resolvedId);
          if (match) {
            setTrack(match.track);
          }
          const drafts = await careerOsApi
            .getDrafts(resolvedId)
            .catch(() => []);
          if (!cancelled && drafts.length > 0) {
            const existing = drafts[0];
            setTrack(existing.track);
            setSubject(existing.subject);
            setBody(existing.body);
            setCheckedFiles(existing.attachments_confirmed);
          }
        }
      } catch {
        // Offline banner handled globally
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [auth.authorized, initialTargetParam]);

  const selectedTarget = useMemo(
    () => targets.find((t) => t.id === selectedTargetId) ?? null,
    [targets, selectedTargetId]
  );

  const handleSelectTarget = async (nextId: string) => {
    setSelectedTargetId(nextId);
    setNotice(null);
    const match = targets.find((t) => t.id === nextId);
    if (match) {
      setTrack(match.track);
    }
    if (!nextId) return;
    try {
      const drafts = await careerOsApi.getDrafts(nextId);
      if (drafts.length > 0) {
        setTrack(drafts[0].track);
        setSubject(drafts[0].subject);
        setBody(drafts[0].body);
        setCheckedFiles(drafts[0].attachments_confirmed);
      } else {
        setCheckedFiles([]);
      }
    } catch {
      // Ignore draft fetch error if none exists
    }
  };

  // Debounced server evaluation via POST /api/v1/linter/evaluate
  useEffect(() => {
    if (!auth.authorized || (!subject.trim() && !body.trim())) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLinting(true);
      try {
        const res = await careerOsApi.evaluateLinter({
          track,
          subject,
          body,
          min_words: minWords,
          max_words: maxWords,
          target_id: selectedTargetId || undefined,
        });
        if (!cancelled) {
          setLinterResult(res);
        }
      } catch {
        // Keep last result if backend unreachable
      } finally {
        if (!cancelled) {
          setLinting(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [auth.authorized, track, subject, body, minWords, maxWords, selectedTargetId]);

  const effectiveLinterResult =
    !subject.trim() && !body.trim() ? null : linterResult;

  const localWordCount = useMemo(() => {
    const trimmed = body.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [body]);

  const localParagraphCount = useMemo(() => {
    const trimmed = body.trim();
    if (!trimmed) return 0;
    return trimmed
      .split(/\n\s*\n/)
      .filter((p) => p.trim().length > 0).length;
  }, [body]);

  const displayWordCount = effectiveLinterResult?.word_count ?? localWordCount;
  const displayParagraphCount =
    effectiveLinterResult?.paragraph_count ?? localParagraphCount;

  const subjectSegments = useMemo(
    () =>
      buildHighlightedSegments(
        subject,
        effectiveLinterResult?.issues ?? [],
        "subject"
      ),
    [subject, effectiveLinterResult]
  );

  const bodySegments = useMemo(
    () =>
      buildHighlightedSegments(body, effectiveLinterResult?.issues ?? [], "body"),
    [body, effectiveLinterResult]
  );

  const checklist = ATTACHMENT_CHECKLISTS[track];
  const checklistComplete = checklist.every((item) =>
    checkedFiles.includes(item.id)
  );

  const quotaLocked =
    Boolean(quotaStatus?.is_locked) ||
    (quotaStatus !== null &&
      quotaStatus.used_last_24h >= quotaStatus.lock_threshold);

  const visaBlocked =
    selectedTarget?.visa_verdict === "BLOCK" ||
    selectedTarget?.visa_verdict === "SKIP" ||
    selectedTarget?.visa_verdict === "BLOCK/SKIP";

  const canDispatch =
    Boolean(selectedTargetId) &&
    Boolean(effectiveLinterResult?.passed) &&
    checklistComplete &&
    !visaBlocked &&
    !quotaLocked &&
    !dispatching;

  const toggleAttachment = (id: string) => {
    setCheckedFiles((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleInsertCleanSample = () => {
    const linkedin =
      settings?.profile_linkedin_url || getPublicConfig().profileLinkedinUrl;
    const sample = buildCleanSampleDraft(
      track,
      linkedin,
      selectedTarget?.name,
      selectedTarget?.role_title
    );
    setSubject(sample.subject);
    setBody(sample.body);
    setNotice({
      tone: "indigo",
      message: `Inserted clean 3-paragraph ${track} sample with LinkedIn link.`,
    });
  };

  const handleCopyPlainText = async () => {
    const fullText = subject.trim()
      ? `Subject: ${subject.trim()}\n\n${body.trim()}`
      : body.trim();
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setNotice({
        tone: "rose",
        message: "Clipboard access denied by browser.",
      });
    }
  };

  const focusIssueSpan = (issue: LinterIssue) => {
    const el =
      issue.field === "subject"
        ? subjectInputRef.current
        : bodyTextareaRef.current;
    if (!el) return;
    el.focus();
    if (
      typeof issue.start_offset === "number" &&
      typeof issue.end_offset === "number" &&
      issue.end_offset > issue.start_offset
    ) {
      el.setSelectionRange(issue.start_offset, issue.end_offset);
    }
  };

  const handleSaveDraft = async () => {
    if (!selectedTargetId) {
      setNotice({
        tone: "rose",
        message: "Select a pipeline target before saving a draft.",
      });
      return;
    }
    setSavingDraft(true);
    setNotice(null);
    try {
      await careerOsApi.putDraft(selectedTargetId, {
        track,
        subject,
        body,
        attachments_confirmed: checkedFiles,
        linter_passed: Boolean(linterResult?.passed),
      });
      setNotice({
        tone: "emerald",
        message: "Draft and attachment checklist saved cleanly.",
      });
    } catch (err) {
      setNotice({
        tone: "rose",
        message:
          err instanceof ApiError ? err.detail : "Failed to save draft.",
      });
    } finally {
      setSavingDraft(false);
    }
  };

  const handleDispatch = async () => {
    if (!canDispatch || !selectedTargetId) return;
    setDispatching(true);
    setNotice(null);
    try {
      const res = await careerOsApi.dispatchWebhook({
        target_id: selectedTargetId,
        subject,
        body,
        track,
        attachments_confirmed: checkedFiles,
        dry_run: settings?.dry_run_mode ?? true,
      });
      if (res.quota_status) {
        setQuotaSnapshot(res.quota_status);
      }
      setNotice({
        tone: res.dispatched ? "emerald" : "rose",
        message: res.message,
      });
    } catch (err) {
      setNotice({
        tone: "rose",
        message:
          err instanceof ApiError ? err.detail : "n8n dispatch gate rejected request.",
      });
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Controls Bar */}
      <Card className="p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-4">
            <label
              htmlFor="linter-target-select"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
            >
              Target Record
            </label>
            <select
              id="linter-target-select"
              value={selectedTargetId}
              onChange={(e) => void handleSelectTarget(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="">-- Select target (or lint standalone) --</option>
              {targets.map((target) => (
                <option key={target.id} value={target.id}>
                  {target.name} — {target.role_title} ({target.country})
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300">
              Email Track
            </span>
            <div className="grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-100/70 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
              {(["corporate", "scholarship"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTrack(t);
                    setCheckedFiles([]);
                  }}
                  className={cn(
                    "h-8 rounded-md px-2 text-xs font-medium transition-colors",
                    track === t
                      ? "bg-white text-slate-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100"
                      : "text-slate-600 dark:text-zinc-400"
                  )}
                >
                  {t === "corporate" ? "Corporate" : "Scholarship"}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-zinc-300">
                Word-Count Tolerance
              </span>
              <span className="font-mono text-slate-600 tabular-nums dark:text-zinc-400">
                {minWords} – {maxWords} words
              </span>
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-3">
              <label className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
                <span>Min</span>
                <input
                  id="linter-min-words-slider"
                  type="range"
                  min={100}
                  max={160}
                  step={5}
                  value={minWords}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setMinWordsOverride(Math.min(next, maxWords - 15));
                  }}
                  className="w-full accent-indigo-600"
                />
              </label>
              <label className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
                <span>Max</span>
                <input
                  id="linter-max-words-slider"
                  type="range"
                  min={150}
                  max={240}
                  step={5}
                  value={maxWords}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setMaxWordsOverride(Math.max(next, minWords + 15));
                  }}
                  className="w-full accent-indigo-600"
                />
              </label>
            </div>
          </div>
        </div>
      </Card>

      {notice && (
        <div
          className={cn(
            "flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs",
            notice.tone === "emerald"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-200"
              : notice.tone === "rose"
                ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200"
                : "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-950/30 dark:text-indigo-200"
          )}
        >
          <span className="font-medium">{notice.message}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Editor + Diagnostics Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Plain-Text Editor & Highlighted Span Inspector */}
        <div className="space-y-4 lg:col-span-7">
          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
                  Plain-Text Outreach Editor
                </h2>
                {linting && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  id="insert-clean-sample-button"
                  type="button"
                  onClick={handleInsertCleanSample}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Insert Clean Sample
                </button>
                <button
                  id="copy-clean-plain-text-button"
                  type="button"
                  onClick={() => void handleCopyPlainText()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <ClipboardCopy className="h-3.5 w-3.5" />
                  )}
                  {copied ? "Copied" : "Copy Clean Plain Text"}
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="linter-subject-input"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Subject Line
                </label>
                <input
                  id="linter-subject-input"
                  ref={subjectInputRef}
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Concise, role-specific subject line (no emojis or clickbait)"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="linter-body-textarea"
                    className="font-medium text-slate-700 dark:text-zinc-300"
                  >
                    Email Body (Strict Plain Text, 3 Paragraphs)
                  </label>
                  <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                    <StatusBadge
                      tone={
                        displayWordCount >= minWords &&
                        displayWordCount <= maxWords
                          ? "emerald"
                          : "amber"
                      }
                    >
                      {displayWordCount} words
                    </StatusBadge>
                    <StatusBadge
                      tone={
                        displayParagraphCount === 3
                          ? "emerald"
                          : displayParagraphCount === 0
                            ? "neutral"
                            : "amber"
                      }
                    >
                      {displayParagraphCount} / 3 paragraphs
                    </StatusBadge>
                  </div>
                </div>
                <textarea
                  id="linter-body-textarea"
                  ref={bodyTextareaRef}
                  rows={10}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write 3 concise plain-text paragraphs (130–185 words). Avoid .pdf mentions, Markdown formatting, AI clichés, and BDT/৳ mentions."
                  className="w-full rounded-lg border border-slate-200 bg-white p-3 font-sans text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>
            </div>
          </Card>

          {/* Highlighted Offending Span Inspector */}
          <Card className="p-4 sm:p-5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                  Highlighted Offending Span Inspector
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-zinc-500">
                  Violating phrases (e.g. .pdf, 1-page, unmodified, clichés, Markdown, BDT) highlight directly below.
                </p>
              </div>
              {effectiveLinterResult && (
                <StatusBadge
                  tone={effectiveLinterResult.issues.length === 0 ? "emerald" : "rose"}
                >
                  {effectiveLinterResult.issues.length} flagged spans
                </StatusBadge>
              )}
            </div>

            {!subject && !body ? (
              <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-zinc-800 dark:text-zinc-500">
                Type or insert a sample draft above to inspect offending character spans.
              </p>
            ) : (
              <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs leading-relaxed dark:border-zinc-800 dark:bg-zinc-900/50">
                {subject && (
                  <div className="border-b border-slate-200 pb-2 dark:border-zinc-800">
                    <span className="mr-1.5 font-mono text-[10px] font-semibold uppercase text-slate-400">
                      SUBJ:
                    </span>
                    {subjectSegments.map((seg, idx) =>
                      seg.issue ? (
                        <button
                          key={`${seg.start}-${idx}`}
                          type="button"
                          onClick={() => focusIssueSpan(seg.issue!)}
                          title={seg.issue.message}
                          className="mx-0.5 inline rounded bg-rose-100 px-1 py-0.5 font-medium text-rose-800 underline decoration-rose-500 decoration-wavy underline-offset-2 dark:bg-rose-500/20 dark:text-rose-200"
                        >
                          {seg.text}
                        </button>
                      ) : (
                        <span key={`${seg.start}-${idx}`}>{seg.text}</span>
                      )
                    )}
                  </div>
                )}

                <div className="whitespace-pre-wrap text-slate-800 dark:text-zinc-200">
                  {bodySegments.map((seg, idx) =>
                    seg.issue ? (
                      <button
                        key={`${seg.start}-${idx}`}
                        type="button"
                        onClick={() => focusIssueSpan(seg.issue!)}
                        title={`${seg.issue.rule_id}: ${seg.issue.message}`}
                        className={cn(
                          "inline rounded px-1 py-0.5 font-medium underline decoration-wavy underline-offset-2",
                          seg.issue.severity === "error"
                            ? "bg-rose-100 text-rose-900 decoration-rose-500 dark:bg-rose-500/25 dark:text-rose-200"
                            : "bg-amber-100 text-amber-900 decoration-amber-500 dark:bg-amber-500/25 dark:text-amber-200"
                        )}
                      >
                        {seg.text}
                      </button>
                    ) : (
                      <span key={`${seg.start}-${idx}`}>{seg.text}</span>
                    )
                  )}
                </div>
              </div>
            )}
          </Card>
        </div>

        {/* Right: Rule Breakdown + Attachment Gatekeeper + n8n Dispatch */}
        <div className="space-y-4 lg:col-span-5">
          {/* Linter Pass/Fail Card */}
          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
                Email Craft Audit
              </h2>
              {effectiveLinterResult ? (
                <StatusBadge
                  tone={effectiveLinterResult.passed ? "emerald" : "rose"}
                >
                  {effectiveLinterResult.passed ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <XCircle className="h-3 w-3" />
                  )}
                  {effectiveLinterResult.passed ? "PASS" : "FAIL"}
                </StatusBadge>
              ) : (
                <StatusBadge tone="neutral">Waiting</StatusBadge>
              )}
            </div>

            {effectiveLinterResult?.checks && effectiveLinterResult.checks.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {effectiveLinterResult.checks.map((chk) => (
                  <div
                    key={chk.rule_id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-slate-200/80 px-3 py-2 text-xs dark:border-zinc-800"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800 dark:text-zinc-200">
                        {chk.label}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                        {chk.detail}
                      </p>
                    </div>
                    <StatusBadge tone={chk.passed ? "emerald" : "rose"}>
                      {chk.passed ? "OK" : "FAIL"}
                    </StatusBadge>
                  </div>
                ))}
              </div>
            )}

            {effectiveLinterResult && effectiveLinterResult.issues.length > 0 && (
              <div className="mt-3 space-y-1.5 border-t border-slate-200 pt-3 dark:border-zinc-800">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  Detected Violations (Click to Select)
                </p>
                {effectiveLinterResult.issues.map((issue, idx) => (
                  <button
                    key={`${issue.rule_id}-${idx}`}
                    type="button"
                    onClick={() => focusIssueSpan(issue)}
                    className="flex w-full items-start gap-2 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-left text-xs text-rose-900 hover:bg-rose-100/70 dark:border-rose-500/30 dark:bg-rose-950/20 dark:text-rose-200"
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                    <div className="min-w-0">
                      <p className="font-medium">{issue.message}</p>
                      {issue.matched_text && (
                        <p className="mt-0.5 font-mono text-[11px] opacity-80">
                          Matched: &ldquo;{issue.matched_text}&rdquo;
                          {issue.start_offset !== null &&
                            ` @ offset ${issue.start_offset}`}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Card>

          {/* Attachment Gatekeeper */}
          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
                  Attachment Gatekeeper
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  {track === "corporate"
                    ? "Corporate track requires 2 verified files."
                    : "2027 PhD / Scholarship track requires 3 verified files."}
                </p>
              </div>
              <StatusBadge tone={checklistComplete ? "emerald" : "amber"}>
                {checkedFiles.length} / {checklist.length}
              </StatusBadge>
            </div>

            <div className="space-y-2">
              {checklist.map((item) => {
                const checked = checkedFiles.includes(item.id);
                return (
                  <label
                    key={item.id}
                    className={cn(
                      "flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-xs transition-colors",
                      checked
                        ? "border-emerald-300 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-950/20"
                        : "border-slate-200 bg-white hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900/50"
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAttachment(item.id)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-600"
                    />
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-zinc-100">
                        {item.label}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                        {item.detail}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>

            {/* Dispatch Safety Summary & Actions */}
            <div className="mt-4 space-y-2.5 border-t border-slate-200 pt-4 dark:border-zinc-800">
              {visaBlocked && selectedTarget && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Target blocked ({selectedTarget.visa_verdict}):{" "}
                    {selectedTarget.visa_reason ||
                      "Ineligible jurisdiction or Europass mandate."}
                  </span>
                </div>
              )}

              {quotaLocked && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Dispatch hard-locked: rolling 24h quota reached{" "}
                    {quotaStatus?.used_last_24h} / {quotaStatus?.hard_cap}.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  id="save-draft-button"
                  type="button"
                  onClick={() => void handleSaveDraft()}
                  disabled={savingDraft || !selectedTargetId}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  {savingDraft ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save Draft
                </button>

                <button
                  id="dispatch-n8n-gate-button"
                  type="button"
                  onClick={() => void handleDispatch()}
                  disabled={!canDispatch}
                  className={cn(
                    "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium text-white transition-colors",
                    canDispatch
                      ? "bg-indigo-600 hover:bg-indigo-700"
                      : "cursor-not-allowed bg-slate-300 text-slate-600 dark:bg-zinc-800 dark:text-zinc-500"
                  )}
                >
                  {dispatching ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : canDispatch ? (
                    <Send className="h-3.5 w-3.5" />
                  ) : (
                    <Lock className="h-3.5 w-3.5" />
                  )}
                  {dispatching
                    ? "Dispatching..."
                    : settings?.dry_run_mode !== false
                      ? "Dispatch via n8n (Dry-Run)"
                      : "Dispatch via n8n Gate"}
                </button>
              </div>

              {!canDispatch && (
                <p className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                  <FileCheck2 className="h-3.5 w-3.5 shrink-0" />
                  Unlock requires: Target eligible + Linter PASS +{" "}
                  {checklist.length} Attachments + Quota &lt;{" "}
                  {quotaStatus?.lock_threshold ?? 351}.
                </p>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
