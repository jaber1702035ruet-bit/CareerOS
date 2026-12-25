import type { Metadata } from "next";
import { Suspense } from "react";
import { SettingsWorkspace } from "@/components/settings/settings-workspace";
import { PageSkeleton } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "Workspace Settings | CareerOS",
  description:
    "Adjust DEMO_MODE, DRY_RUN_MODE, Email Linter word bounds, follow-up intervals, and inspect Firebase Auth status.",
};

export default function SettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton rows={3} />}>
      <SettingsWorkspace />
    </Suspense>
  );
}
