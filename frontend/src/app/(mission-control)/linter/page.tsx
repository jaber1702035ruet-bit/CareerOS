import type { Metadata } from "next";
import { Suspense } from "react";
import { LinterWorkspace } from "@/components/linter/linter-workspace";
import { PageSkeleton } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "Email Craft Linter & Gatekeeper | CareerOS",
  description:
    "Plain-text email craft audit, offending character span inspector, attachment gatekeeper, and n8n dispatch lock.",
};

export default function LinterPage() {
  return (
    <Suspense fallback={<PageSkeleton rows={5} />}>
      <LinterWorkspace />
    </Suspense>
  );
}
