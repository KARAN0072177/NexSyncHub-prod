"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";
import {
  ArrowRight,
  Calendar,
  Cookie,
  Database,
  FileText,
  LockKeyhole,
  Scale,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

export type LegalDocRoute =
  | "/terms"
  | "/privacy"
  | "/cookies"
  | "/data-safety"
  | "/dpa";

export type LegalIconKey =
  | "scale"
  | "shield"
  | "cookie"
  | "database"
  | "file"
  | "lock"
  | "sparkles";

export type LegalHighlight = {
  icon: LegalIconKey;
  label: string;
  value: string;
  detail: string;
};

export type LegalSection = {
  id: string;
  number: string;
  title: string;
  summary?: string;
  content: ReactNode;
};

type LegalPageShellProps = {
  activeHref: LegalDocRoute;
  eyebrow: string;
  title: string;
  subtitle: string;
  lastUpdated: string;
  scope: string;
  highlights: LegalHighlight[];
  sections: LegalSection[];
  cta: {
    eyebrow: string;
    title: string;
    description: string;
    primaryLabel: string;
    primaryHref: string;
    secondaryLabel?: string;
    secondaryHref?: string;
  };
};

const LEGAL_NAV: {
  label: string;
  href: LegalDocRoute;
  icon: LegalIconKey;
}[] = [
  { label: "Terms & Conditions", href: "/terms", icon: "scale" },
  { label: "Privacy Policy", href: "/privacy", icon: "shield" },
  { label: "Cookie Policy", href: "/cookies", icon: "cookie" },
  { label: "Data Safety", href: "/data-safety", icon: "lock" },
  { label: "Data Processing (DPA)", href: "/dpa", icon: "database" },
];

function LegalIcon({
  name,
  className = "h-4 w-4",
}: {
  name: LegalIconKey;
  className?: string;
}) {
  switch (name) {
    case "scale":
      return <Scale className={className} />;
    case "shield":
      return <ShieldCheck className={className} />;
    case "cookie":
      return <Cookie className={className} />;
    case "database":
      return <Database className={className} />;
    case "lock":
      return <LockKeyhole className={className} />;
    case "sparkles":
      return <Sparkles className={className} />;
    case "file":
    default:
      return <FileText className={className} />;
  }
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.24em] text-indigo-300/80">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.9)]" />
      {children}
    </span>
  );
}

export function LegalCallout({
  title,
  children,
  tone = "indigo",
}: {
  title: string;
  children: ReactNode;
  tone?: "indigo" | "emerald" | "amber";
}) {
  const styles =
    tone === "emerald"
      ? "border-emerald-400/20 bg-emerald-500/[0.06] text-emerald-100/90"
      : tone === "amber"
      ? "border-amber-400/20 bg-amber-500/[0.06] text-amber-100/90"
      : "border-indigo-400/20 bg-indigo-500/[0.06] text-indigo-100/90";

  const titleColor =
    tone === "emerald"
      ? "text-emerald-300"
      : tone === "amber"
      ? "text-amber-300"
      : "text-indigo-300";

  return (
    <div className={`rounded-lg border p-4 text-sm leading-6 ${styles}`}>
      <p className={`font-semibold ${titleColor}`}>{title}</p>
      <div className="mt-1.5 text-gray-300">{children}</div>
    </div>
  );
}

