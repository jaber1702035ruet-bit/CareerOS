"""Comprehensive tests for the pure Email Craft Linter engine."""

from __future__ import annotations

import pytest

from careeros.engines.email_linter import (
    CORPORATE_ATTACHMENT_PHRASE,
    SCHOLARSHIP_ATTACHMENT_PHRASE,
    lint_email,
)

LINKEDIN = "https://www.linkedin.com/in/careeros-engineer"


def _make_clean_corporate_body(word_target: int = 145) -> str:
    p1 = (
        "Dear Hiring Team,\n"
        "Your manufacturing engineering role aligns closely with my production quality "
        "and CNC fixture optimization projects where I cut scrap rates by 34 percent "
        "and lifted overall equipment effectiveness across assembly cells."
    )
    p3 = (
        f"I have attached {CORPORATE_ATTACHMENT_PHRASE} for your review, and additional "
        f"technical details are available at {LINKEDIN}."
    )
    used = len((p1 + " " + p3).split())
    needed_p2 = max(10, word_target - used)
    filler_words = [
        "engineering",
        "metrology",
        "control",
        "tolerance",
        "process",
        "reliability",
        "validation",
        "design",
        "thermal",
        "assembly",
    ]
    p2_tokens = [filler_words[i % len(filler_words)] for i in range(needed_p2)]
    p2 = " ".join(p2_tokens)
    return f"{p1}\n\n{p2}\n\n{p3}"


def _make_clean_scholarship_body() -> str:
    p1 = (
        "Dear Professor Lindqvist,\n"
        "Your funded 2027 graduate research in conjugate heat transfer and compact "
        "thermal management matches my mechanical engineering thesis on staggered pin-fin "
        "and micro-channel heat sinks and benchtop wind-tunnel validation in ANSYS Fluent "
        "for high-heat-flux cooling applications."
    )
    p2 = (
        "Across turbulent and transitional Reynolds regimes I conducted systematic mesh "
        "independence studies, evaluated Nusselt number enhancement relative to pumping "
        "pressure drop penalties, and propagated thermocouple and anemometer calibration "
        "uncertainties to maintain under four percent mean deviation against experimental "
        "measurements while documenting repeatable thermal boundary conditions and fluid "
        "property correlations suitable for peer-reviewed graduate laboratory continuation."
    )
    p3 = (
        f"I have attached {SCHOLARSHIP_ATTACHMENT_PHRASE} for your evaluation, and my "
        f"engineering background and research summary are available at {LINKEDIN}. Thank "
        "you very much for your time and consideration regarding 2027 cohort openings "
        "in your research laboratory."
    )
    return f"{p1}\n\n{p2}\n\n{p3}"


def _assert_offset_invariant(body: str, rule_code: str, expected_snippet: str) -> None:
    res = lint_email(track="corporate", body=body, linkedin_url=LINKEDIN)
    matching = [i for i in res.issues if i.rule_code == rule_code]
    assert matching, f"Expected rule {rule_code} to trigger on body"
    for issue in matching:
        if issue.matched_text:
            assert res.clean_plain_text[issue.start_offset : issue.end_offset] == issue.matched_text
    assert any(expected_snippet in issue.matched_text for issue in matching)


