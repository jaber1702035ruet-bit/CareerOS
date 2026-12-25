import type { Metadata } from "next";
import { PortfolioShowcase } from "@/components/portfolio/portfolio-view";
import { loadPortfolioData } from "@/lib/portfolio-loader";

export const metadata: Metadata = {
  title: "Mechanical & Manufacturing Engineering Portfolio",
  description:
    "Public engineering showcase featuring process development, SPC quality control, CNC fixture CAD/CAE optimization, and conjugate heat transfer research.",
};

export default function PortfolioPage() {
  const data = loadPortfolioData();
  return <PortfolioShowcase data={data} />;
}
