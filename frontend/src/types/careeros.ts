export type TrackType = "corporate" | "scholarship";

export type FunnelStage =
  | "Discovered"
  | "Filtered"
  | "Drafted"
  | "Sent"
  | "Follow-Up Due"
  | "Replied"
  | "Interview"
  | "Offer / Accepted"
  | "Archived";

export type VisaVerdict = "PASS" | "BLOCK" | "SKIP" | "BLOCK/SKIP" | "REVIEW";

export type QuotaZone = "GREEN" | "AMBER" | "RED";

export type LinterSeverity = "error" | "warning";

export type ThemeMode = "light" | "dark";

export interface HealthResponse {
  status: string;
  storage_backend: string;
  demo_mode: boolean;
  dry_run_mode: boolean;
  auth_mode: string;
  timestamp: string;
}

export interface SettingsModel {
  demo_mode: boolean;
  dry_run_mode: boolean;
  auth_mode: string;
  storage_backend: string;
  allowed_owner_email: string;
  profile_linkedin_url: string;
  linter_min_words: number;
  linter_max_words: number;
  corporate_followup_days: number;
  academic_followup_days: number;
  quota_hard_cap: number;
  quota_warning_threshold: number;
  quota_lock_threshold: number;
}

export interface SettingsPatchRequest {
  demo_mode?: boolean;
  dry_run_mode?: boolean;
  linter_min_words?: number;
  linter_max_words?: number;
  corporate_followup_days?: number;
  academic_followup_days?: number;
  profile_linkedin_url?: string;
}

export interface TargetRecord {
  id: string;
  track: TrackType;
  name: string;
  contact_name: string;
  contact_email: string;
  role_title: string;
  country: string;
  status: FunnelStage;
  source: string;
  job_description: string;
  role_category: string;
  tags: string[];
  visa_verdict: VisaVerdict | null;
  visa_reason: string | null;
  last_contacted_at: string | null;
  followup_due_at: string | null;
  interview_at: string | null;
  notes: string;
  demo_record: boolean;
  created_at: string;
  updated_at: string;
}

export interface TargetCreateRequest {
  track: TrackType;
  name: string;
  contact_name: string;
  contact_email: string;
  role_title: string;
  country: string;
  job_url?: string;
  status?: FunnelStage;
  source?: string;
  job_description?: string;
  role_category?: string;
  tags?: string[];
  notes?: string;
  duplicate_override?: boolean;
}

export interface TargetUpdateRequest {
  track?: TrackType;
  name?: string;
  contact_name?: string;
  contact_email?: string;
  role_title?: string;
  country?: string;
  job_url?: string;
  status?: FunnelStage;
  source?: string;
  job_description?: string;
  role_category?: string;
  tags?: string[];
  visa_verdict?: VisaVerdict | null;
  visa_reason?: string | null;
  interview_at?: string | null;
  notes?: string;
  last_contacted_at?: string | null;
  duplicate_override?: boolean;
}

export interface DuplicateCheckRequest {
  contact_email?: string;
  name?: string;
  job_url?: string;
  role_title?: string;
  track?: TrackType;
}

export interface DuplicateMatch {
  id: string;
  name: string;
  contact_email: string;
  role_title: string;
  status: FunnelStage;
  source: string;
  last_contacted_at: string | null;
  match_reason: string;
}

export interface DuplicateCheckResponse {
  is_duplicate: boolean;
  confidence: "exact" | "fuzzy" | "none";
  matches: DuplicateMatch[];
  message: string;
}

export interface VisaEvaluateRequest {
  country: string;
  job_description: string;
  role_category?: string;
  tags?: string[];
  track?: TrackType;
}

export interface VisaEvaluateResponse {
  verdict: VisaVerdict;
  region_group: string;
  europass_detected: boolean;
  reasons: string[];
  summary: string;
  matched_rules: string[];
}

export interface LinterIssue {
  rule_id: string;
  severity: LinterSeverity;
  message: string;
  matched_text: string;
  start_offset: number | null;
  end_offset: number | null;
  field: "subject" | "body";
}

