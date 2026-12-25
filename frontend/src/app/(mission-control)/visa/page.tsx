import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/primitives";
import { VisaWorkspace } from "@/components/visa/visa-workspace";

export const metadata: Metadata = {
  title: "Visa Pre-Filter | CareerOS",
  description:
    "Deterministic Dhaka-embassy allowlist, blocked jurisdiction check, and Europass CV eligibility filter.",
};

export default function VisaPage() {
  return (
    <Suspense fallback={<PageSkeleton rows={4} />}>
      <VisaWorkspace />
    </Suspense>
  );
}
