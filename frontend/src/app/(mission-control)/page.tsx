import type { Metadata } from "next";
import { Suspense } from "react";
import { PipelineWorkspace } from "@/components/pipeline/pipeline-workspace";
import { PageSkeleton } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "Pipeline & Overview | CareerOS",
  description:
    "Dual-track outreach pipeline with 9-stage funnel analytics, Instant Duplicate Radar, and dry-run Sheets/Gmail sync.",
};

export default function PipelinePage() {
  return (
    <Suspense fallback={<PageSkeleton rows={5} />}>
      <PipelineWorkspace />
    </Suspense>
  );
}