def test_clean_corporate_and_scholarship_pass_with_checklists() -> None:
    corp_body = _make_clean_corporate_body(145)
    corp_res = lint_email(
        track="corporate",
        body=corp_body,
        linkedin_url=LINKEDIN,
        checklist={"resume_pdf": True, "portfolio_pdf": False},
    )
    assert corp_res.passed is True
    assert corp_res.paragraph_count == 3
    assert 130 <= corp_res.word_count <= 185
    assert corp_res.required_attachment_phrase == CORPORATE_ATTACHMENT_PHRASE
    assert [c.key for c in corp_res.required_checklist] == ["resume_pdf", "portfolio_pdf"]
    assert corp_res.checklist_complete is False

    corp_done = lint_email(
        track="corporate",
        body=corp_body,
        linkedin_url=LINKEDIN,
        checklist={"resume_pdf": True, "portfolio_pdf": True},
    )
    assert corp_done.checklist_complete is True

    schol_res = lint_email(
        track="scholarship",
        body=_make_clean_scholarship_body(),
        linkedin_url=LINKEDIN,
        checklist={
            "cv_pdf": True,
            "provisional_certificate_pdf": True,
            "moi_certificate_pdf": True,
        },
    )
    assert schol_res.passed is True
    assert schol_res.required_attachment_phrase == SCHOLARSHIP_ATTACHMENT_PHRASE
    assert [c.key for c in schol_res.required_checklist] == [
        "cv_pdf",
        "provisional_certificate_pdf",
        "moi_certificate_pdf",
    ]
    assert schol_res.checklist_complete is True


def test_word_count_boundaries_and_slider_bounds() -> None:
    assert lint_email("corporate", _make_clean_corporate_body(129), LINKEDIN).passed is False
    assert lint_email("corporate", _make_clean_corporate_body(130), LINKEDIN).passed is True
    assert lint_email("corporate", _make_clean_corporate_body(185), LINKEDIN).passed is True
    assert lint_email("corporate", _make_clean_corporate_body(186), LINKEDIN).passed is False

    custom = lint_email(
        track="corporate",
        body=_make_clean_corporate_body(110),
        linkedin_url=LINKEDIN,
        min_words=100,
        max_words=120,
    )
    assert custom.passed is True
    assert custom.min_words == 100
    assert custom.max_words == 120


def test_paragraph_count_strictly_three() -> None:
    body = _make_clean_corporate_body(145).replace("\n\n", "\n", 1)
    res = lint_email("corporate", body, LINKEDIN)
    assert res.passed is False
    assert res.paragraph_count == 2
    assert any(i.rule_code == "STR_THREE_PARAGRAPHS" for i in res.issues)

    four_para = _make_clean_corporate_body(145) + "\n\nFourth paragraph."
    res4 = lint_email("corporate", four_para, LINKEDIN)
    assert res4.passed is False
    assert res4.paragraph_count == 4
    assert any(i.rule_code == "STR_THREE_PARAGRAPHS" for i in res4.issues)


