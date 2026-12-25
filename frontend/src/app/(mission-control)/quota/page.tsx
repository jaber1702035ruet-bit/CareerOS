import type { Metadata } from "next";
import { Suspense } from "react";
import { QuotaWorkspace } from "@/components/quota/quota-workspace";
import { PageSkeleton } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "24h Quota Guard | CareerOS",
  description:
    "Rolling 24-hour 400-email Gmail safety guard, lock countdown, append-only send ledger, and CSV export.",
};

export default function QuotaPage() {
  return (
    <Suspense fallback={<PageSkeleton rows={4} />}>
      <QuotaWorkspace />
    </Suspense>
  );
}
