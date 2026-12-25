import { FUNNEL_STAGES, getPublicConfig } from "@/lib/config";
import { getActiveIdToken } from "@/lib/firebase";
import type {
  DailyQuotaPoint,
  DispatchRequest,
  DispatchResponse,
  DraftPutRequest,
  DuplicateCheckRequest,
  DuplicateCheckResponse,
  DuplicateMatch,
  EmailDraft,
  FollowUpItem,
  FunnelStage,
  HealthResponse,
  InterviewPrep,
  InterviewPrepPutRequest,
  LinterEvaluateRequest,
  LinterEvaluateResponse,
  LinterIssue,
  LinterRuleCheck,
  QuotaStatus,
  QuotaZone,
  SendLogEntry,
  SettingsModel,
  SettingsPatchRequest,
  SyncResponse,
  TargetCreateRequest,
  TargetRecord,
  TargetUpdateRequest,
  TrackType,
  VisaEvaluateRequest,
  VisaEvaluateResponse,
  VisaVerdict,
} from "@/types/careeros";

export class ApiOfflineError extends Error {
  public readonly baseUrl: string;

  constructor(baseUrl: string, causeMessage?: string) {
    super(
      causeMessage
        ? `CareerOS backend API is unreachable at ${baseUrl}: ${causeMessage}`
        : `CareerOS backend API is unreachable at ${baseUrl}.`
    );
    this.name = "ApiOfflineError";
    this.baseUrl = baseUrl;
  }
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly detail: string;

  constructor(status: number, detail: string) {
    super(`API Error (${status}): ${detail}`);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

function resolveApiBaseUrl(): string {
  const configured = getPublicConfig().apiBaseUrl;
  if (configured) {
    return configured;
  }
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
      return "http://127.0.0.1:8000";
    }
  }
  return "";
}

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

function normalizeTrack(value: unknown): TrackType {
  const raw = asString(value, "corporate").toLowerCase();
  return raw.includes("scholar") || raw.includes("phd") || raw.includes("academic")
    ? "scholarship"
    : "corporate";
}

function normalizeFunnelStage(value: unknown): FunnelStage {
  const raw = asString(value, "Discovered");
  const matched = FUNNEL_STAGES.find(
    (stage) => stage.toLowerCase() === raw.toLowerCase()
  );
  return matched ?? "Discovered";
}

function normalizeVisaVerdict(value: unknown): VisaVerdict | null {
  if (typeof value !== "string" || value.trim().length === 0) {
    return null;
  }
  const upper = value.trim().toUpperCase();
  if (
    upper === "PASS" ||
    upper === "BLOCK" ||
    upper === "SKIP" ||
    upper === "BLOCK/SKIP" ||
    upper === "REVIEW"
  ) {
    return upper;
  }
  return "REVIEW";
}

function normalizeQuotaZone(value: unknown, used: number): QuotaZone {
  if (typeof value === "string") {
    const upper = value.trim().toUpperCase();
    if (upper === "GREEN" || upper === "AMBER" || upper === "RED") {
      return upper;
    }
    if (upper.includes("WARN")) {
      return "AMBER";
    }
    if (upper.includes("LOCK") || upper.includes("CAP")) {
      return "RED";
    }
  }
  if (used >= 351) return "RED";
  if (used >= 301) return "AMBER";
  return "GREEN";
}

function normalizeTarget(raw: unknown): TargetRecord {
  const obj = isObject(raw) ? raw : {};
  const regionTags = asStringArray(obj.region_tags);
  const plainTags = asStringArray(obj.tags);
  const reasons = asStringArray(obj.visa_reasons);
  return {
    id: asString(obj.id),
    track: normalizeTrack(obj.track),
    name:
      asString(obj.organization_name) ||
      asString(obj.name) ||
      asString(obj.organization) ||
      asString(obj.company) ||
      "Untitled Target",
    contact_name: asString(obj.contact_name),
    contact_email: asString(obj.contact_email),
    role_title:
      asString(obj.role_or_program) ||
      asString(obj.role_title) ||
      asString(obj.role),
    country: asString(obj.country),
    status: normalizeFunnelStage(obj.status),
    source: asString(obj.source, "Manual"),
    job_description: asString(obj.job_description),
    role_category: asString(obj.role_category, "Process Development"),
    tags: regionTags.length > 0 ? regionTags : plainTags,
    visa_verdict: normalizeVisaVerdict(obj.visa_verdict),
    visa_reason:
      reasons.length > 0
        ? reasons.join(" | ")
        : asNullableString(obj.visa_reason),
    last_contacted_at:
      asNullableString(obj.sent_at) ?? asNullableString(obj.last_contacted_at),
    followup_due_at: asNullableString(obj.followup_due_at),
    interview_at: asNullableString(obj.interview_at),
    notes: asString(obj.notes),
    demo_record: asBoolean(obj.demo_record, false),
    created_at: asString(obj.created_at),
    updated_at: asString(obj.updated_at),
  };
}

