import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import bundledPortfolio from "@/data/portfolio.json";
import type { PortfolioData } from "@/types/careeros";

function resolvePortfolioJsonPath(): string | null {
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
  return null;
}

/**
 * Loads public-only engineering portfolio content from ../content/portfolio.json
 * when available, falling back to the bundled src/data/portfolio.json for isolated
 * Vercel Root Directory = frontend deployments. Never reads private tracker APIs.
 */
export function loadPortfolioData(): PortfolioData {
  const filePath = resolvePortfolioJsonPath();
  if (filePath) {
    const raw = readFileSync(/*turbopackIgnore: true*/ filePath, "utf-8");
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      throw new Error("Invalid portfolio.json structure.");
    }
    return parsed as PortfolioData;
  }
  return bundledPortfolio as PortfolioData;
}
