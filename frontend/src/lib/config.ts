import type { FunnelStage, TrackType } from "@/types/careeros";

export interface PublicAppConfig {
  apiBaseUrl: string;
  authMode: "local" | "firebase";
  allowedOwnerEmail: string;
  profileLinkedinUrl: string;
  firebase: {
    apiKey: string;
    authDomain: string;
    projectId: string;
    appId: string;
  };
}

export function getPublicConfig(): PublicAppConfig {
  const rawApiBase =
    process.env.NEXT_PUBLIC_API_URL?.trim() ||
    process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ||
    "";
  const rawAuthMode = process.env.NEXT_PUBLIC_AUTH_MODE?.trim().toLowerCase();

  return {
    apiBaseUrl: rawApiBase.replace(/\/+$/, ""),
    authMode: rawAuthMode === "firebase" ? "firebase" : "local",
    allowedOwnerEmail:
      process.env.NEXT_PUBLIC_ALLOWED_OWNER_EMAIL?.trim() || "owner@example.com",
    profileLinkedinUrl:
      process.env.NEXT_PUBLIC_PROFILE_LINKEDIN_URL?.trim() ||
      "https://www.linkedin.com/in/careeros-engineer",
    firebase: {
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() ?? "",
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() ?? "",
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ?? "",
      appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim() ?? "",
    },
  };
}

export const FUNNEL_STAGES: readonly FunnelStage[] = [
  "Discovered",
  "Filtered",
  "Drafted",
  "Sent",
  "Follow-Up Due",
  "Replied",
  "Interview",
  "Offer / Accepted",
  "Archived",
] as const;

export const BANGLADESH_TAGS = [
  "2-day weekly holiday",
  "high growth",
] as const;

export const CORPORATE_ROLE_CATEGORIES = [
  "Process Development",
  "Manufacturing/Production",
  "Quality Control/Assurance",
  "Mechanical Project Management",
  "Continuous Improvement/Lean",
  "Reliability/Maintenance",
  "CNC/SolidWorks/AutoCAD",
] as const;

export const DHAKA_EMBASSY_ALLOWLIST: readonly string[] = [
  "Germany",
  "Netherlands",
  "France",
  "Switzerland",
  "Denmark",
  "Norway",
  "Sweden",
  "Spain",
  "Italy",
  "United Kingdom",
] as const;

export const BLOCKED_EUROPE_COUNTRIES: readonly string[] = [
  "Poland",
  "Czechia",
  "Austria",
  "Belgium",
  "Slovakia",
  "Hungary",
  "Romania",
  "Bulgaria",
  "Croatia",
  "Finland",
  "Estonia",
  "Lithuania",
  "Latvia",
  "Luxembourg",
  "Portugal",
  "Ireland",
  "Greece",
  "Malta",
  "Cyprus",
  "Slovenia",
] as const;

export const NON_EUROPE_TARGET_REGIONS: readonly string[] = [
  "Canada",
  "UAE",
  "Qatar",
  "Singapore",
  "Malaysia",
  "China",
  "Bangladesh",
] as const;

export interface AttachmentChecklistItem {
  id: string;
  label: string;
  detail: string;
}

export const ATTACHMENT_CHECKLISTS: Record<
  TrackType,
  readonly AttachmentChecklistItem[]
> = {
  corporate: [
    {
      id: "resume_pdf",
      label: "Resume (PDF)",
      detail: "Role-matched industrial metrics, GD&T, SPC, and Lean keywords verified.",
    },
    {
      id: "portfolio_pdf",
      label: "Mechanical Engineering Portfolio (PDF)",
      detail: "Includes fixture CAD visuals, OEE uplift benchmarks, and QC methodology.",
    },
  ],
  scholarship: [
    {
      id: "cv_pdf",
      label: "Academic CV (PDF)",
      detail: "Lists RUET Mechanical Engineering thesis, ANSYS Fluent work, and GPA.",
    },
    {
      id: "provisional_certificate_pdf",
      label: "Official Provisional Certificate (PDF)",
      detail: "Verified B.Sc. completion certification for 2027 intake review.",
    },
    {
      id: "moi_certificate_pdf",
      label: "English Medium of Instruction (MOI) Certificate (PDF)",
      detail: "Official university MOI confirmation attached alongside academic CV.",
    },
  ],
};

