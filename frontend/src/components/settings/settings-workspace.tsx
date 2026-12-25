"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Lock,
  Save,
  Settings,
  ShieldCheck,
} from "lucide-react";
import { useAppContext } from "@/components/providers/app-provider";
import { Card, PageSkeleton, StatusBadge } from "@/components/ui/primitives";
import { ApiError, careerOsApi } from "@/lib/api";
import { getPublicConfig } from "@/lib/config";
import type { SettingsPatchRequest } from "@/types/careeros";

export function SettingsWorkspace() {
  const { auth, settings, setSettingsSnapshot, signIn, signOut } =
    useAppContext();

  const [draftPatch, setDraftPatch] = useState<SettingsPatchRequest>({});
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "emerald" | "rose";
    message: string;
  } | null>(null);

  if (!settings && auth.authorized) {
    return <PageSkeleton rows={3} />;
  }

  const demoMode = draftPatch.demo_mode ?? settings?.demo_mode ?? true;
  const dryRunMode = draftPatch.dry_run_mode ?? settings?.dry_run_mode ?? true;
  const minWords =
    draftPatch.linter_min_words ?? settings?.linter_min_words ?? 130;
  const maxWords =
    draftPatch.linter_max_words ?? settings?.linter_max_words ?? 185;
  const corpFollowupDays =
    draftPatch.corporate_followup_days ??
    settings?.corporate_followup_days ??
    7;
  const acadFollowupDays =
    draftPatch.academic_followup_days ?? settings?.academic_followup_days ?? 10;
  const linkedinUrl =
    draftPatch.profile_linkedin_url ??
    settings?.profile_linkedin_url ??
    getPublicConfig().profileLinkedinUrl;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await careerOsApi.patchSettings({
        demo_mode: demoMode,
        dry_run_mode: dryRunMode,
        linter_min_words: minWords,
        linter_max_words: maxWords,
        corporate_followup_days: corpFollowupDays,
        academic_followup_days: acadFollowupDays,
        profile_linkedin_url: linkedinUrl.trim(),
      });
      setSettingsSnapshot(updated);
      setDraftPatch({});
      setFeedback({
        tone: "emerald",
        message: "Workspace configuration updated on backend.",
      });
    } catch (err) {
      setFeedback({
        tone: "rose",
        message:
          err instanceof ApiError ? err.detail : "Failed to save settings.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <Card className="p-4 sm:p-5 lg:col-span-7">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
              Runtime & Rule Engine Parameters
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Controls demo seed isolation, dry-run dispatch safety, linter word bounds, and follow-up cadence.
            </p>
          </div>
          <Settings className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-zinc-800">
              <div>
                <p className="font-semibold text-slate-900 dark:text-zinc-100">
                  Demo Seed Mode
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                  Include fictional demo fixtures (`demo_record=true`).
                </p>
              </div>
              <input
                id="setting-demo-mode"
                type="checkbox"
                checked={demoMode}
                onChange={(e) =>
                  setDraftPatch((prev) => ({
                    ...prev,
                    demo_mode: e.target.checked,
                  }))
                }
                className="mt-0.5 h-4 w-4 accent-indigo-600"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-zinc-800">
              <div>
                <p className="font-semibold text-slate-900 dark:text-zinc-100">
                  Dry-Run Safety Mode
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                  Simulate Sheets/Gmail sync and n8n webhooks locally.
                </p>
              </div>
              <input
                id="setting-dry-run-mode"
                type="checkbox"
                checked={dryRunMode}
                onChange={(e) =>
                  setDraftPatch((prev) => ({
                    ...prev,
                    dry_run_mode: e.target.checked,
                  }))
                }
                className="mt-0.5 h-4 w-4 accent-indigo-600"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="setting-min-words"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Linter Min Words (Default 130)
              </label>
              <input
                id="setting-min-words"
                type="number"
                min={80}
                max={200}
                value={minWords}
                onChange={(e) =>
                  setDraftPatch((prev) => ({
                    ...prev,
                    linter_min_words: Number(e.target.value),
                  }))
                }
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="setting-max-words"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Linter Max Words (Default 185)
              </label>
              <input
                id="setting-max-words"
                type="number"
                min={140}
                max={300}
                value={maxWords}
                onChange={(e) =>
                  setDraftPatch((prev) => ({
                    ...prev,
                    linter_max_words: Number(e.target.value),
                  }))
                }
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="setting-corp-followup"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Corporate Follow-Up Window (Days)
              </label>
              <input
                id="setting-corp-followup"
                type="number"
                min={3}
                max={21}
                value={corpFollowupDays}
                onChange={(e) =>
                  setDraftPatch((prev) => ({
                    ...prev,
                    corporate_followup_days: Number(e.target.value),
                  }))
                }
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="setting-acad-followup"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Academic Follow-Up Window (10–14 Days)
              </label>
              <input
                id="setting-acad-followup"
                type="number"
                min={7}
                max={21}
                value={acadFollowupDays}
                onChange={(e) =>
                  setDraftPatch((prev) => ({
                    ...prev,
                    academic_followup_days: Number(e.target.value),
                  }))
                }
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="setting-linkedin-url"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-zinc-300"
            >
              Configured Profile LinkedIn URL
            </label>
            <input
              id="setting-linkedin-url"
              type="url"
              value={linkedinUrl}
              onChange={(e) =>
                setDraftPatch((prev) => ({
                  ...prev,
                  profile_linkedin_url: e.target.value,
                }))
              }
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          {feedback && (
            <div
              className={
                feedback.tone === "emerald"
                  ? "flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-200"
                  : "flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200"
              }
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedback.message}</span>
            </div>
          )}

          <button
            id="save-settings-button"
            type="submit"
            disabled={saving}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            {saving ? "Saving..." : "Save Configuration"}
          </button>
        </form>
      </Card>

      {/* Diagnostics & Auth Lock Status */}
      <Card className="p-4 sm:p-5 lg:col-span-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
              Security & Storage Diagnostics
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Active authentication mode, owner lock, and quota thresholds.
            </p>
          </div>
          <Lock className="h-4 w-4 text-slate-400" />
        </div>

        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 dark:border-zinc-800">
            <span className="text-slate-600 dark:text-zinc-400">
              Frontend Auth Mode
            </span>
            <StatusBadge tone={auth.mode === "firebase" ? "indigo" : "neutral"}>
              {auth.mode === "firebase"
                ? "Firebase Google Lock"
                : "Local Workspace"}
            </StatusBadge>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 dark:border-zinc-800">
            <span className="text-slate-600 dark:text-zinc-400">
              Storage Adapter
            </span>
            <span className="font-mono font-semibold text-slate-900 dark:text-zinc-100">
              {settings?.storage_backend ?? "sqlite"}
            </span>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 dark:border-zinc-800">
            <span className="text-slate-600 dark:text-zinc-400">
              Authorized Owner
            </span>
            <span className="truncate font-mono text-[11px] text-slate-900 dark:text-zinc-100">
              {settings?.allowed_owner_email ?? auth.email ?? "owner@example.com"}
            </span>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 dark:border-zinc-800">
            <span className="text-slate-600 dark:text-zinc-400">
              24h Quota Guardrails
            </span>
            <span className="font-mono text-[11px] font-semibold text-slate-900 dark:text-zinc-100">
              Warn {settings?.quota_warning_threshold ?? 301} · Lock{" "}
              {settings?.quota_lock_threshold ?? 351} · Cap{" "}
              {settings?.quota_hard_cap ?? 400}
            </span>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/50">
          <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-zinc-100">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Public Portfolio Isolation Verified
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-zinc-400">
            The public showcase at{" "}
            <code className="font-mono">/portfolio</code> renders exclusively
            from <code className="font-mono">content/portfolio.json</code> on
            the server and makes zero calls to private tracker APIs.
          </p>
        </div>

        {auth.mode === "firebase" && (
          <div className="mt-4 flex gap-2">
            {auth.authorized ? (
              <button
                type="button"
                onClick={() => void signOut()}
                className="h-9 rounded-lg border border-rose-200 bg-rose-50 px-4 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300"
              >
                Sign Out Owner Session
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signIn()}
                className="h-9 rounded-lg bg-indigo-600 px-4 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Sign In with Google
              </button>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
