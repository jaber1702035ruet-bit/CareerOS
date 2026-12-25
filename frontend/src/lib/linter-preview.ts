import type { LinterIssue } from "@/types/careeros";

export interface HighlightSegment {
  text: string;
  issue: LinterIssue | null;
  start: number;
  end: number;
}

/**
 * Splits `text` into plain and highlighted offending spans using issue character offsets,
 * falling back to case-insensitive substring matching if offsets are omitted.
 */
export function buildHighlightedSegments(
  text: string,
  issues: readonly LinterIssue[],
  field: "subject" | "body"
): HighlightSegment[] {
  if (!text) {
    return [];
  }

  const relevant = issues.filter((issue) => issue.field === field);
  if (relevant.length === 0) {
    return [{ text, issue: null, start: 0, end: text.length }];
  }

  interface Span {
    start: number;
    end: number;
    issue: LinterIssue;
  }

  const spans: Span[] = [];
  for (const issue of relevant) {
    if (
      typeof issue.start_offset === "number" &&
      typeof issue.end_offset === "number" &&
      issue.start_offset >= 0 &&
      issue.end_offset > issue.start_offset &&
      issue.end_offset <= text.length
    ) {
      spans.push({
        start: issue.start_offset,
        end: issue.end_offset,
        issue,
      });
    } else if (issue.matched_text && issue.matched_text.trim().length > 0) {
      const needle = issue.matched_text;
      const idx = text.toLowerCase().indexOf(needle.toLowerCase());
      if (idx !== -1) {
        spans.push({
          start: idx,
          end: idx + needle.length,
          issue,
        });
      }
    }
  }

  if (spans.length === 0) {
    return [{ text, issue: null, start: 0, end: text.length }];
  }

  spans.sort((a, b) => a.start - b.start || b.end - a.end);

  const merged: Span[] = [];
  for (const span of spans) {
    const prev = merged[merged.length - 1];
    if (!prev || span.start >= prev.end) {
      merged.push(span);
    } else if (span.end > prev.end && prev.issue.severity !== "error" && span.issue.severity === "error") {
      // Split previous warning span if a higher-severity error overlaps later
      merged[merged.length - 1] = { ...prev, end: span.start };
      merged.push(span);
    }
  }

  const segments: HighlightSegment[] = [];
  let cursor = 0;

  for (const span of merged) {
    if (span.start > cursor) {
      segments.push({
        text: text.slice(cursor, span.start),
        issue: null,
        start: cursor,
        end: span.start,
      });
    }
    if (span.end > span.start) {
      segments.push({
        text: text.slice(span.start, span.end),
        issue: span.issue,
        start: span.start,
        end: span.end,
      });
    }
    cursor = Math.max(cursor, span.end);
  }

  if (cursor < text.length) {
    segments.push({
      text: text.slice(cursor),
      issue: null,
      start: cursor,
      end: text.length,
    });
  }

  return segments;
}
