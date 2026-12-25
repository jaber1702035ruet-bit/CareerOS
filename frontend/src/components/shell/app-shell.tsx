"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  AlertTriangle,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  FileCheck2,
  Gauge,
  Globe2,
  KanbanSquare,
  Lock,
  LogOut,
  RefreshCw,
  Settings,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { useAppContext } from "@/components/providers/app-provider";
import {
  Card,
  StatusBadge,
  ThemeToggle,
  cn,
} from "@/components/ui/primitives";
import { careerOsApi } from "@/lib/api";
import { getPublicConfig } from "@/lib/config";

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: typeof KanbanSquare;
  showInMobileBar: boolean;
}

const NAV_ITEMS: readonly NavItem[] = [
  {
    href: "/",
    label: "Pipeline & Overview",
    shortLabel: "Pipeline",
    icon: KanbanSquare,
    showInMobileBar: true,
  },
  {
    href: "/visa",
    label: "Visa Pre-Filter",
    shortLabel: "Visa",
    icon: Globe2,
    showInMobileBar: true,
  },
  {
    href: "/linter",
    label: "Email Craft Linter",
    shortLabel: "Linter",
    icon: FileCheck2,
    showInMobileBar: true,
  },
  {
    href: "/quota",
    label: "24h Quota Guard",
    shortLabel: "Quota",
    icon: Gauge,
    showInMobileBar: true,
  },
  {
    href: "/prep",
    label: "Follow-Ups & Prep",
    shortLabel: "Prep",
    icon: CalendarClock,
    showInMobileBar: true,
  },
  {
    href: "/settings",
    label: "Workspace Settings",
    shortLabel: "Settings",
    icon: Settings,
    showInMobileBar: false,
  },
];