export function LegalTable({
  headers,
  rows,
}: {
  headers: string[];
  rows: ReactNode[][];
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-white/10 bg-black/40">
      <table className="w-full min-w-[540px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-white/10 bg-white/[0.03] text-xs font-semibold uppercase tracking-[0.12em] text-gray-300">
            {headers.map((header) => (
              <th key={header} className="px-4 py-3">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.06] text-gray-300">
          {rows.map((cells, rowIdx) => (
            <tr
              key={rowIdx}
              className="transition-colors hover:bg-white/[0.02]"
            >
              {cells.map((cell, cellIdx) => (
                <td
                  key={cellIdx}
                  className={`px-4 py-3 align-top leading-6 ${
                    cellIdx === 0 ? "font-medium text-white" : "text-gray-400"
                  }`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function LegalPageShell({
  activeHref,
  eyebrow,
  title,
  subtitle,
  lastUpdated,
  scope,
  highlights,
  sections,
  cta,
}: LegalPageShellProps) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <div className="min-h-screen overflow-hidden bg-black text-white selection:bg-indigo-500/30 selection:text-white">
      <div className="fixed inset-0 -z-10 bg-[linear-gradient(to_right,#111_1px,transparent_1px),linear-gradient(to_bottom,#111_1px,transparent_1px)] bg-[size:60px_60px] opacity-20" />
      <div className="fixed inset-x-0 top-0 -z-10 h-96 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.12),transparent_65%)]" />
      <div className="fixed inset-x-0 bottom-0 -z-10 h-96 bg-[radial-gradient(ellipse_at_bottom,rgba(14,165,233,0.08),transparent_60%)]" />

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-6 pb-12 pt-32">
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
            className="space-y-6"
          >
            <Eyebrow>{eyebrow}</Eyebrow>

            <h1 className="max-w-4xl text-4xl font-bold leading-tight tracking-tighter sm:text-5xl lg:text-6xl">
              {title}
            </h1>

            <p className="max-w-3xl text-lg leading-8 text-gray-400">
              {subtitle}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-gray-300">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5">
                <Calendar className="h-3.5 w-3.5 text-indigo-300" />
                Last updated: {lastUpdated}
              </span>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                Applies to: {scope}
              </span>
            </div>

            {/* Legal document switcher */}
            <nav
              aria-label="Legal documents"
              className="flex flex-wrap gap-2 pt-3"
            >
              {LEGAL_NAV.map((item) => {
                const isActive = item.href === activeHref;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-all ${
                      isActive
                        ? "border-indigo-400/40 bg-indigo-500/15 text-white shadow-[0_0_20px_-6px_rgba(99,102,241,0.5)]"
                        : "border-white/10 bg-white/[0.02] text-gray-400 hover:border-white/20 hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    <LegalIcon
                      name={item.icon}
                      className={`h-3.5 w-3.5 ${
                        isActive ? "text-indigo-300" : "text-gray-500"
                      }`}
                    />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </motion.div>

          {/* Summary highlights */}
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {highlights.map((item, idx) => (
              <motion.div
                key={item.label}
                initial={shouldReduceMotion ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  delay: 0.04 * idx,
                  duration: 0.4,
                  ease: "easeOut",
                }}
                className="group rounded-lg border border-white/10 bg-white/[0.025] p-5 transition-colors duration-300 hover:border-indigo-300/25 hover:bg-white/[0.04]"
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-indigo-400/20 bg-indigo-400/10 text-indigo-300">
                    <LegalIcon name={item.icon} className="h-4 w-4" />
                  </div>
                  <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-500">
                    {item.label}
                  </span>
                </div>
                <p className="text-base font-semibold tracking-tight text-white">
                  {item.value}
                </p>
                <p className="mt-1.5 text-xs leading-5 text-gray-400">
                  {item.detail}
                </p>
              </motion.div>
            ))}
          </div>
        </section>

        {/* Body + Sticky Navigation */}
        <section className="mx-auto max-w-6xl px-6 py-10">
          <div className="grid gap-10 lg:grid-cols-[260px_1fr] lg:items-start">
            <aside className="space-y-6 lg:sticky lg:top-28">
              <div className="rounded-lg border border-white/10 bg-gray-950/70 p-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-300/80">
                  On this page
                </p>
                <ul className="mt-4 space-y-2 text-sm">
                  {sections.map((section) => (
                    <li key={section.id}>
                      <a
                        href={`#${section.id}`}
                        className="group flex items-start gap-2.5 rounded-md py-1 text-gray-400 transition-colors hover:text-white"
                      >
                        <span className="mt-0.5 font-mono text-xs text-indigo-400/80 group-hover:text-indigo-300">
                          {section.number}
                        </span>
                        <span className="leading-snug">{section.title}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-lg border border-white/10 bg-white/[0.02] p-5 text-xs leading-6 text-gray-400">
                <p className="font-semibold text-white">
                  Questions or requests?
                </p>
                <p className="mt-1.5">
                  Reach our team through the{" "}
                  <Link
                    href="/support-center"
                    className="text-indigo-300 underline decoration-indigo-400/40 underline-offset-4 hover:text-indigo-200"
                  >
                    Support Center
                  </Link>{" "}
                  or email{" "}
                  <a
                    href="mailto:support@karanart.com"
                    className="text-indigo-300 underline decoration-indigo-400/40 underline-offset-4 hover:text-indigo-200"
                  >
                    support@karanart.com
                  </a>
                  .
                </p>
              </div>
            </aside>

            <div className="space-y-6">
              {sections.map((section, index) => (
                <motion.article
                  key={section.id}
                  id={section.id}
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-60px" }}
                  transition={{
                    delay: Math.min(index * 0.03, 0.18),
                    duration: 0.4,
                    ease: "easeOut",
                  }}
                  className="scroll-mt-28 rounded-xl border border-white/10 bg-gray-950/60 p-6 sm:p-8"
                >
                  <div className="flex flex-wrap items-center gap-3 border-b border-white/[0.07] pb-4">
                    <span className="rounded-full border border-indigo-400/20 bg-indigo-400/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-indigo-300">
                      {section.number}
                    </span>
                    <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
                      {section.title}
                    </h2>
                  </div>

                  {section.summary && (
                    <p className="mt-4 text-sm font-medium leading-6 text-indigo-200/80">
                      {section.summary}
                    </p>
                  )}

                  <div className="mt-4 space-y-4 text-sm leading-7 text-gray-300 [&_strong]:font-semibold [&_strong]:text-white [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5 [&_ul]:text-gray-400 [&_code]:rounded [&_code]:border [&_code]:border-white/10 [&_code]:bg-white/[0.04] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_code]:text-indigo-200">
                    {section.content}
                  </div>
                </motion.article>
              ))}
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="mx-auto max-w-6xl px-6 pb-24 pt-10">
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            className="relative overflow-hidden rounded-xl border border-indigo-400/20 bg-indigo-500/[0.08] p-8 sm:p-10"
          >
            <div className="relative grid gap-8 md:grid-cols-[1fr_auto] md:items-center">
              <div>
                <Eyebrow>{cta.eyebrow}</Eyebrow>
                <h2 className="mt-4 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {cta.title}
                </h2>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-indigo-100/70">
                  {cta.description}
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link
                  href={cta.primaryHref}
                  className="group inline-flex items-center justify-center gap-2 rounded-lg bg-white px-6 py-3 text-sm font-semibold text-black transition-all hover:bg-gray-100"
                >
                  {cta.primaryLabel}
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
                {cta.secondaryLabel && cta.secondaryHref && (
                  <Link
                    href={cta.secondaryHref}
                    className="inline-flex items-center justify-center rounded-lg border border-white/15 bg-black/30 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                  >
                    {cta.secondaryLabel}
                  </Link>
                )}
              </div>
            </div>
          </motion.div>
        </section>
      </main>
    </div>
  );
}
