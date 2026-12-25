import type { ReactNode } from "react";
import { AppProvider } from "@/components/providers/app-provider";
import { AppShell } from "@/components/shell/app-shell";

export default function MissionControlLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <AppProvider>
      <AppShell>{children}</AppShell>
    </AppProvider>
  );
}
