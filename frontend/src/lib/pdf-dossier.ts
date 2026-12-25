import type { PortfolioData } from "@/types/careeros";

function sanitizePdfText(input: string): string {
  return input
    .replace(/[\u2014\u2013]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

interface TextLine {
  text: string;
  font: "F1" | "F2";
  size: number;
  leading: number;
  indent?: number;
}

/**
 * Generates a standards-compliant multi-page PDF 1.4 engineering portfolio dossier
 * directly from `content/portfolio.json` without external native binaries.
 */
export function buildPortfolioDossierPdf(data: PortfolioData): Uint8Array {
  const lines: TextLine[] = [];

  const pushHeading = (title: string) => {
    lines.push({ text: "", font: "F2", size: 10, leading: 8 });
    lines.push({ text: title, font: "F2", size: 12, leading: 16 });
  };

  const pushParagraph = (body: string, size = 9.5, indent = 0, maxChars = 92) => {
    for (const wrapped of wrapText(body, maxChars)) {
      lines.push({ text: wrapped, font: "F1", size, leading: size + 4, indent });
    }
  };

  lines.push({
    text: data.profile.display_name,
    font: "F2",
    size: 16,
    leading: 20,
  });
  lines.push({
    text: data.profile.role_headline,
    font: "F2",
    size: 11,
    leading: 15,
  });
  lines.push({
    text: `${data.profile.location} | ${data.profile.availability}`,
    font: "F1",
    size: 9,
    leading: 13,
  });
  lines.push({
    text: `LinkedIn: ${data.profile.linkedin_url}`,
    font: "F1",
    size: 9,
    leading: 14,
  });

  pushHeading("EXECUTIVE SUMMARY");
  pushParagraph(data.profile.summary);

  pushHeading("EDUCATION");
  for (const edu of data.profile.education) {
    lines.push({
      text: `${edu.degree} - ${edu.institution}`,
      font: "F2",
      size: 9.5,
      leading: 14,
    });
    pushParagraph(`Focus: ${edu.focus} | MOI: ${edu.medium_of_instruction}`, 9, 10, 88);
  }

  pushHeading("VERIFIED IMPACT METRICS");
  for (const metric of data.metrics_highlights) {
    pushParagraph(`${metric.label}: ${metric.value} (${metric.context})`, 9.5, 8, 88);
  }

  pushHeading("ENGINEERING CASE STUDIES & RESEARCH");
  for (const cs of data.case_studies) {
    lines.push({ text: "", font: "F1", size: 8, leading: 5 });
    lines.push({
      text: `[${cs.category}] ${cs.title}`,
      font: "F2",
      size: 10,
      leading: 14,
    });
    pushParagraph(cs.summary, 9, 0, 92);
    for (const item of cs.methodology) {
      pushParagraph(`- Method: ${item}`, 8.8, 10, 88);
    }
    for (const outcome of cs.outcomes) {
      pushParagraph(`* Outcome: ${outcome}`, 8.8, 10, 88);
    }
    pushParagraph(`Tools: ${cs.tools.join(", ")}`, 8.5, 10, 88);
  }

  pushHeading("TECHNICAL SKILLS MATRIX");
  for (const group of data.skills_matrix) {
    lines.push({
      text: group.group,
      font: "F2",
      size: 9.5,
      leading: 14,
    });
    for (const skill of group.items) {
      pushParagraph(`- ${skill.name} [${skill.level}]`, 8.8, 10, 88);
    }
  }

  // Paginate lines across Letter/A4-safe vertical bounds (y from 752 down to 54)
  const pages: string[] = [];
  let streamOps: string[] = [];
  let y = 752;

  const flushPage = () => {
    if (streamOps.length > 0) {
      pages.push(streamOps.join("\n"));
      streamOps = [];
    }
    y = 752;
  };

  for (const line of lines) {
    if (y - line.leading < 54) {
      flushPage();
    }
    if (line.text.trim().length > 0) {
      const x = 48 + (line.indent ?? 0);
      const safe = sanitizePdfText(line.text);
      streamOps.push(`BT /${line.font} ${line.size} Tf ${x} ${y.toFixed(1)} Td (${safe}) Tj ET`);
    }
    y -= line.leading;
  }
  flushPage();

  if (pages.length === 0) {
    pages.push("BT /F1 11 Tf 48 740 Td (CareerOS Engineering Portfolio) Tj ET");
  }

  // Build PDF object table:
  // 1: Catalog, 2: Pages, 3: Helvetica (F1), 4: Helvetica-Bold (F2),
  // then pairs of (Page object, Content stream object)
  const objects: string[] = [];
  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  const pageObjectIds: number[] = [];
  const nextObjStart = 5;
  for (let i = 0; i < pages.length; i += 1) {
    pageObjectIds.push(nextObjStart + i * 2);
  }

  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjectIds.length} >>\nendobj\n`
  );
  objects.push(
    "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"
  );
  objects.push(
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n"
  );

  for (let i = 0; i < pages.length; i += 1) {
    const pageId = nextObjStart + i * 2;
    const contentId = pageId + 1;
    const stream = pages[i];
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  }

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const header = "%PDF-1.4\n";
  chunks.push(encoder.encode(header));

  const offsets: number[] = [0];
  let byteOffset = Buffer.byteLength(header, "latin1");

  for (const obj of objects) {
    offsets.push(byteOffset);
    const bytes = Buffer.from(obj, "latin1");
    chunks.push(bytes);
    byteOffset += bytes.length;
  }

  const xrefOffset = byteOffset;
  const xrefLines: string[] = [
    `xref\n0 ${objects.length + 1}\n`,
    "0000000000 65535 f \n",
  ];
  for (let i = 1; i <= objects.length; i += 1) {
    xrefLines.push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(Buffer.from(xrefLines.join("") + trailer, "latin1"));

  const totalLength = chunks.reduce((acc, part) => acc + part.length, 0);
  const out = new Uint8Array(totalLength);
  let pos = 0;
  for (const part of chunks) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}