function normalizeQuotaStatus(raw: unknown): QuotaStatus {
  const obj = isObject(raw) ? raw : {};
  const used = asNumber(
    obj.rolling_24h_count ?? obj.used_last_24h ?? obj.used,
    0
  );
  const hardCap = asNumber(obj.hard_cap, 400);
  const warning = asNumber(obj.warning_threshold, 301);
  const lock = asNumber(obj.lock_threshold, 351);

  const seriesRaw = Array.isArray(obj.daily_series)
    ? obj.daily_series
    : Array.isArray(obj.daily_history)
      ? obj.daily_history
      : [];

  const daily_series: DailyQuotaPoint[] = seriesRaw.map((entry) => {
    const item = isObject(entry) ? entry : {};
    return {
      date: asString(item.date),
      sent: asNumber(item.sent ?? item.count, 0),
      dry_run: asNumber(item.dry_run, 0),
      blocked: asNumber(item.blocked, 0),
    };
  });

  return {
    used_last_24h: used,
    hard_cap: hardCap,
    remaining: asNumber(
      obj.remaining_to_cap ?? obj.remaining,
      Math.max(0, hardCap - used)
    ),
    warning_threshold: warning,
    lock_threshold: lock,
    zone: normalizeQuotaZone(obj.zone, used),
    is_locked: asBoolean(obj.is_locked, used >= lock),
    next_slot_frees_at: asNullableString(obj.next_slot_frees_at),
    daily_series,
  };
}

function checklistMapToIds(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return asStringArray(raw);
  }
  if (!isObject(raw)) {
    return [];
  }
  return Object.entries(raw)
    .filter(([, checked]) => checked === true)
    .map(([key]) => key);
}

function checklistIdsToMap(ids: string[]): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const id of ids) {
    out[id] = true;
  }
  return out;
}

function formatRegionCategory(raw: string): string {
  switch (raw) {
    case "dhaka_embassy_europe":
      return "Dhaka-Embassy Europe Allowlist (PASS)";
    case "non_dhaka_europe_blocklist":
      return "Non-Dhaka Europe Blocklist (BLOCK)";
    case "non_europe_target":
      return "Non-Europe Target Region (PASS)";
    default:
      return "Outside Standard Regions";
  }
}

async function requestJson<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const baseUrl = resolveApiBaseUrl();
  const url = `${baseUrl}${path}`;
  const headers = new Headers(init?.headers);

  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const token = await getActiveIdToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers,
      cache: "no-store",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : undefined;
    throw new ApiOfflineError(baseUrl || "same-origin /api/v1", msg);
  }

  if (response.status === 502 || response.status === 503 || response.status === 504) {
    throw new ApiOfflineError(
      baseUrl || "same-origin /api/v1",
      `Gateway HTTP ${response.status}`
    );
  }

  const text = await response.text();
  let parsed: unknown = null;
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    if (isObject(parsed)) {
      if (isObject(parsed.detail)) {
        detail =
          asString(parsed.detail.message) ||
          asString(parsed.message) ||
          detail;
      } else {
        detail =
          asString(parsed.detail) ||
          asString(parsed.message) ||
          asString(parsed.error) ||
          detail;
      }
    } else if (typeof parsed === "string" && parsed.trim().length > 0) {
      detail = parsed;
    }
    throw new ApiError(response.status, detail);
  }

  return parsed as T;
}

