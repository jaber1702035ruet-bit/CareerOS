import type { Metadata } from "next";
import { Suspense } from "react";
import { PrepWorkspace } from "@/components/prep/prep-workspace";
import { PageSkeleton } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "Follow-Ups & Interview Prep | CareerOS",
  description:
    "Overdue follow-up radar, live interview countdown, engineering STAR question bank, and auto-saving prep scratchpad.",
};

export default function PrepPage() {
  return (
    <Suspense fallback={<PageSkeleton rows={5} />}>
      <PrepWorkspace />
    </Suspense>
  );
}