@pytest.mark.parametrize(
    ("injection", "rule_code", "expected"),
    [
        ("<b>strong</b>", "FMT_HTML_TAG", "<b>"),
        ("<p>paragraph</p>", "FMT_HTML_TAG", "<p>"),
        ("**bold text**", "FMT_MARKDOWN", "**bold text**"),
        ("__underlined bold__", "FMT_MARKDOWN", "__underlined bold__"),
        ("*italic text*", "FMT_MARKDOWN", "*italic text*"),
        ("\n# Heading Line", "FMT_MARKDOWN", "# Heading Line"),
        ("[Portfolio](https://example.com)", "FMT_MARKDOWN", "[Portfolio](https://example.com)"),
        ("`inline_code`", "FMT_MARKDOWN", "`inline_code`"),
        ("```python\nx = 1\n```", "FMT_MARKDOWN", "```python"),
        ("https://www.google.com/url?q=https://example.com", "URL_REDIRECT_OR_TRACKER", "google.com/url"),
        ("https://lnkd.in/demo123", "URL_REDIRECT_OR_TRACKER", "lnkd.in/"),
        ("https://bit.ly/3demo", "URL_REDIRECT_OR_TRACKER", "bit.ly/"),
        ("https://tinyurl.com/demo", "URL_REDIRECT_OR_TRACKER", "tinyurl.com/"),
        ("https://nam01.safelinks.protection.outlook.com/?url=x", "URL_REDIRECT_OR_TRACKER", "safelinks.protection.outlook.com"),
        ("https://urldefense.proofpoint.com/v2/url?u=x", "URL_REDIRECT_OR_TRACKER", "urldefense.proofpoint.com"),
        ("https://u123.ct.sendgrid.net/ls/click", "URL_REDIRECT_OR_TRACKER", "sendgrid.net"),
        ("https://example.com/jobs?utm_source=newsletter", "URL_REDIRECT_OR_TRACKER", "utm_source="),
        ("Resume_Engineer.pdf", "BAN_FILENAME_OR_EXT", "Resume_Engineer.pdf"),
        ("CV_2027", "BAN_FILENAME_OR_EXT", "CV_2027"),
        ("Portfolio_ME", "BAN_FILENAME_OR_EXT", "Portfolio_ME"),
        ("MOI_RUET", "BAN_FILENAME_OR_EXT", "MOI_RUET"),
        ("Certificate_BSc", "BAN_FILENAME_OR_EXT", "Certificate_BSc"),
        ("attached as .pdf file", "BAN_FILENAME_OR_EXT", ".pdf"),
        ("document.docx", "BAN_FILENAME_OR_EXT", "document.docx"),
        ("bundle.zip", "BAN_FILENAME_OR_EXT", "bundle.zip"),
        ("1-page summary", "BAN_PAGE_COUNT", "1-page"),
        ("2-page dossier", "BAN_PAGE_COUNT", "2-page"),
        ("20-page portfolio", "BAN_PAGE_COUNT", "20-page"),
        ("spanning two pages", "BAN_PAGE_COUNT", "two pages"),
        ("unmodified results", "BAN_ROBOTIC_PHRASE", "unmodified"),
        ("verified production data", "BAN_ROBOTIC_PHRASE", "verified production data"),
        ("I hope this message finds you well.", "BAN_GENERIC_CLICHE", "I hope this message finds you well"),
        ("I am writing to express my interest in this role.", "BAN_GENERIC_CLICHE", "I am writing to express my interest"),
        ("To whom it may concern,", "BAN_GENERIC_CLICHE", "To whom it may concern"),
        ("expected 80000 BDT monthly", "BAN_LOCAL_CURRENCY", "BDT"),
        ("compensation in Taka", "BAN_LOCAL_CURRENCY", "Taka"),
        ("salary ৳65000", "BAN_LOCAL_CURRENCY", "৳"),
        ("Tk 50000 stipend", "BAN_LOCAL_CURRENCY", "Tk 50000"),
    ],
)
def test_banned_rules_and_exact_character_offsets(
    injection: str, rule_code: str, expected: str
) -> None:
    base = _make_clean_corporate_body(140)
    parts = base.split("\n\n")
    parts[1] = f"{parts[1]} {injection}"
    mutated = "\n\n".join(parts)
    _assert_offset_invariant(mutated, rule_code, expected)


def test_missing_or_tracked_linkedin_url_fails() -> None:
    no_li = _make_clean_corporate_body(145).replace(LINKEDIN, "https://example.com")
    res = lint_email("corporate", no_li, LINKEDIN)
    assert res.passed is False
    assert any(i.rule_code == "REQ_LINKEDIN_URL" for i in res.issues)

    tracked_li = _make_clean_corporate_body(145).replace(
        LINKEDIN, f"{LINKEDIN}?utm_source=email"
    )
    res_tracked = lint_email("corporate", tracked_li, LINKEDIN)
    assert res_tracked.passed is False
    codes = {i.rule_code for i in res_tracked.issues}
    assert "URL_REDIRECT_OR_TRACKER" in codes
    assert "REQ_LINKEDIN_URL" in codes


def test_missing_required_attachment_phrase_fails() -> None:
    body = _make_clean_corporate_body(145).replace(
        CORPORATE_ATTACHMENT_PHRASE, "my career documents"
    )
    res = lint_email("corporate", body, LINKEDIN)
    assert res.passed is False
    assert any(i.rule_code == "REQ_ATTACHMENT_PHRASE" for i in res.issues)