export const careerOsApi = {
  getApiDisplayBase(): string {
    return resolveApiBaseUrl() || "(same-origin proxy)";
  },

  async getHealth(): Promise<HealthResponse> {
    const raw = await requestJson<unknown>("/api/v1/health");
    const obj = isObject(raw) ? raw : {};
    return {
      status: asString(obj.status, "ok"),
      storage_backend: asString(obj.storage_backend, "sqlite"),
      demo_mode: asBoolean(obj.demo_mode, true),
      dry_run_mode: asBoolean(obj.dry_run_mode, true),
      auth_mode: asString(obj.auth_mode, "local"),
      timestamp: asString(obj.timestamp),
    };
  },

  async getSettings(): Promise<SettingsModel> {
    const [raw, health] = await Promise.all([
      requestJson<unknown>("/api/v1/settings"),
      requestJson<unknown>("/api/v1/health").catch(() => ({})),
    ]);
    const obj = isObject(raw) ? raw : {};
    const h = isObject(health) ? health : {};
    return {
      demo_mode: asBoolean(obj.demo_mode, true),
      dry_run_mode: asBoolean(obj.dry_run_mode, true),
      auth_mode: asString(obj.auth_mode || h.auth_mode, "local"),
      storage_backend: asString(obj.storage_backend || h.storage_backend, "sqlite"),
      allowed_owner_email: asString(obj.allowed_owner_email, "owner@example.com"),
      profile_linkedin_url: asString(
        obj.profile_linkedin_url,
        getPublicConfig().profileLinkedinUrl
      ),
      linter_min_words: asNumber(obj.linter_min_words, 130),
      linter_max_words: asNumber(obj.linter_max_words, 185),
      corporate_followup_days: asNumber(obj.corporate_followup_days, 7),
      academic_followup_days: asNumber(obj.academic_followup_days, 10),
      quota_hard_cap: asNumber(obj.quota_hard_cap, 400),
      quota_warning_threshold: asNumber(obj.quota_warning_threshold, 301),
      quota_lock_threshold: asNumber(obj.quota_lock_threshold, 351),
    };
  },

  async patchSettings(patch: SettingsPatchRequest): Promise<SettingsModel> {
    const raw = await requestJson<unknown>("/api/v1/settings", {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    const obj = isObject(raw) ? raw : {};
    return {
      demo_mode: asBoolean(obj.demo_mode, true),
      dry_run_mode: asBoolean(obj.dry_run_mode, true),
      auth_mode: asString(obj.auth_mode, "local"),
      storage_backend: asString(obj.storage_backend, "sqlite"),
      allowed_owner_email: asString(obj.allowed_owner_email, "owner@example.com"),
      profile_linkedin_url: asString(
        obj.profile_linkedin_url,
        getPublicConfig().profileLinkedinUrl
      ),
      linter_min_words: asNumber(obj.linter_min_words, 130),
      linter_max_words: asNumber(obj.linter_max_words, 185),
      corporate_followup_days: asNumber(obj.corporate_followup_days, 7),
      academic_followup_days: asNumber(obj.academic_followup_days, 10),
      quota_hard_cap: asNumber(obj.quota_hard_cap, 400),
      quota_warning_threshold: asNumber(obj.quota_warning_threshold, 301),
      quota_lock_threshold: asNumber(obj.quota_lock_threshold, 351),
    };
  },

  async getTargets(params?: {
    track?: TrackType;
    status?: FunnelStage;
    search?: string;
    tag?: string;
  }): Promise<TargetRecord[]> {
    const qs = new URLSearchParams();
    if (params?.track) qs.set("track", params.track);
    if (params?.status) qs.set("status", params.status);
    if (params?.search) qs.set("search", params.search);
    if (params?.tag) qs.set("tag", params.tag);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    const raw = await requestJson<unknown>(`/api/v1/targets${suffix}`);
    if (Array.isArray(raw)) {
      return raw.map(normalizeTarget);
    }
    if (isObject(raw) && Array.isArray(raw.items)) {
      return raw.items.map(normalizeTarget);
    }
    return [];
  },

  async createTarget(payload: TargetCreateRequest): Promise<TargetRecord> {
    const backendBody = {
      track: payload.track,
      organization_name: payload.name,
      role_or_program: payload.role_title,
      contact_name: payload.contact_name,
      contact_email: payload.contact_email,
      country: payload.country,
      job_url: payload.job_url ?? "",
      job_description: payload.job_description ?? "",
      status: payload.status ?? "Discovered",
      region_tags: payload.tags ?? [],
      notes: payload.notes ?? "",
      duplicate_override: payload.duplicate_override ?? false,
    };
    const raw = await requestJson<unknown>("/api/v1/targets", {
      method: "POST",
      body: JSON.stringify(backendBody),
    });
    return normalizeTarget(raw);
  },

  async updateTarget(
    id: string,
    payload: TargetUpdateRequest
  ): Promise<TargetRecord> {
    const backendBody: Record<string, unknown> = {};
    if (payload.name !== undefined) backendBody.organization_name = payload.name;
    if (payload.role_title !== undefined) backendBody.role_or_program = payload.role_title;
    if (payload.contact_name !== undefined) backendBody.contact_name = payload.contact_name;
    if (payload.contact_email !== undefined) backendBody.contact_email = payload.contact_email;
    if (payload.country !== undefined) backendBody.country = payload.country;
    if (payload.job_url !== undefined) backendBody.job_url = payload.job_url;
    if (payload.job_description !== undefined) backendBody.job_description = payload.job_description;
    if (payload.status !== undefined) backendBody.status = payload.status;
    if (payload.tags !== undefined) backendBody.region_tags = payload.tags;
    if (payload.notes !== undefined) backendBody.notes = payload.notes;
    if (payload.last_contacted_at !== undefined) backendBody.sent_at = payload.last_contacted_at;
    if (payload.duplicate_override !== undefined) backendBody.duplicate_override = payload.duplicate_override;

    const raw = await requestJson<unknown>(
      `/api/v1/targets/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify(backendBody),
      }
    );
    return normalizeTarget(raw);
  },

  async deleteTarget(id: string): Promise<void> {
    await requestJson<unknown>(`/api/v1/targets/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  async checkDuplicates(
    payload: DuplicateCheckRequest
  ): Promise<DuplicateCheckResponse> {
    const raw = await requestJson<unknown>("/api/v1/duplicates/check", {
      method: "POST",
      body: JSON.stringify({
        organization_name: payload.name ?? "",
        contact_email: payload.contact_email ?? "",
        job_url: payload.job_url ?? "",
      }),
    });
    const obj = isObject(raw) ? raw : {};
    const rawMatches = Array.isArray(obj.matches) ? obj.matches : [];
    const matches: DuplicateMatch[] = rawMatches.map((entry) => {
      const m = isObject(entry) ? entry : {};
      return {
        id: asString(m.record_id || m.id),
        name:
          asString(m.organization_name) ||
          asString(m.name) ||
          asString(m.organization) ||
          "Unknown",
        contact_email: asString(m.contact_email),
        role_title: asString(m.role_title),
        status: normalizeFunnelStage(m.status),
        source: asString(m.source, "Pipeline"),
        last_contacted_at:
          asNullableString(m.prior_contact_date) ??
          asNullableString(m.last_contacted_at),
        match_reason: asString(m.match_reason, "Matching contact or organization"),
      };
    });

    const matchTypeRaw = asString(obj.match_type, "").toUpperCase();
    const confRaw = asString(obj.confidence, "").toLowerCase();
    const confidence =
      matchTypeRaw === "EXACT" || confRaw === "exact"
        ? "exact"
        : matchTypeRaw === "FUZZY" || confRaw === "fuzzy"
          ? "fuzzy"
          : "none";

    const isDup = asBoolean(obj.is_duplicate, matches.length > 0);
    return {
      is_duplicate: isDup,
      confidence,
      matches,
      message: asString(
        obj.message,
        isDup
          ? `Blocked: ${confidence.toUpperCase()} duplicate match across prior outreach or synced trackers.`
          : "No duplicate outreach records found across Local DB, Google Sheets, or Gmail metadata."
      ),
    };
  },

  async evaluateVisa(
    payload: VisaEvaluateRequest
  ): Promise<VisaEvaluateResponse> {
    const raw = await requestJson<unknown>("/api/v1/visa/evaluate", {
      method: "POST",
      body: JSON.stringify({
        country: payload.country,
        job_description: payload.job_description,
        region_tags: payload.tags ?? [],
      }),
    });
    const obj = isObject(raw) ? raw : {};
    const verdict = normalizeVisaVerdict(obj.verdict) ?? "REVIEW";
    const reasons = asStringArray(obj.reasons);
    const regionCategory = asString(obj.region_category, "");
    const regionGroup =
      asString(obj.region_group) || formatRegionCategory(regionCategory);
    const fallbackSummary =
      reasons.length > 0
        ? reasons.join(" — ")
        : verdict === "PASS"
          ? `${asString(obj.normalized_country, payload.country)} is eligible for application with standard resume format.`
          : "Jurisdiction requires manual visa review.";

    return {
      verdict,
      region_group: regionGroup,
      europass_detected: asBoolean(obj.europass_detected, false),
      reasons,
      summary: asString(obj.summary, fallbackSummary),
      matched_rules: asStringArray(obj.matched_rules || obj.tags),
    };
  },

  async evaluateLinter(
    payload: LinterEvaluateRequest
  ): Promise<LinterEvaluateResponse> {
    const raw = await requestJson<unknown>("/api/v1/linter/evaluate", {
      method: "POST",
      body: JSON.stringify({
        track: payload.track,
        subject: payload.subject,
        body: payload.body,
        min_words: payload.min_words,
        max_words: payload.max_words,
      }),
    });
    const obj = isObject(raw) ? raw : {};
    const rawIssues = Array.isArray(obj.issues) ? obj.issues : [];
    const issues: LinterIssue[] = rawIssues.map((entry) => {
      const i = isObject(entry) ? entry : {};
      const fieldRaw = asString(i.field, "body").toLowerCase();
      return {
        rule_id: asString(i.rule_code || i.rule_id, "rule"),
        severity: asString(i.severity, "error") === "warning" ? "warning" : "error",
        message: asString(i.message, "Rule violation detected."),
        matched_text: asString(i.matched_text),
        start_offset:
          typeof i.start_offset === "number" ? i.start_offset : null,
        end_offset: typeof i.end_offset === "number" ? i.end_offset : null,
        field: fieldRaw === "subject" ? "subject" : "body",
      };
    });

    const wordCount = asNumber(obj.word_count, 0);
    const minWords = asNumber(obj.min_words, payload.min_words ?? 130);
    const maxWords = asNumber(obj.max_words, payload.max_words ?? 185);
    const paragraphCount = asNumber(obj.paragraph_count, 0);
    const requiredPhrase = asString(
      obj.required_attachment_phrase,
      payload.track === "corporate"
        ? "my resume and mechanical engineering portfolio"
        : "my CV, official Provisional Certificate, and English Medium of Instruction (MOI) Certificate"
    );

    const hasIssue = (prefix: string) =>
      issues.some((x) => x.rule_id.startsWith(prefix));

    const checks: LinterRuleCheck[] =
      Array.isArray(obj.checks) && obj.checks.length > 0
        ? obj.checks.map((entry) => {
            const c = isObject(entry) ? entry : {};
            return {
              rule_id: asString(c.rule_id),
              label: asString(c.label),
              passed: asBoolean(c.passed, false),
              detail: asString(c.detail),
            };
          })
        : [
            {
              rule_id: "FMT_PLAIN_TEXT",
              label: "Strict Plain Text (No HTML / Markdown / Redirects)",
              passed: !hasIssue("FMT_") && !hasIssue("URL_"),
              detail:
                hasIssue("FMT_") || hasIssue("URL_")
                  ? "Detected HTML tags, Markdown syntax, or redirect/tracking URLs."
                  : "Clean plain text without markup or link wrappers.",
            },
            {
              rule_id: "STR_THREE_PARAGRAPHS",
              label: "3-Paragraph Outreach Structure",
              passed: !hasIssue("STR_THREE_PARAGRAPHS"),
              detail: `${paragraphCount} / 3 paragraphs detected.`,
            },
            {
              rule_id: "STR_WORD_COUNT",
              label: `Word Count (${minWords}–${maxWords} words)`,
              passed: !hasIssue("STR_WORD_COUNT"),
              detail: `${wordCount} words measured.`,
            },
            {
              rule_id: "BAN_ZERO_TOLERANCE",
              label: "Zero Banned Tokens (.pdf, Pages, Clichés, Robotic, BDT)",
              passed: !hasIssue("BAN_"),
              detail: hasIssue("BAN_")
                ? "Banned filename, page count, cliché, robotic phrase, or local currency found."
                : "No banned phrases, filenames, or local currency detected.",
            },
            {
              rule_id: "REQ_LINKEDIN_URL",
              label: "Clean Configured LinkedIn URL",
              passed: !hasIssue("REQ_LINKEDIN_URL"),
              detail: hasIssue("REQ_LINKEDIN_URL")
                ? "Exact unwrapped profile LinkedIn URL missing."
                : "Verified clean profile LinkedIn URL present.",
            },
            {
              rule_id: "REQ_ATTACHMENT_PHRASE",
              label: "Track-Specific Attachment Wording",
              passed: !hasIssue("REQ_ATTACHMENT_PHRASE"),
              detail: hasIssue("REQ_ATTACHMENT_PHRASE")
                ? `Requires "${requiredPhrase}".`
                : `Matched "${requiredPhrase}".`,
            },
          ];

    return {
      passed: asBoolean(obj.passed, issues.every((x) => x.severity !== "error")),
      word_count: wordCount,
      min_words: minWords,
      max_words: maxWords,
      paragraph_count: paragraphCount,
      issues,
      checks,
    };
  },

  async getDrafts(targetId?: string): Promise<EmailDraft[]> {
    const suffix = targetId
      ? `?target_id=${encodeURIComponent(targetId)}`
      : "";
    const raw = await requestJson<unknown>(`/api/v1/drafts${suffix}`);
    const list = Array.isArray(raw)
      ? raw
      : isObject(raw) && Array.isArray(raw.items)
        ? raw.items
        : [];
    return list.map((entry) => {
      const d = isObject(entry) ? entry : {};
      return {
        target_id: asString(d.target_id),
        track: normalizeTrack(d.track),
        subject: asString(d.subject),
        body: asString(d.body),
        attachments_confirmed: checklistMapToIds(
          d.checklist ?? d.attachments_confirmed
        ),
        linter_passed: asBoolean(d.lint_passed ?? d.linter_passed, false),
        updated_at: asString(d.updated_at),
      };
    });
  },

  async putDraft(
    targetId: string,
    payload: DraftPutRequest
  ): Promise<EmailDraft> {
    const raw = await requestJson<unknown>(
      `/api/v1/drafts/${encodeURIComponent(targetId)}`,
      {
        method: "PUT",
        body: JSON.stringify({
          target_id: targetId,
          track: payload.track,
          subject: payload.subject,
          body: payload.body,
          checklist: checklistIdsToMap(payload.attachments_confirmed),
        }),
      }
    );
    const d = isObject(raw) ? raw : {};
    return {
      target_id: asString(d.target_id, targetId),
      track: normalizeTrack(d.track),
      subject: asString(d.subject, payload.subject),
      body: asString(d.body, payload.body),
      attachments_confirmed: checklistMapToIds(
        d.checklist ?? d.attachments_confirmed
      ),
      linter_passed: asBoolean(
        d.lint_passed ?? d.linter_passed,
        payload.linter_passed
      ),
      updated_at: asString(d.updated_at),
    };
  },

  async getQuotaStatus(): Promise<QuotaStatus> {
    const raw = await requestJson<unknown>("/api/v1/quota/status");
    return normalizeQuotaStatus(raw);
  },

  async getQuotaLogs(): Promise<SendLogEntry[]> {
    const raw = await requestJson<unknown>("/api/v1/quota/logs");
    const list = Array.isArray(raw)
      ? raw
      : isObject(raw) && Array.isArray(raw.items)
        ? raw.items
        : [];
    return list.map((entry) => {
      const l = isObject(entry) ? entry : {};
      const statusRaw = asString(l.status, "sent");
      return {
        id: asString(l.id),
        target_id: asString(l.target_id),
        recipient_email: asString(l.contact_email || l.recipient_email),
        recipient_name: asString(l.organization_name || l.recipient_name),
        track: normalizeTrack(l.track),
        subject: asString(l.subject),
        status: statusRaw,
        dry_run: asBoolean(l.dry_run, statusRaw === "dry_run"),
        sent_at: asString(l.sent_at),
        error_message: asNullableString(l.error_message),
      };
    });
  },

  async downloadQuotaCsv(): Promise<void> {
    const baseUrl = resolveApiBaseUrl();
    const url = `${baseUrl}/api/v1/quota/export.csv`;
    const headers = new Headers();
    const token = await getActiveIdToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    let response: Response;
    try {
      response = await fetch(url, { headers, cache: "no-store" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : undefined;
      throw new ApiOfflineError(baseUrl || "same-origin /api/v1", msg);
    }

    if (!response.ok) {
      throw new ApiError(response.status, "Failed to export send logs CSV.");
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = "careeros_send_logs.csv";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(objectUrl);
  },

  async dispatchWebhook(payload: DispatchRequest): Promise<DispatchResponse> {
    const savedDraft = await this.putDraft(payload.target_id, {
      track: payload.track,
      subject: payload.subject,
      body: payload.body,
      attachments_confirmed: payload.attachments_confirmed,
      linter_passed: true,
    });
    const raw = await requestJson<unknown>("/api/v1/webhooks/n8n/dispatch", {
      method: "POST",
      body: JSON.stringify({
        target_id: payload.target_id,
        draft_id: undefined,
        dry_run: payload.dry_run,
        duplicate_override: payload.duplicate_override ?? false,
      }),
    });
    const obj = isObject(raw) ? raw : {};
    void savedDraft;
    return {
      dispatched: asBoolean(obj.dispatched, false),
      dry_run: asBoolean(obj.dry_run, true),
      status: asString(obj.status, "queued"),
      message: asString(obj.message, "Dispatch processed."),
      send_log_id: asNullableString(obj.send_log_id),
      quota_status: isObject(obj.quota_status)
        ? normalizeQuotaStatus(obj.quota_status)
        : null,
    };
  },

  async getFollowupsDue(): Promise<FollowUpItem[]> {
    const raw = await requestJson<unknown>("/api/v1/followups/due");
    const list = Array.isArray(raw)
      ? raw
      : isObject(raw) && Array.isArray(raw.items)
        ? raw.items
        : [];
    return list.map((entry) => {
      const item = isObject(entry) ? entry : {};
      const target = isObject(item.target)
        ? normalizeTarget(item.target)
        : normalizeTarget({
            id: item.target_id,
            track: item.track,
            organization_name: item.organization_name,
            role_or_program: item.role_or_program,
            contact_name: item.contact_name,
            contact_email: item.contact_email,
            status: item.status,
            sent_at: item.sent_at,
          });
      return {
        target,
        days_since_sent: asNumber(item.days_since_sent, 0),
        threshold_days: asNumber(
          item.threshold_days,
          target.track === "corporate" ? 7 : 10
        ),
        overdue_by_days: asNumber(item.overdue_by_days, 0),
      };
    });
  },

  async getInterviewPrep(targetId: string): Promise<InterviewPrep> {
    const raw = await requestJson<unknown>(
      `/api/v1/interviews/${encodeURIComponent(targetId)}`
    );
    const obj = isObject(raw) ? raw : {};
    const starRaw = isObject(obj.star_answers)
      ? obj.star_answers
      : isObject(obj.star_stories)
        ? obj.star_stories
        : {};
    const star_answers: Record<string, string> = {};
    for (const [key, val] of Object.entries(starRaw)) {
      if (typeof val === "string" && !key.startsWith("__")) {
        star_answers[key] = val;
      }
    }
    const briefFromStories = asString(starRaw.__company_brief);
    const reqFromStories = asString(starRaw.__role_requirements);
    return {
      target_id: asString(obj.target_id, targetId),
      interview_at:
        asNullableString(obj.interview_at) ??
        asNullableString(obj.interview_date),
      company_brief:
        asString(obj.company_brief) ||
        briefFromStories ||
        asString(obj.organization_name),
      role_requirements:
        asString(obj.role_requirements) ||
        reqFromStories ||
        asString(obj.role_or_program),
      quick_notes: asString(obj.quick_notes ?? obj.prep_notes ?? obj.notes),
      star_answers,
      updated_at: asString(obj.updated_at),
    };
  },

  async putInterviewPrep(
    targetId: string,
    payload: InterviewPrepPutRequest
  ): Promise<InterviewPrep> {
    const packedStories: Record<string, string> = {
      ...(payload.star_answers ?? {}),
    };
    if (payload.company_brief !== undefined) {
      packedStories.__company_brief = payload.company_brief;
    }
    if (payload.role_requirements !== undefined) {
      packedStories.__role_requirements = payload.role_requirements;
    }

    const raw = await requestJson<unknown>(
      `/api/v1/interviews/${encodeURIComponent(targetId)}`,
      {
        method: "PUT",
        body: JSON.stringify({
          target_id: targetId,
          interview_date: payload.interview_at ?? null,
          star_stories: packedStories,
          prep_notes: payload.quick_notes ?? "",
        }),
      }
    );
    const obj = isObject(raw) ? raw : {};
    const starRaw = isObject(obj.star_answers)
      ? obj.star_answers
      : isObject(obj.star_stories)
        ? obj.star_stories
        : {};
    const star_answers: Record<string, string> = {};
    for (const [key, val] of Object.entries(starRaw)) {
      if (typeof val === "string" && !key.startsWith("__")) {
        star_answers[key] = val;
      }
    }
    return {
      target_id: asString(obj.target_id, targetId),
      interview_at:
        asNullableString(obj.interview_at) ??
        asNullableString(obj.interview_date),
      company_brief:
        asString(obj.company_brief) || asString(starRaw.__company_brief),
      role_requirements:
        asString(obj.role_requirements) ||
        asString(starRaw.__role_requirements),
      quick_notes: asString(obj.quick_notes ?? obj.prep_notes ?? obj.notes),
      star_answers,
      updated_at: asString(obj.updated_at),
    };
  },

  async syncSheets(dryRun = true): Promise<SyncResponse> {
    const raw = await requestJson<unknown>(
      `/api/v1/sync/sheets?dry_run=${dryRun ? "true" : "false"}`,
      { method: "POST" }
    );
    const obj = isObject(raw) ? raw : {};
    const pulled =
      asNumber(obj.sheets_corporate_pulled, 0) +
      asNumber(obj.sheets_scholarship_pulled, 0);
    return {
      status: asString(obj.status, "ok"),
      dry_run: asBoolean(obj.dry_run, dryRun),
      synced_count: asNumber(obj.synced_count, pulled),
      skipped_duplicates: asNumber(
        obj.skipped_duplicates,
        Math.max(0, pulled - asNumber(obj.new_targets_imported, 0))
      ),
      message: asString(
        obj.message,
        dryRun
          ? "Google Sheets dry-run sync simulated cleanly."
          : "Google Sheets two-way sync completed."
      ),
      timestamp: asString(obj.synced_at || obj.timestamp),
    };
  },

  async syncGmail(dryRun = true): Promise<SyncResponse> {
    const raw = await requestJson<unknown>(
      `/api/v1/sync/gmail?dry_run=${dryRun ? "true" : "false"}`,
      { method: "POST" }
    );
    const obj = isObject(raw) ? raw : {};
    const scanned =
      asNumber(obj.gmail_sent_scanned, 0) +
      asNumber(obj.gmail_drafts_scanned, 0);
    return {
      status: asString(obj.status, "ok"),
      dry_run: asBoolean(obj.dry_run, dryRun),
      synced_count: asNumber(obj.synced_count, scanned),
      skipped_duplicates: asNumber(obj.skipped_duplicates, 0),
      message: asString(
        obj.message,
        dryRun
          ? "Gmail metadata dry-run scan completed."
          : "Gmail metadata sync completed."
      ),
      timestamp: asString(obj.synced_at || obj.timestamp),
    };
  },
};