export interface InterviewQuestionItem {
  id: string;
  category:
    | "Industrial QC"
    | "Foundry / Machining"
    | "Process Development"
    | "Thermal / Mechanical Thesis";
  prompt: string;
  starFocus: string;
  technicalAnchor: string;
}

export const INTERVIEW_QUESTION_BANK: readonly InterviewQuestionItem[] = [
  {
    id: "qc-spc-drift",
    category: "Industrial QC",
    prompt:
      "Walk through how you detected and eliminated recurring dimensional drift on precision-machined housings using SPC.",
    starFocus:
      "Situation: elevated bore rejection rates across shifts. Action: deployed X-bar/R charts + Gage R&R + go/no-go datum fixtures. Result: 34% lower dimensional scrap.",
    technicalAnchor:
      "ASME Y14.5 GD&T datum precedence, Cpk >= 1.33 capability validation, and 8D corrective containment.",
  },
  {
    id: "qc-gage-rr",
    category: "Industrial QC",
    prompt:
      "How do you separate operator measurement variation from true process variation before escalating a supplier CAPA?",
    starFocus:
      "Run a crossed Gage R&R study across 3 operators x 10 parts x 3 trials; verify %GRR < 10% before issuing machining allowance revisions.",
    technicalAnchor:
      "ANOVA variance partitioning (repeatability vs reproducibility) and measurement resolution rule of 10.",
  },
  {
    id: "foundry-porosity",
    category: "Foundry / Machining",
    prompt:
      "Describe a root-cause investigation involving casting porosity or CNC fixture chatter that degraded surface roughness.",
    starFocus:
      "Audited porosity zones across shift batches, aligned gating/machining allowances with supplier CAPA, and consolidated 3 setups into a modular 2-stage datum fixture.",
    technicalAnchor:
      "Static FEA clamping deflection check, adaptive clearing engagement arcs, +24% tool life, and 19% cycle time gain.",
  },
  {
    id: "foundry-workholding",
    category: "Foundry / Machining",
    prompt:
      "What design rules govern your modular CNC workholding fixtures when balancing clamping rigidity against part distortion?",
    starFocus:
      "Apply 3-2-1 locating principles on primary cast datums, keep clamping forces aligned over rigid support pads, and validate elastic deformation under cutting loads.",
    technicalAnchor:
      "SolidWorks assembly stack-up, ANSYS static structural deflection < 0.015 mm, and Ra finish stability.",
  },
  {
    id: "process-smed-oee",
    category: "Process Development",
    prompt:
      "How did you diagnose bottlenecks on a high-mix assembly line and raise OEE by 12.4 percentage points within 8 weeks?",
    starFocus:
      "Conducted time-motion studies and VSM across 7 stations, separated internal vs external setup steps via SMED, and added SolidWorks Poka-Yoke jigs.",
    technicalAnchor:
      "Changeover cut from 38 min to 14 min, takt-time variance reduced by 28%, and single-piece flow balancing.",
  },
  {
    id: "process-pokayoke",
    category: "Process Development",
    prompt:
      "When line operators bypass standard work under shift pressure, how do you engineer reliability into the process?",
    starFocus:
      "Replace error-prone manual checks with physical orientation pins and visual Poka-Yoke assembly jigs so defects cannot progress downstream.",
    technicalAnchor:
      "PFMEA RPN scoring, visual SOP work instructions, and preventive maintenance scheduling.",
  },
  {
    id: "thesis-cfd-validation",
    category: "Thermal / Mechanical Thesis",
    prompt:
      "Explain how you achieved under 4.2% mean deviation between your ANSYS Fluent conjugate heat transfer model and benchtop rig data.",
    starFocus:
      "Established strict mesh-independence across three grid densities, calibrated wall y+ near pin-fin boundaries, and propagated thermocouple/anemometer uncertainties.",
    technicalAnchor:
      "Nusselt number vs pumping power trade-off, 21% higher thermal effectiveness per unit pressure drop, Kline-McClintock uncertainty.",
  },
  {
    id: "thesis-reynolds-regime",
    category: "Thermal / Mechanical Thesis",
    prompt:
      "Why did staggered hybrid fin pitch outperform uniform micro-channels across your tested Reynolds regimes, and where are the limits?",
    starFocus:
      "Periodic boundary-layer interruption enhances convective mixing while moderating entrance pressure losses until wake interference dominates at higher Re.",
    technicalAnchor:
      "Conjugate conduction-convection coupling, thermal resistance network, and laminar-to-transitional turbulence modeling.",
  },
] as const;

