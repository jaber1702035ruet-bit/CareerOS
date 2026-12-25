import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { PortfolioData } from "@/types/careeros";

function resolvePortfolioJsonPath(): string {
  const candidates = [
    path.resolve(process.cwd(), "..", "content", "portfolio.json"),
    path.resolve(process.cwd(), "content", "portfolio.json"),
    "/content/portfolio.json",
  ];
  for (const candidate of candidates) {
    if (existsSync(/*turbopackIgnore: true*/ candidate)) {
      return candidate;
    }
  }
  throw new Error(
    "Unable to locate content/portfolio.json for public engineering portfolio."
  );
}

/**
 * Loads public-only engineering portfolio content from ../content/portfolio.json
 * strictly on the server. Never reads private tracker tables or APIs.
 */
export function loadPortfolioData(): PortfolioData {
  const filePath = resolvePortfolioJsonPath();
  const raw = readFileSync(/*turbopackIgnore: true*/ filePath, "utf-8");
  const parsed: unknown = JSON.parse(raw);

  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("Invalid portfolio.json structure.");
  }
  return parsed as PortfolioData;
}
