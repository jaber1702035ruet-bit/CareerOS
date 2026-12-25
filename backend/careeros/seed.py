"""Idempotent demo fixture seeding for CareerOS (all records tagged demo_record=True)."""

from __future__ import annotations

from datetime import datetime, timedelta

from careeros.config import AppConfig
from careeros.engines.email_linter import lint_email
from careeros.engines.followup_engine import (
    generate_default_question_bank,
    generate_default_star_stories,
)
from careeros.engines.visa_filter import evaluate_visa
from careeros.models import (
    DraftRecord,
    InterviewPrepRecord,
    SendLogRecord,
    TargetRecord,
    utc_now,
)
from careeros.storage import StorageRepository


def _build_corporate_demo_body(linkedin_url: str) -> str:
    return (
        "Dear Hiring Engineering Team,\n"
        "Your Manufacturing Process Engineer opening at Nordic Precision Dynamics aligns "
        "directly with my experience stabilizing multi-station assembly lines, implementing "
        "statistical process control, and redesigning modular CNC workholding fixtures. In "
        "recent industrial quality projects, I cut dimensional bore rejection rates by 34 "
        "percent through Gage R&R datum validation, reduced fixture changeover downtime from "
        "38 to 14 minutes using SMED quick-change methods, and lifted cell OEE by 12.4 "
        "percentage points across shift handovers while lowering CNC machining cycle time "
        "by 19 percent.\n\n"
        "Beyond shop-floor metrology and root-cause CAPA execution, I model structural fixture "
        "stiffness in SolidWorks and ANSYS Mechanical to eliminate tool chatter prior to "
        "production release. I would welcome the chance to contribute disciplined process "
        "engineering and tolerance reliability to your Stuttgart manufacturing operations.\n\n"
        "I have attached my resume and mechanical engineering portfolio for your review, and "
        f"further project details are available at {linkedin_url}. Thank you for your "
        "consideration and time."
    )


def _build_scholarship_demo_body(linkedin_url: str) -> str:
    return (
        "Dear Prof. Henrik Lindqvist,\n"
        "Your group's experimental and numerical investigations into high-heat-flux "
        "conjugate heat transfer closely match my mechanical engineering research trajectory "
        "for a 2027 funded PhD position at KTH Thermal Propulsion Lab. In my undergraduate "
        "thesis, I developed mesh-independent 3D ANSYS Fluent models of staggered pin-fin "
        "and micro-channel heat sinks across turbulent Reynolds regimes, identifying a hybrid "
        "fin pitch that raised thermal effectiveness per unit pressure drop by 21 percent.\n\n"
        "To validate those numerical predictions, I propagated thermocouple and anemometer "
        "calibration uncertainties across benchtop wind-tunnel runs, achieving under 4.2 "
        "percent mean deviation between CFD results and measurements. I am eager to bring "
        "this combined computational fluid dynamics and experimental validation rigor to your "
        "upcoming 2027 research projects.\n\n"
        "I have attached my CV, official Provisional Certificate, and English Medium of "
        "Instruction (MOI) Certificate for your review, and my profile is available at "
        f"{linkedin_url}. Thank you very much for your time."
    )


