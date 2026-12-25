import {
  ArrowUpRight,
  CheckCircle2,
  Compass,
  Download,
  GraduationCap,
  Layers,
  MapPin,
  Wrench,
} from "lucide-react";
import { Card, StatusBadge, ThemeToggle } from "@/components/ui/primitives";
import type { PortfolioData } from "@/types/careeros";

export function PortfolioShowcase({ data }: { data: PortfolioData }) {
  const { profile, metrics_highlights, case_studies, skills_matrix } = data;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Standalone Public Header (Zero Private Tracker Links or APIs) */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-sm dark:border-zinc-800 dark:bg-[#0d0e12]/95">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Compass className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
                Engineering Dossier
              </p>
              <p className="hidden truncate font-mono text-[10px] uppercase tracking-wider text-slate-500 sm:block dark:text-zinc-400">
                Mechanical · Manufacturing · Thermal-Fluid
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <a
              href={profile.linkedin_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              LinkedIn
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            <a
              id="download-portfolio-dossier-link"
              href={profile.portfolio_pdf_url}
              download="Engineering_Portfolio_Dossier.pdf"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white transition-colors hover:bg-indigo-700"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {profile.portfolio_pdf_label}
              </span>
              <span className="sm:hidden">Dossier PDF</span>
            </a>
            <ThemeToggle compact />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
        {/* Hero & Academic Background */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="p-6 sm:p-8 lg:col-span-8">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="indigo" wrap>
                {profile.availability}
              </StatusBadge>
              <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-zinc-400">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span>{profile.location}</span>
              </span>
            </div>

            <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-zinc-50">
              {profile.display_name}
            </h1>
            <p className="mt-2 text-sm font-medium text-indigo-700 sm:text-base dark:text-indigo-400">
              {profile.role_headline}
            </p>
            <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
              {profile.summary}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a
                href={profile.portfolio_pdf_url}
                download="Engineering_Portfolio_Dossier.pdf"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-medium text-white transition-colors hover:bg-indigo-700"
              >
                <Download className="h-4 w-4" />
                {profile.portfolio_pdf_label}
              </a>
              <a
                href={profile.linkedin_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Connect on LinkedIn
                <ArrowUpRight className="h-4 w-4" />
              </a>
            </div>
          </Card>

          <Card className="flex flex-col justify-between p-6 lg:col-span-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                <GraduationCap className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                Education & MOI
              </div>
              <div className="mt-4 space-y-4">
                {profile.education.map((edu) => (
                  <div
                    key={edu.degree}
                    className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-900/50"
                  >
                    <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                      {edu.degree}
                    </p>
                    <p className="mt-1 text-xs font-medium text-indigo-700 dark:text-indigo-400">
                      {edu.institution}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                      {edu.focus}
                    </p>
                    <div className="mt-3">
                      <StatusBadge tone="emerald">
                        {edu.medium_of_instruction}
                      </StatusBadge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </section>

        {/* 4 KPI Metric Highlights */}
        <section aria-label="Engineering Impact Metrics">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {metrics_highlights.map((metric) => (
              <Card key={metric.label} className="p-5">
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  {metric.label}
                </p>
                <p className="mt-2 font-mono text-3xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-zinc-50">
                  {metric.value}
                </p>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-zinc-400">
                  {metric.context}
                </p>
              </Card>
            ))}
          </div>
        </section>

        {/* 4 Industrial & Thesis Case Studies */}
        <section aria-label="Case Studies">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
                Selected Engineering & Research Case Studies
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Verified manufacturing process, metrology, CNC workholding, and CFD thesis projects.
              </p>
            </div>
            <Layers className="h-5 w-5 text-slate-400" />
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {case_studies.map((cs) => (
              <Card key={cs.id} className="flex flex-col justify-between p-6">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusBadge tone="indigo">{cs.category}</StatusBadge>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                      {cs.timeframe}
                    </span>
                  </div>

                  <h3 className="mt-3 text-base font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
                    {cs.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
                    {cs.summary}
                  </p>

                  <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-zinc-800">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                        Engineering Methodology
                      </p>
                      <ul className="mt-1.5 space-y-1 text-xs text-slate-700 dark:text-zinc-300">
                        {cs.methodology.map((step, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                            <span>{step}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        Quantified Outcomes
                      </p>
                      <ul className="mt-1.5 space-y-1 text-xs text-slate-800 dark:text-zinc-200">
                        {cs.outcomes.map((outcome, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                            <span>{outcome}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3.5 dark:border-zinc-800">
                  {cs.tools.map((tool) => (
                    <span
                      key={tool}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                    >
                      {tool}
                    </span>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        </section>

        {/* Skills Matrix */}
        <section aria-label="Technical Skills Matrix">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
                Technical Capabilities Matrix
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Core CAD/CAE, statistical quality control, manufacturing reliability, and research tooling.
              </p>
            </div>
            <Wrench className="h-5 w-5 text-slate-400" />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {skills_matrix.map((group) => (
              <Card key={group.group} className="p-5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                  {group.group}
                </h3>
                <ul className="mt-3 space-y-2.5">
                  {group.items.map((skill) => (
                    <li
                      key={skill.name}
                      className="flex flex-col gap-1 rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900/50"
                    >
                      <span className="font-medium text-slate-800 dark:text-zinc-200">
                        {skill.name}
                      </span>
                      <span className="font-mono text-[11px] text-indigo-700 dark:text-indigo-400">
                        {skill.level}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500 dark:border-zinc-800 dark:bg-[#0d0e12] dark:text-zinc-400">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6">
          <span>{profile.display_name}</span>
          <span>{profile.location}</span>
        </div>
      </footer>
    </div>
  );
}
