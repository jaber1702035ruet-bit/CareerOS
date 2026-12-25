"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Plus,
  SearchCheck,
  ShieldAlert,
  X,
} from "lucide-react";
import { StatusBadge, cn, formatUtcShort } from "@/components/ui/primitives";
import { ApiError, careerOsApi } from "@/lib/api";
import { BANGLADESH_TAGS, CORPORATE_ROLE_CATEGORIES } from "@/lib/config";
import type {
  DuplicateCheckResponse,
  TargetCreateRequest,
  TargetRecord,
  TrackType,
  VisaEvaluateResponse,
} from "@/types/careeros";

interface AddTargetDrawerProps {
  open: boolean;
  onClose: () => void;
  onCreated: (created: TargetRecord) => void;
}

export function AddTargetDrawer({
  open,
  onClose,
  onCreated,
}: AddTargetDrawerProps) {
  const [track, setTrack] = useState<TrackType>("corporate");
  const [name, setName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [country, setCountry] = useState("Germany");
  const [jobUrl, setJobUrl] = useState("");
  const [roleCategory, setRoleCategory] = useState<string>(
    CORPORATE_ROLE_CATEGORIES[0]
  );
  const [jobDescription, setJobDescription] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [notes, setNotes] = useState("");

  const [dupResult, setDupResult] = useState<DuplicateCheckResponse | null>(null);
  const [checkingDup, setCheckingDup] = useState(false);

  const [visaResult, setVisaResult] = useState<VisaEvaluateResponse | null>(null);
  const [checkingVisa, setCheckingVisa] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Instant Duplicate Radar debounce on name / email / URL changes
  useEffect(() => {
    if (!open) return;
    const trimmedName = name.trim();
    const trimmedEmail = contactEmail.trim();
    const trimmedUrl = jobUrl.trim();
    if (trimmedName.length < 2 && trimmedEmail.length < 4 && trimmedUrl.length < 6) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setCheckingDup(true);
      try {
        const res = await careerOsApi.checkDuplicates({
          name: trimmedName || undefined,
          contact_email: trimmedEmail || undefined,
          job_url: trimmedUrl || undefined,
          role_title: roleTitle.trim() || undefined,
          track,
        });
        if (!cancelled) {
          setDupResult(res);
        }
      } catch {
        // Keep silent during typing if backend is offline
      } finally {
        if (!cancelled) {
          setCheckingDup(false);
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, name, contactEmail, jobUrl, roleTitle, track]);

  // Auto Visa Pre-Filter evaluation on Corporate track
  useEffect(() => {
    if (!open || track !== "corporate") {
      return;
    }
    const trimmedCountry = country.trim();
    if (trimmedCountry.length < 2) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setCheckingVisa(true);
      try {
        const res = await careerOsApi.evaluateVisa({
          country: trimmedCountry,
          job_description: jobDescription.trim(),
          role_category: roleCategory,
          tags,
          track,
        });
        if (!cancelled) {
          setVisaResult(res);
        }
      } catch {
        // Silent if offline
      } finally {
        if (!cancelled) {
          setCheckingVisa(false);
        }
      }
    }, 400);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, track, country, jobDescription, roleCategory, tags]);

  if (!open) {
    return null;
  }

  const toggleTag = (tag: string) => {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const resetForm = () => {
    setName("");
    setContactName("");
    setContactEmail("");
    setRoleTitle("");
    setCountry("Germany");
    setJobUrl("");
    setRoleCategory(CORPORATE_ROLE_CATEGORIES[0]);
    setJobDescription("");
    setTags([]);
    setNotes("");
    setDupResult(null);
    setVisaResult(null);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim() || !roleTitle.trim() || !country.trim()) {
      setError("Organization/Lab, Role/Topic, and Country are required.");
      return;
    }

    setSubmitting(true);
    try {
      const payload: TargetCreateRequest = {
        track,
        name: name.trim(),
        contact_name: contactName.trim(),
        contact_email: contactEmail.trim(),
        role_title: roleTitle.trim(),
        country: country.trim(),
        job_url: jobUrl.trim(),
        status: "Discovered",
        source: "Manual",
        job_description: jobDescription.trim(),
        role_category: roleCategory,
        tags,
        notes: notes.trim(),
        duplicate_override: Boolean(dupResult?.is_duplicate),
      };
      const created = await careerOsApi.createTarget(payload);
      onCreated(created);
      resetForm();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Failed to create target.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const visaTone =
    visaResult?.verdict === "PASS"
      ? "emerald"
      : visaResult?.verdict === "BLOCK" || visaResult?.verdict === "BLOCK/SKIP"
        ? "rose"
        : "amber";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-target-title"
    >
      <div className="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#111216]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-zinc-800">
          <div>
            <h2
              id="add-target-title"
              className="text-base font-semibold tracking-tight text-slate-900 dark:text-zinc-100"
            >
              Add Outreach Target
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Instant Duplicate Radar & Corporate Visa Pre-Filter run live.
            </p>
          </div>
          <button
            id="close-add-target-drawer"
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-4 overflow-y-auto px-5 py-4"
        >
          {/* Track Toggle */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-zinc-300">
              Pipeline Track
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTrack("corporate")}
                className={cn(
                  "rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors",
                  track === "corporate"
                    ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-500/15 dark:text-indigo-300"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                )}
              >
                Corporate Engineering
              </button>
              <button
                type="button"
                onClick={() => {
                  setTrack("scholarship");
                  setVisaResult(null);
                }}
                className={cn(
                  "rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors",
                  track === "scholarship"
                    ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-500/15 dark:text-indigo-300"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                )}
              >
                2027 PhD / Scholarship
              </button>
            </div>
          </div>

          {/* Instant Duplicate Radar Banner */}
          {(checkingDup || dupResult) && (
            <div
              className={cn(
                "rounded-lg border p-3 text-xs",
                dupResult?.is_duplicate
                  ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200"
                  : "border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/20 dark:text-emerald-300"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold">
                  {checkingDup ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : dupResult?.is_duplicate ? (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  ) : (
                    <SearchCheck className="h-3.5 w-3.5" />
                  )}
                  {checkingDup
                    ? "Scanning Duplicate Radar..."
                    : dupResult?.is_duplicate
                      ? `Duplicate Radar Alert (${dupResult.confidence.toUpperCase()})`
                      : "Duplicate Radar Clear"}
                </span>
              </div>
              {dupResult && (
                <p className="mt-1 opacity-90">{dupResult.message}</p>
              )}
              {dupResult?.matches && dupResult.matches.length > 0 && (
                <ul className="mt-2 space-y-1.5 border-t border-amber-200/80 pt-2 dark:border-amber-500/30">
                  {dupResult.matches.map((match) => (
                    <li
                      key={match.id}
                      className="rounded bg-white/80 px-2.5 py-1.5 text-[11px] dark:bg-zinc-900/70"
                    >
                      <div className="flex items-center justify-between gap-2 font-medium">
                        <span>
                          {match.name} — {match.contact_email || "No email"}
                        </span>
                        <StatusBadge tone="amber">{match.status}</StatusBadge>
                      </div>
                      <p className="mt-0.5 text-slate-600 dark:text-zinc-400">
                        Source: {match.source} · Last Contact:{" "}
                        {formatUtcShort(match.last_contacted_at)} ·{" "}
                        {match.match_reason}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="target-org-input"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                {track === "corporate"
                  ? "Company Name *"
                  : "University / Lab *"}
              </label>
              <input
                id="target-org-input"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  track === "corporate"
                    ? "e.g. Bosch Manufacturing GmbH"
                    : "e.g. TU Delft Thermal Lab"
                }
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
            <div>
              <label
                htmlFor="target-country-input"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Country *
              </label>
              <input
                id="target-country-input"
                type="text"
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="e.g. Germany, Netherlands, Bangladesh"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="target-contact-name"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Contact / Professor Name
              </label>
              <input
                id="target-contact-name"
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="e.g. Dr. Lukas Weber"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
            <div>
              <label
                htmlFor="target-contact-email"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Contact Email
              </label>
              <input
                id="target-contact-email"
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="hiring@company.example.com"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="target-role-title"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                {track === "corporate" ? "Role Title *" : "PhD / Research Topic *"}
              </label>
              <input
                id="target-role-title"
                type="text"
                required
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder={
                  track === "corporate"
                    ? "Manufacturing Process Engineer"
                    : "Conjugate Heat Transfer PhD"
                }
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
            <div>
              <label
                htmlFor="target-role-category"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Engineering Discipline
              </label>
              <select
                id="target-role-category"
                value={roleCategory}
                onChange={(e) => setRoleCategory(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              >
                {CORPORATE_ROLE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="target-job-url"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
            >
              Job Circular / Lab URL (Checked by Duplicate Radar)
            </label>
            <input
              id="target-job-url"
              type="url"
              value={jobUrl}
              onChange={(e) => setJobUrl(e.target.value)}
              placeholder="https://company.example/careers/process-engineer"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div>
            <label
              htmlFor="target-jd"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
            >
              Job Description / Call Abstract (Checked for Europass & Visa Triggers)
            </label>
            <textarea
              id="target-jd"
              rows={3}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Paste key requirements, visa sponsorship note, or lab research summary..."
              className="w-full rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          {/* Live Corporate Visa Verdict Preview */}
          {track === "corporate" && (checkingVisa || visaResult) && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-700 dark:text-zinc-300">
                  Auto Visa Pre-Filter Verdict
                </span>
                {checkingVisa ? (
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <Loader2 className="h-3 w-3 animate-spin" /> Evaluating...
                  </span>
                ) : visaResult ? (
                  <StatusBadge tone={visaTone}>{visaResult.verdict}</StatusBadge>
                ) : null}
              </div>
              {visaResult && (
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-zinc-400">
                  {visaResult.summary}
                </p>
              )}
            </div>
          )}

          {/* Bangladesh Priority Tags */}
          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-zinc-300">
              Priority / Domestic Filter Tags
            </span>
            <div className="flex flex-wrap gap-2">
              {BANGLADESH_TAGS.map((tag) => {
                const active = tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                      active
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-500/15 dark:text-indigo-300"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                    )}
                  >
                    {active ? "✓ " : "+ "}
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="target-notes"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
            >
              Notes
            </label>
            <textarea
              id="target-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional research hooks, referral notes, or deadline..."
              className="w-full rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              id="submit-add-target-button"
              type="submit"
              disabled={submitting}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : dupResult?.is_duplicate ? (
                <AlertTriangle className="h-3.5 w-3.5" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              {submitting
                ? "Saving..."
                : dupResult?.is_duplicate
                  ? "Add Anyway"
                  : "Create Target"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function VisaBadge({ verdict }: { verdict: TargetRecord["visa_verdict"] }) {
  if (!verdict) {
    return <StatusBadge tone="neutral">Unchecked</StatusBadge>;
  }
  const tone =
    verdict === "PASS"
      ? "emerald"
      : verdict === "BLOCK" || verdict === "BLOCK/SKIP"
        ? "rose"
        : "amber";
  return (
    <StatusBadge tone={tone}>
      {verdict === "PASS" && <CheckCircle2 className="h-3 w-3" />}
      {verdict}
    </StatusBadge>
  );
}
