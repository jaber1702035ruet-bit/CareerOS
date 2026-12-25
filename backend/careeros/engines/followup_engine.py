"""Pure deterministic Follow-Up Cadence & Interview STAR Prep engine."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime, timedelta

from careeros.models import (
    FollowUpItem,
    InterviewQuestionItem,
    TargetRecord,
    Track,
    ensure_utc,
    utc_now,
)


def _build_followup_suggestion(
    target: TargetRecord,
    days_since_sent: int,
) -> tuple[str, str]:
    greeting_name = target.contact_name.strip() or (
        "Professor" if target.track == "scholarship" else "Hiring Team"
    )
    if target.track == "corporate":
        subject = f"Follow-up: {target.role_or_program} application — {target.organization_name}"
        body = (
            f"Dear {greeting_name},\n\n"
            f"I am following up on my application sent {days_since_sent} days ago for the "
            f"{target.role_or_program} role at {target.organization_name}. My background in "
            f"manufacturing process development, statistical process control, and CNC fixture "
            f"design aligns closely with your team's production reliability priorities.\n\n"
            f"Please let me know if any additional engineering samples or scheduling details "
            f"would be helpful as you review candidates.\n\n"
            f"Best regards"
        )
    else:
        subject = f"Follow-up: 2027 Graduate Research Inquiry ({target.role_or_program})"
        body = (
            f"Dear {greeting_name},\n\n"
            f"I hope your semester is going well. I wanted to kindly follow up on my note sent "
            f"{days_since_sent} days ago regarding 2027 funded graduate research opportunities in "
            f"{target.role_or_program} at {target.organization_name}.\n\n"
            f"Given my mechanical engineering thesis on conjugate heat transfer modeling and "
            f"experimental validation, I would welcome a brief conversation if your group is "
            f"recruiting for the 2027 cohort.\n\n"
            f"Respectfully"
        )
    return subject, body


def evaluate_followups(
    targets: Sequence[TargetRecord],
    corporate_followup_days: int = 7,
    academic_followup_days: int = 10,
    now: datetime | None = None,
) -> list[FollowUpItem]:
    """Identify Sent / Follow-Up Due targets exceeding track-specific cadence thresholds."""
    current_now = ensure_utc(now) or utc_now()
    items: list[FollowUpItem] = []

    for target in targets:
        if target.status not in {"Sent", "Follow-Up Due"}:
            continue
        sent_at = ensure_utc(target.sent_at)
        if sent_at is None:
            continue

        reference_dt = ensure_utc(target.last_followup_at) or sent_at
        threshold_days = (
            target.followup_days
            if target.followup_days is not None
            else (
                corporate_followup_days
                if target.track == "corporate"
                else academic_followup_days
            )
        )

        elapsed_since_ref = current_now - reference_dt
        if elapsed_since_ref < timedelta(days=threshold_days):
            continue

        days_since_sent = max(0, int((current_now - sent_at).total_seconds() // 86400))
        days_since_ref = max(0, int(elapsed_since_ref.total_seconds() // 86400))
        overdue_by_days = max(0, days_since_ref - threshold_days)

        suggested_subject, suggested_body = _build_followup_suggestion(target, days_since_sent)
        items.append(
            FollowUpItem(
                target_id=target.id,
                track=target.track,
                organization_name=target.organization_name,
                role_or_program=target.role_or_program,
                contact_name=target.contact_name,
                contact_email=target.contact_email,
                status=target.status,
                sent_at=sent_at,
                days_since_sent=days_since_sent,
                threshold_days=threshold_days,
                overdue_by_days=overdue_by_days,
                followup_count=target.followup_count,
                suggested_subject=suggested_subject,
                suggested_body=suggested_body,
            )
        )

    items.sort(
        key=lambda item: (-item.overdue_by_days, -item.days_since_sent, item.organization_name)
    )
    return items


def generate_default_star_stories(
    track: Track,
    role_or_program: str = "",
    organization_name: str = "",
) -> dict[str, str]:
    """Return structured STAR narrative prompts tailored to mechanical engineering roles."""
    context = f"{role_or_program} at {organization_name}".strip()
    if track == "scholarship":
        return {
            "situation": f"Preparing research background for {context or '2027 graduate lab'}: experimental thermal-fluid benchtop setup showed divergence across high-Reynolds runs.",
            "task": "Isolate boundary-condition and thermocouple calibration errors while validating a mesh-independent 3D conjugate heat transfer CFD model.",
            "action": "Performed grid convergence (GCI) studies in ANSYS Fluent, propagated instrument uncertainty, and calibrated sensor placement against steady-state energy balance.",
            "result": "Achieved <4.2% mean deviation against benchtop rig measurements and identified a hybrid fin geometry with 21% higher thermal effectiveness per pressure drop.",
        }
    return {
        "situation": f"In a multi-shift precision mechanical assembly cell relevant to {context or 'manufacturing operations'}, dimensional scrap and changeover delays slowed throughput.",
        "task": "Stabilize line OEE, reduce dimensional rejection rates on mating bores, and shorten fixture setup changeover time.",
        "action": "Implemented X-bar/R SPC charts, conducted Gage R&R on GD&T datums, redesigned modular SolidWorks workholding jigs, and applied SMED step separation.",
        "result": "Cut dimensional scrap by 34%, reduced changeover time from 38 to 14 minutes, lowered CNC cycle time by 19%, and lifted OEE by +12.4%.",
    }


def generate_default_question_bank(
    track: Track,
    role_or_program: str = "",
    organization_name: str = "",
) -> list[InterviewQuestionItem]:
    """Generate the default STAR & Technical Question Bank across all 4 core engineering pillars."""
    focus = organization_name or ("the research group" if track == "scholarship" else "the plant")
    return [
        InterviewQuestionItem(
            id="q-qc-spc-1",
            category="industrial_qc",
            question=(
                f"Walk through how you use SPC (X-bar/R charts), Gage R&R, and 8D/CAPA "
                f"to contain recurring dimensional drift at {focus}."
            ),
            star_prompt="Highlight datum selection (ASME Y14.5 GD&T), measurement repeatability vs. part variation, and root-cause containment.",
        ),
        InterviewQuestionItem(
            id="q-qc-metrology-2",
            category="industrial_qc",
            question="How do you distinguish between special-cause tool wear and common-cause process variation on the shop floor?",
            star_prompt="Contrast control limits vs. tolerance specs (Cpk/Ppk) and describe an intervention threshold you established.",
        ),
        InterviewQuestionItem(
            id="q-foundry-machining-1",
            category="foundry_machining",
            question="Describe how you resolved a casting defect (porosity/shrinkage) or CNC chatter issue through tooling or fixture redesign.",
            star_prompt="Explain machining allowance coordination, FEA clamping stiffness evaluation, and measurable scrap/tool-life gains.",
        ),
        InterviewQuestionItem(
            id="q-foundry-machining-2",
            category="foundry_machining",
            question="What GD&T datum scheme and modular workholding principles prevent stack-up errors across multi-face CNC operations?",
            star_prompt="Detail 3-2-1 location, datum target stability, and Poka-Yoke orientation pins.",
        ),
        InterviewQuestionItem(
            id="q-process-dev-1",
            category="process_development",
            question="Tell me about a time you balanced a bottlenecked assembly or manufacturing line using Value Stream Mapping and SMED.",
            star_prompt="Quantify takt time, internal vs. external setup conversion, WIP reduction, and sustained OEE improvement.",
        ),
        InterviewQuestionItem(
            id="q-process-dev-2",
            category="process_development",
            question="How do you design Standard Operating Procedures (SOPs) and visual controls so operators sustain cycle-time improvements across shifts?",
            star_prompt="Focus on floor validation, operator feedback loops, and error-proofing.",
        ),
        InterviewQuestionItem(
            id="q-thermal-thesis-1",
            category="thermal_mechanical_thesis",
            question="Explain your conjugate heat transfer CFD methodology: turbulence model choice, y+ wall treatment, mesh independence, and experimental validation.",
            star_prompt="Quote Reynolds range, Nusselt vs. pumping-power trade-off, uncertainty propagation, and <4.2% validation deviation.",
        ),
        InterviewQuestionItem(
            id="q-thermal-thesis-2",
            category="thermal_mechanical_thesis",
            question=f"How does your undergraduate thesis translate into a 2027 research roadmap or thermal-mechanical engineering contribution for {role_or_program or focus}?",
            star_prompt="Bridge governing physics, numerical rigor, and real hardware constraints.",
        ),
        InterviewQuestionItem(
            id="q-star-behavioral-1",
            category="behavioral_star",
            question="Describe a high-pressure cross-functional disagreement between production targets and quality standards, and how you resolved it with data.",
            star_prompt="Use STAR: Situation, Task, Action (objective metrology data), Result (mutual buy-in & defect prevention).",
        ),
    ]