export function buildCleanSampleDraft(
  track: TrackType,
  linkedinUrl: string,
  targetName?: string,
  roleTitle?: string
): { subject: string; body: string } {
  const org = targetName?.trim() || (track === "corporate" ? "Nordic Precision Dynamics GmbH" : "KTH Thermal Propulsion Lab");
  const role =
    roleTitle?.trim() ||
    (track === "corporate"
      ? "Manufacturing Process Engineer"
      : "2027 PhD Fellowship in Conjugate Heat Transfer");
  const cleanLinkedin = linkedinUrl.trim().replace(/\/+$/, "");

  if (track === "corporate") {
    return {
      subject: `Application: ${role} — Manufacturing Process & SPC Reliability`,
      body: [
        `Dear Hiring Engineering Team,\nYour ${role} opening at ${org} aligns directly with my experience stabilizing multi-station assembly lines, implementing statistical process control, and redesigning modular CNC workholding fixtures. Having completed my B.Sc. in Mechanical Engineering at RUET, I focus on translating shop-floor metrology and SolidWorks fixture design into measurable reliability gains.`,
        `In recent industrial quality projects, I cut dimensional bore rejection rates by 34 percent through Gage R&R datum validation, reduced fixture changeover downtime from 38 to 14 minutes using SMED quick-change methods, and lifted cell OEE by 12.4 percentage points across shift handovers while lowering CNC cycle time by 19 percent.`,
        `I would welcome the opportunity to contribute disciplined process development to ${org}. I have attached my resume and mechanical engineering portfolio for your review, and further project details appear at ${cleanLinkedin}. Thank you for your time and consideration.`,
      ].join("\n\n"),
    };
  }

  return {
    subject: `2027 PhD Research Inquiry: ${role} — ${org}`,
    body: [
      `Dear Professor,\nYour group's experimental and numerical investigations at ${org} on ${role} match my mechanical engineering research trajectory for 2027 funded graduate study. Having completed my B.Sc. in Mechanical Engineering at RUET, I developed mesh-independent 3D ANSYS Fluent models of staggered pin-fin heat sinks across turbulent Reynolds regimes, identifying a hybrid fin pitch that raised thermal effectiveness per unit pressure drop by 21 percent.`,
      `To validate those numerical predictions, I propagated thermocouple and anemometer calibration uncertainties across benchtop wind-tunnel runs, achieving under 4.2 percent mean deviation between CFD results and experimental measurements. I am eager to apply this coupled computational fluid dynamics and laboratory metrology experience to your upcoming 2027 research projects.`,
      `I have attached my CV, official Provisional Certificate, and English Medium of Instruction (MOI) Certificate for your review, and my profile is available at ${cleanLinkedin}. Thank you very much for considering a brief discussion.`,
    ].join("\n\n"),
  };
}