function getRouteMeta(pathname: string): { title: string; subtitle: string } {
  switch (pathname) {
    case "/visa":
      return {
        title: "Visa & Eligibility Pre-Filter",
        subtitle: "Dhaka-embassy allowlist, blocklist & Europass deterministic gate",
      };
    case "/linter":
      return {
        title: "Email Craft Linter & Gatekeeper",
        subtitle: "Plain-text outreach audit, attachment checklist & n8n dispatch lock",
      };
    case "/quota":
      return {
        title: "24h Send-Quota Safety Guard",
        subtitle: "Rolling 400/24h Gmail ceiling, warning thresholds & append-only log",
      };
    case "/prep":
      return {
        title: "Follow-Up Queue & Interview Hub",
        subtitle: "7d corporate / 10–14d academic radar, STAR bank & prep notes",
      };
    case "/settings":
      return {
        title: "Workspace Settings",
        subtitle: "Runtime safety flags, word bounds, follow-up cadence & auth lock",
      };
    default:
      return {
        title: "Pipeline & Overview",
        subtitle: "Dual-track engineering roles & 2027 funded PhD / scholarship control",
      };
  }
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const {
    auth,
    signIn,
    signOut,
    health,
    settings,
    quotaStatus,
    backendOffline,
    offlineMessage,
    refreshGlobals,
  } = useAppContext();

  const meta = getRouteMeta(pathname);
  const usedQuota = quotaStatus?.used_last_24h ?? 0;
  const hardCap = quotaStatus?.hard_cap ?? 400;
  const quotaTone =
    quotaStatus?.zone === "RED"
      ? "rose"
      : quotaStatus?.zone === "AMBER"
        ? "amber"
        : "emerald";

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await refreshGlobals();
    } finally {
      setRetrying(false);
    }
  };

  if (auth.mode === "firebase" && auth.loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-zinc-950">
        <Card className="w-full max-w-md p-6 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
            Verifying Single-Owner Session
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
            Checking Firebase Auth credentials against configured workspace owner...
          </p>
        </Card>
      </div>
    );
  }

  if (auth.mode === "firebase" && !auth.authorized) {
    const config = getPublicConfig();
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12 dark:bg-zinc-950">
        <Card className="w-full max-w-md p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
                <Compass className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
                  CareerOS Mission Control
                </p>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Single-Owner Access Lock
                </p>
              </div>
            </div>
            <ThemeToggle compact />
          </div>

          <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
            <p className="text-xs leading-relaxed text-slate-700 dark:text-zinc-300">
              Private tracker telemetry and outbound dispatch gates are locked to{" "}
              <span className="font-mono font-semibold text-slate-900 dark:text-zinc-100">
                {config.allowedOwnerEmail}
              </span>
              . Sign in with Google to unlock Mission Control.
            </p>
          </div>

          {auth.error && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{auth.error}</span>
            </div>
          )}

          <div className="mt-5 flex flex-col gap-2.5">
            <button
              id="firebase-google-signin-button"
              type="button"
              onClick={() => void signIn()}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              <UserCheck className="h-4 w-4" />
              Sign in with Google
            </button>
            <Link
              href="/portfolio"
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              View Public Engineering Portfolio
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full bg-slate-50 text-slate-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={cn(
          "hidden shrink-0 flex-col border-r border-slate-200/90 bg-white transition-[width] duration-200 lg:sticky lg:top-0 lg:flex lg:h-screen dark:border-zinc-800 dark:bg-[#0d0e12]",
          collapsed ? "w-[72px]" : "w-[252px]"
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-slate-200/90 px-3.5 dark:border-zinc-800">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-2.5 focus-visible:outline-none"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
              <Compass className="h-4 w-4" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
                  CareerOS
                </p>
                <p className="truncate font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Mission Control
                </p>
              </div>
            )}
          </Link>
          <button
            id="sidebar-collapse-button"
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav
          aria-label="Mission Control navigation"
          className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
                  active
                    ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-100",
                  collapsed && "justify-center px-0"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-200/90 p-2.5 space-y-2 dark:border-zinc-800">
          <Link
            href="/portfolio"
            prefetch={false}
            title={collapsed ? "Public Portfolio" : undefined}
            className={cn(
              "flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800",
              collapsed && "justify-center px-0"
            )}
          >
            <span className="flex items-center gap-2 truncate">
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
              {!collapsed && <span className="truncate">Public Portfolio</span>}
            </span>
          </Link>

          {!collapsed && (
            <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 py-2 dark:border-zinc-800 dark:bg-zinc-900/50">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[11px] font-medium text-slate-700 dark:text-zinc-300">
                  {auth.displayName ?? "Owner"}
                </span>
                <StatusBadge tone={auth.mode === "firebase" ? "indigo" : "neutral"}>
                  {auth.mode === "firebase" ? "Firebase" : "Local"}
                </StatusBadge>
              </div>
              <p className="mt-0.5 truncate font-mono text-[10px] text-slate-500 dark:text-zinc-500">
                {auth.email}
              </p>
              {auth.mode === "firebase" && (
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:text-rose-700 dark:text-rose-400"
                >
                  <LogOut className="h-3 w-3" />
                  Sign out
                </button>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Command Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200/90 bg-white/95 px-4 backdrop-blur-sm lg:px-6 dark:border-zinc-800 dark:bg-[#0d0e12]/95">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white lg:hidden"
              aria-label="CareerOS Home"
            >
              <Compass className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold tracking-tight text-slate-900 sm:text-base dark:text-zinc-100">
                {meta.title}
              </h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block dark:text-zinc-400">
                {meta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden items-center gap-1.5 md:flex">
              {settings?.dry_run_mode && (
                <StatusBadge tone="indigo">DRY-RUN</StatusBadge>
              )}
              {settings?.demo_mode && (
                <StatusBadge tone="amber">DEMO DATA</StatusBadge>
              )}
              <StatusBadge tone={backendOffline ? "rose" : "emerald"}>
                {backendOffline
                  ? "API Offline"
                  : health
                    ? `API Online (${health.storage_backend})`
                    : "Connecting"}
              </StatusBadge>
            </div>

            <Link
              href="/quota"
              className="inline-flex items-center"
              title="24h Rolling Quota Status"
            >
              <StatusBadge tone={quotaTone} className="font-mono tabular-nums">
                {usedQuota} / {hardCap}
              </StatusBadge>
            </Link>

            <Link
              href="/settings"
              aria-label="Workspace Settings"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 lg:hidden dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
            >
              <Settings className="h-4 w-4" />
            </Link>

            <ThemeToggle compact />
          </div>
        </header>

        {/* Actionable Backend Offline Banner */}
        {backendOffline && (
          <div
            role="alert"
            className="border-b border-rose-200 bg-rose-50 px-4 py-3 lg:px-6 dark:border-rose-500/30 dark:bg-rose-950/30"
          >
            <div className="mx-auto flex max-w-7xl flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <div className="min-w-0 text-xs">
                  <p className="font-semibold text-rose-900 dark:text-rose-200">
                    FastAPI Backend Unreachable ({careerOsApi.getApiDisplayBase()})
                  </p>
                  <p className="mt-0.5 text-rose-700 dark:text-rose-300">
                    {offlineMessage ?? "Start the backend service to load live pipeline data:"}{" "}
                    <code className="rounded bg-rose-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-rose-900/50">
                      uvicorn careeros.main:app --reload --host 127.0.0.1 --port 8000
                    </code>
                  </p>
                </div>
              </div>
              <button
                id="retry-backend-connection-button"
                type="button"
                onClick={() => void handleRetry()}
                disabled={retrying}
                className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-60 dark:border-rose-500/40 dark:bg-zinc-900 dark:text-rose-300 dark:hover:bg-rose-900/40"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", retrying && "animate-spin")} />
                Retry API
              </button>
            </div>
          </div>
        )}

        {/* Main Workspace Container */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 pb-24 lg:px-6 lg:py-6 lg:pb-8">
          {children}
        </main>
      </div>

      {/* Fixed Mobile Bottom Tab Bar (390px ergonomic thumb navigation) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-200/95 bg-white/95 backdrop-blur-md lg:hidden dark:border-zinc-800 dark:bg-[#0d0e12]/95"
      >
        {NAV_ITEMS.filter((item) => item.showInMobileBar).map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex flex-col items-center justify-center gap-1 py-2 text-[10px] font-medium transition-colors",
                active
                  ? "text-indigo-600 dark:text-indigo-400"
                  : "text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200"
              )}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate max-w-[64px]">{item.shortLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