export interface LinterRuleCheck {
  rule_id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface LinterEvaluateRequest {
  track: TrackType;
  subject: string;
  body: string;
  min_words?: number;
  max_words?: number;
  target_id?: string;
}

export interface LinterEvaluateResponse {
  passed: boolean;
  word_count: number;
  min_words: number;
  max_words: number;
  paragraph_count: number;
  issues: LinterIssue[];
  checks: LinterRuleCheck[];
}

export interface EmailDraft {
  target_id: string;
  track: TrackType;
  subject: string;
  body: string;
  attachments_confirmed: string[];
  linter_passed: boolean;
  updated_at: string;
}

export interface DraftPutRequest {
  track: TrackType;
  subject: string;
  body: string;
  attachments_confirmed: string[];
  linter_passed: boolean;
}

export interface DailyQuotaPoint {
  date: string;
  sent: number;
  dry_run: number;
  blocked: number;
}

export interface QuotaStatus {
  used_last_24h: number;
  hard_cap: number;
  remaining: number;
  warning_threshold: number;
  lock_threshold: number;
  zone: QuotaZone;
  is_locked: boolean;
  next_slot_frees_at: string | null;
  daily_series: DailyQuotaPoint[];
}

export interface SendLogEntry {
  id: string;
  target_id: string;
  recipient_email: string;
  recipient_name: string;
  track: TrackType;
  subject: string;
  status: string;
  dry_run: boolean;
  sent_at: string;
  error_message: string | null;
}

export interface DispatchRequest {
  target_id: string;
  subject: string;
  body: string;
  track: TrackType;
  attachments_confirmed: string[];
  dry_run?: boolean;
  duplicate_override?: boolean;
}

export interface DispatchResponse {
  dispatched: boolean;
  dry_run: boolean;
  status: string;
  message: string;
  send_log_id: string | null;
  quota_status: QuotaStatus | null;
}

export interface FollowUpItem {
  target: TargetRecord;
  days_since_sent: number;
  threshold_days: number;
  overdue_by_days: number;
}

export interface InterviewPrep {
  target_id: string;
  interview_at: string | null;
  company_brief: string;
  role_requirements: string;
  quick_notes: string;
  star_answers: Record<string, string>;
  updated_at: string;
}

export interface InterviewPrepPutRequest {
  interview_at?: string | null;
  company_brief?: string;
  role_requirements?: string;
  quick_notes?: string;
  star_answers?: Record<string, string>;
}

export interface SyncResponse {
  status: string;
  dry_run: boolean;
  synced_count: number;
  skipped_duplicates: number;
  message: string;
  timestamp: string;
}

export interface AuthSessionState {
  mode: "local" | "firebase";
  loading: boolean;
  email: string | null;
  displayName: string | null;
  authorized: boolean;
  error: string | null;
}

export interface PortfolioEducation {
  degree: string;
  institution: string;
  focus: string;
  medium_of_instruction: string;
}

export interface PortfolioProfile {
  display_name: string;
  role_headline: string;
  location: string;
  availability: string;
  summary: string;
  linkedin_url: string;
  portfolio_pdf_label: string;
  portfolio_pdf_url: string;
  education: PortfolioEducation[];
}

export interface PortfolioMetric {
  label: string;
  value: string;
  context: string;
}

export interface PortfolioCaseStudy {
  id: string;
  category: string;
  title: string;
  timeframe: string;
  summary: string;
  methodology: string[];
  outcomes: string[];
  tools: string[];
}

export interface PortfolioSkillItem {
  name: string;
  level: string;
}

export interface PortfolioSkillGroup {
  group: string;
  items: PortfolioSkillItem[];
}

export interface PortfolioData {
  profile: PortfolioProfile;
  metrics_highlights: PortfolioMetric[];
  case_studies: PortfolioCaseStudy[];
  skills_matrix: PortfolioSkillGroup[];
}