def seed_demo_data(
    repo: StorageRepository,
    config: AppConfig,
    now: datetime | None = None,
) -> dict[str, int]:
    """Idempotently populate fictional demo targets, drafts, interview preps, and send_logs."""
    base_now = now or utc_now()
    settings = repo.get_settings(config)
    linkedin_url = settings.profile_linkedin_url

    seed_target_specs: list[dict[str, object]] = [
        {
            "id": "seed-corp-001",
            "track": "corporate",
            "organization_name": "Nordic Precision Dynamics GmbH",
            "role_or_program": "Manufacturing Process Engineer",
            "contact_name": "Elena Hoffmann",
            "contact_email": "careers@nordic-precision.example",
            "country": "Germany",
            "city": "Stuttgart",
            "job_url": "https://nordic-precision.example/jobs/mfg-process-01",
            "job_description": "Process development, SPC quality control, CNC fixture optimization in Stuttgart.",
            "status": "Drafted",
            "region_tags": [],
            "notes": "Demo PASS Dhaka-Embassy Europe target with lint-ready draft.",
            "sent_at": None,
            "days_ago": 3,
        },
        {
            "id": "seed-corp-002",
            "track": "corporate",
            "organization_name": "Vistula Precision Manufacturing Sp. z o.o.",
            "role_or_program": "Quality Systems Engineer",
            "contact_name": "Piotr Kowalski",
            "contact_email": "hr@vistula-precision.example",
            "country": "Poland",
            "city": "Wroclaw",
            "job_url": "https://vistula-precision.example/careers/qc-02",
            "job_description": "Industrial quality assurance and supplier audits in Wroclaw, Poland.",
            "status": "Filtered",
            "region_tags": [],
            "notes": "Demo BLOCK Poland target (no Dhaka embassy for Type D visa).",
            "sent_at": None,
            "days_ago": 4,
        },
        {
            "id": "seed-corp-003",
            "track": "corporate",
            "organization_name": "Bavaria Drive Components GmbH",
            "role_or_program": "CAD / CNC Production Engineer",
            "contact_name": "Stefan Braun",
            "contact_email": "jobs@bavaria-drive.example",
            "country": "Germany",
            "city": "Munich",
            "job_url": "https://bavaria-drive.example/roles/cad-cnc",
            "job_description": "Please submit your application in Europass CV format along with transcripts.",
            "status": "Filtered",
            "region_tags": [],
            "notes": "Demo SKIP Europass target in Germany.",
            "sent_at": None,
            "days_ago": 2,
        },
        {
            "id": "seed-corp-004",
            "track": "corporate",
            "organization_name": "Delft Mechatronics Systems B.V.",
            "role_or_program": "Industrial Metrology & Process Engineer",
            "contact_name": "Bram van Dijk",
            "contact_email": "recruitment@delft-mechatronics.example",
            "country": "Netherlands",
            "city": "Delft",
            "job_url": "https://delft-mechatronics.example/careers/metrology",
            "job_description": "High-precision metrology, GD&T tolerance stack-up, and lean manufacturing.",
            "status": "Sent",
            "region_tags": [],
            "notes": "Demo overdue Sent corporate target (9 days old > 7-day cadence).",
            "sent_at": base_now - timedelta(days=9),
            "days_ago": 10,
        },
        {
            "id": "seed-corp-005",
            "track": "corporate",
            "organization_name": "Bengal Precision Castings Ltd.",
            "role_or_program": "Senior Foundry & QC Process Lead",
            "contact_name": "Tariq Mahmud",
            "contact_email": "talent@bengal-castings.example",
            "country": "Bangladesh",
            "city": "Dhaka",
            "job_url": "https://bengal-castings.example/jobs/foundry-qc",
            "job_description": "Foundry defect elimination, 2-day weekly holiday, high growth manufacturing plant.",
            "status": "Interview",
            "region_tags": ["2-day weekly holiday", "high growth"],
            "notes": "Demo Interview target in Bangladesh with full STAR & technical bank.",
            "sent_at": base_now - timedelta(days=11),
            "days_ago": 14,
        },
        {
            "id": "seed-corp-006",
            "track": "corporate",
            "organization_name": "Meghna Industrial Automation Ltd.",
            "role_or_program": "Process Development Engineer",
            "contact_name": "Nadia Rahman",
            "contact_email": "careers@meghna-automation.example",
            "country": "Bangladesh",
            "city": "Gazipur",
            "job_url": "https://meghna-automation.example/careers/process-dev",
            "job_description": "High growth automation integration and assembly line balancing.",
            "status": "Discovered",
            "region_tags": ["high growth"],
            "notes": "Demo Bangladesh high growth target.",
            "sent_at": None,
            "days_ago": 1,
        },
        {
            "id": "seed-corp-007",
            "track": "corporate",
            "organization_name": "Gulf Turbine Services LLC",
            "role_or_program": "Mechanical Reliability Engineer",
            "contact_name": "Omar Al Mansoor",
            "contact_email": "hr@gulf-turbine.example",
            "country": "UAE",
            "city": "Dubai",
            "job_url": "https://gulf-turbine.example/jobs/reliability",
            "job_description": "Rotating equipment diagnostics and thermal performance monitoring in Dubai.",
            "status": "Replied",
            "region_tags": [],
            "notes": "Demo Non-Europe PASS target (Dubai, UAE) with positive recruiter reply.",
            "sent_at": base_now - timedelta(days=6),
            "days_ago": 8,
        },
        {
            "id": "seed-schol-001",
            "track": "scholarship",
            "organization_name": "KTH Thermal Propulsion Lab",
            "role_or_program": "2027 PhD Fellowship in Conjugate Heat Transfer",
            "contact_name": "Prof. Henrik Lindqvist",
            "contact_email": "henrik.lindqvist@kth-thermal.example",
            "country": "Sweden",
            "city": "Stockholm",
            "job_url": "https://kth-thermal.example/2027-phd-cht",
            "job_description": "Funded 2027 doctoral research on micro-channel cooling and CFD validation.",
            "status": "Drafted",
            "region_tags": [],
            "notes": "Demo Dhaka-Embassy Europe scholarship target with lint-ready draft.",
            "sent_at": None,
            "days_ago": 2,
        },
        {
            "id": "seed-schol-002",
            "track": "scholarship",
            "organization_name": "Grenoble Fluid Mechanics Institute",
            "role_or_program": "2027 Funded MSc/PhD Track in Convective Cooling",
            "contact_name": "Prof. Clara Moreau",
            "contact_email": "clara.moreau@grenoble-fluids.example",
            "country": "France",
            "city": "Grenoble",
            "job_url": "https://grenoble-fluids.example/2027-convective",
            "job_description": "Experimental thermo-fluids and uncertainty quantification in Grenoble.",
            "status": "Sent",
            "region_tags": [],
            "notes": "Demo overdue scholarship Sent target (12 days old >= 10-day academic cadence).",
            "sent_at": base_now - timedelta(days=12),
            "days_ago": 13,
        },
        {
            "id": "seed-schol-003",
            "track": "scholarship",
            "organization_name": "ETH Conjugate Heat Group",
            "role_or_program": "2027 PhD Research Assistantship — Turbomachinery Cooling",
            "contact_name": "Prof. Lukas Meier",
            "contact_email": "lukas.meier@eth-heat.example",
            "country": "Switzerland",
            "city": "Zurich",
            "job_url": "https://eth-heat.example/2027-turbomachinery",
            "job_description": "Conjugate heat transfer and optical thermometry.",
            "status": "Interview",
            "region_tags": [],
            "notes": "Demo Switzerland PASS scholarship target in Interview stage.",
            "sent_at": base_now - timedelta(days=14),
            "days_ago": 18,
        },
        {
            "id": "seed-schol-004",
            "track": "scholarship",
            "organization_name": "Danube Robotics & Thermo Lab",
            "role_or_program": "2027 Doctoral Scholarship in Mechatronic Cooling",
            "contact_name": "Prof. Marek Novak",
            "contact_email": "marek.novak@danube-thermo.example",
            "country": "Czechia",
            "city": "Prague",
            "job_url": "https://danube-thermo.example/2027-phd",
            "job_description": "Thermal actuation research in Prague, Czech Republic.",
            "status": "Filtered",
            "region_tags": [],
            "notes": "Demo BLOCK Czechia target.",
            "sent_at": None,
            "days_ago": 5,
        },
    ]

    targets_created = 0
    for spec in seed_target_specs:
        target_id = str(spec["id"])
        if repo.get_target(target_id, include_demo=True) is not None:
            continue

        visa_res = evaluate_visa(
            country=str(spec["country"]),
            job_description=str(spec["job_description"]),
            region_tags=list(spec["region_tags"]),  # type: ignore[arg-type]
        )
        created_ts = base_now - timedelta(days=int(spec["days_ago"]))  # type: ignore[arg-type]
        target = TargetRecord(
            id=target_id,
            track=spec["track"],  # type: ignore[arg-type]
            organization_name=str(spec["organization_name"]),
            role_or_program=str(spec["role_or_program"]),
            contact_name=str(spec["contact_name"]),
            contact_email=str(spec["contact_email"]),
            country=visa_res.normalized_country or str(spec["country"]),
            city=str(spec["city"]),
            job_url=str(spec["job_url"]),
            job_description=str(spec["job_description"]),
            status=spec["status"],  # type: ignore[arg-type]
            visa_verdict=visa_res.verdict,
            visa_reasons=visa_res.reasons,
            region_tags=visa_res.tags,
            europass_required=visa_res.europass_detected,
            notes=str(spec["notes"]),
            sent_at=spec["sent_at"],  # type: ignore[arg-type]
            source="seed",
            demo_record=True,
            created_at=created_ts,
            updated_at=created_ts,
        )
        repo.upsert_target(target)
        targets_created += 1

    drafts_created = 0
    draft_specs = [
        (
            "seed-draft-corp-001",
            "seed-corp-001",
            "corporate",
            "Application: Manufacturing Process Engineer — Nordic Precision Dynamics",
            _build_corporate_demo_body(linkedin_url),
            {"resume_pdf": True, "portfolio_pdf": True},
        ),
        (
            "seed-draft-schol-001",
            "seed-schol-001",
            "scholarship",
            "2027 PhD Research Inquiry: Conjugate Heat Transfer — KTH Thermal Propulsion Lab",
            _build_scholarship_demo_body(linkedin_url),
            {
                "cv_pdf": True,
                "provisional_certificate_pdf": True,
                "moi_certificate_pdf": True,
            },
        ),
    ]
    for draft_id, target_id, track, subject, body, checklist in draft_specs:
        if repo.get_draft(draft_id, include_demo=True) is not None:
            continue
        lint_res = lint_email(
            track=track,  # type: ignore[arg-type]
            body=body,
            linkedin_url=linkedin_url,
            min_words=settings.linter_min_words,
            max_words=settings.linter_max_words,
            checklist=checklist,
        )
        draft = DraftRecord(
            id=draft_id,
            target_id=target_id,
            track=track,  # type: ignore[arg-type]
            subject=subject,
            body=body,
            checklist=checklist,
            lint_result=lint_res,
            lint_passed=lint_res.passed,
            checklist_complete=lint_res.checklist_complete,
            demo_record=True,
            created_at=base_now - timedelta(days=1),
            updated_at=base_now - timedelta(hours=12),
        )
        repo.upsert_draft(draft)
        drafts_created += 1

    preps_created = 0
    prep_targets = [
        ("seed-prep-corp-005", "seed-corp-005", "Dr. Imran Chowdhury", base_now + timedelta(days=3)),
        ("seed-prep-schol-003", "seed-schol-003", "Prof. Lukas Meier", base_now + timedelta(days=5)),
    ]
    for prep_id, target_id, interviewer, iv_date in prep_targets:
        if repo.get_interview_prep(target_id, include_demo=True) is not None:
            continue
        target = repo.get_target(target_id, include_demo=True)
        if target is None:
            continue
        questions = generate_default_question_bank(
            track=target.track,
            role_or_program=target.role_or_program,
            organization_name=target.organization_name,
        )
        if questions:
            questions[0].answer_notes = (
                "Emphasize Gage R&R <10% tolerance band and X-bar/R bore concentricity charts."
            )
            questions[0].practiced = True
        prep = InterviewPrepRecord(
            id=prep_id,
            target_id=target.id,
            organization_name=target.organization_name,
            role_or_program=target.role_or_program,
            track=target.track,
            interview_date=iv_date,
            interviewer_name=interviewer,
            meeting_link="https://meet.example.com/careeros-demo-interview",
            star_stories=generate_default_star_stories(
                track=target.track,
                role_or_program=target.role_or_program,
                organization_name=target.organization_name,
            ),
            technical_focus_areas=[
                "Industrial QC (SPC, Gage R&R, GD&T)",
                "Foundry & CNC Machining",
                "Process Development (VSM, SMED, OEE)",
                "Thermal-Mechanical CFD Thesis",
            ],
            question_bank=questions,
            prep_notes="Review tolerance stack-up examples and benchtop validation error metrics before call.",
            demo_record=True,
            created_at=base_now - timedelta(days=2),
            updated_at=base_now - timedelta(hours=6),
        )
        repo.upsert_interview_prep(prep)
        preps_created += 1

    logs_created = 0
    send_log_schedule: list[tuple[str, str, str, str, str, str, timedelta]] = [
        (
            "seed-sendlog-001",
            "seed-corp-004",
            "corporate",
            "Delft Mechatronics Systems B.V.",
            "recruitment@delft-mechatronics.example",
            "Application: Industrial Metrology & Process Engineer",
            timedelta(days=9),
        ),
        (
            "seed-sendlog-002",
            "seed-schol-002",
            "scholarship",
            "Grenoble Fluid Mechanics Institute",
            "clara.moreau@grenoble-fluids.example",
            "2027 Funded MSc/PhD Track Inquiry — Convective Cooling",
            timedelta(days=12),
        ),
        (
            "seed-sendlog-003",
            "seed-corp-005",
            "corporate",
            "Bengal Precision Castings Ltd.",
            "talent@bengal-castings.example",
            "Application: Senior Foundry & QC Process Lead",
            timedelta(days=11),
        ),
        (
            "seed-sendlog-004",
            "seed-corp-007",
            "corporate",
            "Gulf Turbine Services LLC",
            "hr@gulf-turbine.example",
            "Application: Mechanical Reliability Engineer",
            timedelta(days=6),
        ),
        (
            "seed-sendlog-005",
            "seed-schol-003",
            "scholarship",
            "ETH Conjugate Heat Group",
            "lukas.meier@eth-heat.example",
            "2027 PhD Inquiry — Turbomachinery Cooling",
            timedelta(days=14),
        ),
        (
            "seed-sendlog-006",
            "seed-corp-hist-01",
            "corporate",
            "Rhein Valley Automation GmbH",
            "jobs@rhein-automation.example",
            "Process Development Engineer — Portfolio & Resume",
            timedelta(hours=18),
        ),
        (
            "seed-sendlog-007",
            "seed-corp-hist-02",
            "corporate",
            "Lyon Precision Tooling SAS",
            "talent@lyon-tooling.example",
            "CNC Manufacturing & Fixture Design Application",
            timedelta(hours=14),
        ),
        (
            "seed-sendlog-008",
            "seed-schol-hist-01",
            "scholarship",
            "TU Delft Aero-Thermal Lab",
            "p.vermeer@tudelft-aero.example",
            "2027 PhD Research Inquiry — Pin-Fin Heat Sinks",
            timedelta(hours=10),
        ),
        (
            "seed-sendlog-009",
            "seed-corp-hist-03",
            "corporate",
            "Bergen Offshore Systems AS",
            "careers@bergen-offshore.example",
            "Mechanical Quality & Reliability Application",
            timedelta(hours=6),
        ),
        (
            "seed-sendlog-010",
            "seed-corp-hist-04",
            "corporate",
            "Basel Micro-Machining AG",
            "hr@basel-micro.example",
            "Manufacturing Engineer Application — Basel",
            timedelta(hours=3),
        ),
        (
            "seed-sendlog-011",
            "seed-corp-hist-05",
            "corporate",
            "Madrid Industrial Robotics SL",
            "jobs@madrid-robotics.example",
            "Lean Process Optimization Application",
            timedelta(days=2),
        ),
        (
            "seed-sendlog-012",
            "seed-schol-hist-02",
            "scholarship",
            "Milan Energy & Fluid Systems",
            "e.rossi@milan-fluids.example",
            "2027 Graduate Scholarship Inquiry — Thermal Modeling",
            timedelta(days=4),
        ),
    ]

    for log_id, target_id, track, org, email, subj, delta in send_log_schedule:
        if repo.get_send_log(log_id) is not None:
            continue
        repo.append_send_log(
            SendLogRecord(
                id=log_id,
                target_id=target_id,
                draft_id=None,
                track=track,  # type: ignore[arg-type]
                organization_name=org,
                contact_email=email,
                subject=subj,
                status="sent",
                source="local",
                external_message_id=f"mock-seed-{log_id}",
                sent_at=base_now - delta,
                demo_record=True,
            )
        )
        logs_created += 1

    return {
        "targets_created": targets_created,
        "drafts_created": drafts_created,
        "preps_created": preps_created,
        "send_logs_created": logs_created,
    }
