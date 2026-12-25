"use client";

import { useState } from "react";
import {
  AlertOctagon,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Globe2,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Card, StatusBadge, cn } from "@/components/ui/primitives";
import { ApiError, careerOsApi } from "@/lib/api";
import {
  BANGLADESH_TAGS,
  BLOCKED_EUROPE_COUNTRIES,
  CORPORATE_ROLE_CATEGORIES,
  DHAKA_EMBASSY_ALLOWLIST,
  NON_EUROPE_TARGET_REGIONS,
} from "@/lib/config";
import type { TrackType, VisaEvaluateResponse } from "@/types/careeros";

const QUICK_COUNTRY_CHIPS = [
  "Germany",
  "Netherlands",
  "Sweden",
  "United Kingdom",
  "Poland",
  "Czechia",
  "Hungary",
  "Portugal",
  "Canada",
  "UAE",
  "Singapore",
  "Bangladesh",
] as const;

export function VisaWorkspace() {
  const [country, setCountry] = useState("Germany");
  const [track, setTrack] = useState<TrackType>("corporate");
  const [roleCategory, setRoleCategory] = useState<string>(
    CORPORATE_ROLE_CATEGORIES[0]
  );
  const [jobDescription, setJobDescription] = useState(
    "Seeking a Mechanical Process & Quality Control Engineer to lead SPC metrology, CAD/CAM fixture design, and OEE improvements."
  );
  const [tags, setTags] = useState<string[]>([]);
  const [result, setResult] = useState<VisaEvaluateResponse | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matrixOpen, setMatrixOpen] = useState(true);

  const runEvaluation = async (override?: {
    country?: string;
    jd?: string;
    track?: TrackType;
  }) => {
    const nextCountry = (override?.country ?? country).trim();
    const nextJd = (override?.jd ?? jobDescription).trim();
    const nextTrack = override?.track ?? track;

    if (!nextCountry) {
      setError("Please enter a target country.");
      return;
    }

    setEvaluating(true);
    setError(null);
    try {
      const res = await careerOsApi.evaluateVisa({
        country: nextCountry,
        job_description: nextJd,
        role_category: roleCategory,
        tags,
        track: nextTrack,
      });
      setResult(res);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Failed to evaluate visa rules.");
      }
    } finally {
      setEvaluating(false);
    }
  };

  const toggleTag = (tag: string) => {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const verdictTone =
    result?.verdict === "PASS"
      ? "emerald"
      : result?.verdict === "BLOCK" || result?.verdict === "BLOCK/SKIP"
        ? "rose"
        : "amber";

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Evaluation Form */}
        <Card className="p-4 sm:p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
                Deterministic Visa & Europass Gate
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Evaluates Dhaka-embassy feasibility, blocked jurisdictions, and Europass CV mandates.
              </p>
            </div>
            <Globe2 className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="visa-country-input"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Target Country
                </label>
                <input
                  id="visa-country-input"
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="e.g. Germany, Poland, Bangladesh"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label
                  htmlFor="visa-role-category"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Corporate Role Category
                </label>
                <select
                  id="visa-role-category"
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

            {/* Quick-Pick Country Chips */}
            <div>
              <span className="mb-1.5 block text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                Quick-Pick Test Countries
              </span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_COUNTRY_CHIPS.map((chip) => {
                  const selected =
                    country.trim().toLowerCase() === chip.toLowerCase();
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => {
                        setCountry(chip);
                        void runEvaluation({ country: chip });
                      }}
                      className={cn(
                        "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                        selected
                          ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-500/15 dark:text-indigo-300"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                      )}
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Track & Bangladesh Tags */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/70 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                {(["corporate", "scholarship"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTrack(t)}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                      track === t
                        ? "bg-white text-slate-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100"
                        : "text-slate-600 dark:text-zinc-400"
                    )}
                  >
                    {t === "corporate" ? "Corporate" : "2027 PhD / Scholarship"}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5">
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
                          ? "border-emerald-600 bg-emerald-50 text-emerald-700 dark:border-emerald-500 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "border-slate-200 bg-white text-slate-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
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
              <div className="mb-1 flex items-center justify-between gap-2">
                <label
                  htmlFor="visa-jd-textarea"
                  className="text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Job Description / Requirements Text
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const sample =
                      "Manufacturing Engineer role in Stuttgart. Applicants must submit a standard Europass CV alongside transcripts.";
                    setJobDescription(sample);
                    void runEvaluation({ jd: sample });
                  }}
                  className="text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Test Europass Trigger
                </button>
              </div>
              <textarea
                id="visa-jd-textarea"
                rows={4}
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste job description or call requirements here..."
                className="w-full rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              id="evaluate-visa-button"
              type="button"
              onClick={() => void runEvaluation()}
              disabled={evaluating}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
            >
              {evaluating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {evaluating ? "Evaluating..." : "Evaluate Eligibility"}
            </button>
          </div>
        </Card>

        {/* Verdict Panel */}
        <Card className="flex flex-col justify-between p-4 sm:p-5 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
                Eligibility Verdict
              </h2>
              {result && (
                <StatusBadge tone={verdictTone} className="font-mono text-xs">
                  {result.verdict}
                </StatusBadge>
              )}
            </div>

            {!result ? (
              <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center dark:border-zinc-800 dark:bg-zinc-900/40">
                <ShieldCheck className="mx-auto h-7 w-7 text-slate-400" />
                <p className="mt-2 text-xs font-medium text-slate-700 dark:text-zinc-300">
                  Select a country chip or run evaluation
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">
                  Instant check against the 10 Dhaka-Embassy Europe countries, 20 blocked Europe jurisdictions, and Europass mandates.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div
                  className={cn(
                    "rounded-xl border p-4",
                    result.verdict === "PASS"
                      ? "border-emerald-200 bg-emerald-50/80 dark:border-emerald-500/30 dark:bg-emerald-950/25"
                      : result.verdict === "BLOCK"
                        ? "border-rose-200 bg-rose-50/80 dark:border-rose-500/30 dark:bg-rose-950/25"
                        : "border-amber-200 bg-amber-50/80 dark:border-amber-500/30 dark:bg-amber-950/25"
                  )}
                >
                  <div className="flex items-center gap-2">
                    {result.verdict === "PASS" ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                    ) : result.verdict === "BLOCK" ? (
                      <AlertOctagon className="h-5 w-5 text-rose-600 dark:text-rose-400" />
                    ) : (
                      <ShieldAlert className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                    )}
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                        {result.verdict} — {country}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-zinc-400">
                        Region Classification: {result.region_group}
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-slate-800 dark:text-zinc-200">
                    {result.summary}
                  </p>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 dark:border-zinc-800">
                    <span className="text-slate-600 dark:text-zinc-400">
                      Europass CV Requirement
                    </span>
                    <StatusBadge
                      tone={result.europass_detected ? "rose" : "emerald"}
                    >
                      {result.europass_detected ? "Detected (Skip/Block)" : "Clean"}
                    </StatusBadge>
                  </div>

                  {result.reasons.length > 0 && (
                    <div className="rounded-lg border border-slate-200 p-3 dark:border-zinc-800">
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                        Rule Trace
                      </p>
                      <ul className="space-y-1 text-xs text-slate-700 dark:text-zinc-300">
                        {result.reasons.map((reason, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                            <span>{reason}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Collapsible Country Matrix */}
      <Card className="p-4 sm:p-5">
        <button
          id="toggle-visa-matrix-button"
          type="button"
          onClick={() => setMatrixOpen((prev) => !prev)}
          className="flex w-full items-center justify-between text-left"
        >
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
              Global Visa & Embassy Reference Matrix (10 Allowlist · 20 Blocked · 7 Non-Europe)
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Based on resident Dhaka-embassy visa processing vs third-country travel requirements.
            </p>
          </div>
          {matrixOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-500" />
          )}
        </button>

        {matrixOpen && (
          <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 md:grid-cols-3 dark:border-zinc-800">
            <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/40 p-3.5 dark:border-emerald-500/20 dark:bg-emerald-950/15">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  Dhaka-Embassy Europe Allowlist
                </span>
                <StatusBadge tone="emerald">
                  {DHAKA_EMBASSY_ALLOWLIST.length}
                </StatusBadge>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DHAKA_EMBASSY_ALLOWLIST.map((item) => (
                  <span
                    key={item}
                    className="rounded border border-emerald-200 bg-white px-2 py-0.5 text-[11px] font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-zinc-900 dark:text-emerald-200"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-rose-200/80 bg-rose-50/40 p-3.5 dark:border-rose-500/20 dark:bg-rose-950/15">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-rose-800 dark:text-rose-300">
                  Blocked Europe (No Dhaka Visa Desk)
                </span>
                <StatusBadge tone="rose">
                  {BLOCKED_EUROPE_COUNTRIES.length}
                </StatusBadge>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {BLOCKED_EUROPE_COUNTRIES.map((item) => (
                  <span
                    key={item}
                    className="rounded border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-medium text-rose-900 dark:border-rose-500/30 dark:bg-zinc-900 dark:text-rose-200"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-indigo-200/80 bg-indigo-50/40 p-3.5 dark:border-indigo-500/20 dark:bg-indigo-950/15">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-indigo-800 dark:text-indigo-300">
                  Non-Europe Target Regions
                </span>
                <StatusBadge tone="indigo">
                  {NON_EUROPE_TARGET_REGIONS.length}
                </StatusBadge>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {NON_EUROPE_TARGET_REGIONS.map((item) => (
                  <span
                    key={item}
                    className="rounded border border-indigo-200 bg-white px-2 py-0.5 text-[11px] font-medium text-indigo-900 dark:border-indigo-500/30 dark:bg-zinc-900 dark:text-indigo-200"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
