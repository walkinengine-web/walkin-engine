'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Header } from './header';
import { Footer } from './footer';
import { ChevronRightIcon, CheckIcon } from './icons';
import { Reveal } from './primitives';

/**
 * MarketingLayout — a consistent shell for the marketing/support pages
 * (About, Contact, FAQ, Solutions). Gives every page the same header, a
 * shared page-hero, a bottom CTA band and the site footer so the whole
 * marketing site reads as one product.
 */
export function MarketingLayout({
  eyebrow,
  title,
  subtitle,
  children,
  wide = false,
}: {
  eyebrow?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="min-h-screen bg-white text-wink-ink">
      <Header />
      <main>
        {/* Page hero */}
        <section className="relative overflow-hidden border-b border-[#e5e9dc] bg-wink-soft">
          <div aria-hidden className="wink-hero-mesh pointer-events-none absolute right-0 top-0 h-full w-[55%] max-w-[720px]" />
          <div className="wink-container relative py-14 sm:py-16">
            {eyebrow && <p className="wink-eyebrow mb-3">{eyebrow}</p>}
            <h1 className="wink-h2 max-w-3xl text-3xl sm:text-4xl">{title}</h1>
            {subtitle && (
              <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-neutral-600">{subtitle}</p>
            )}
          </div>
        </section>

        {/* Page body */}
        <div className={`wink-container py-14 sm:py-16 ${wide ? '' : 'max-w-4xl'}`}>{children}</div>

        {/* Bottom CTA band */}
        <section className="bg-wink-soft">
          <div className="wink-container">
            <div className="wink-card flex flex-col items-start gap-5 p-8 sm:flex-row sm:items-center sm:justify-between sm:p-10">
              <div>
                <h2 className="wink-h2 text-2xl">Ready to grow your local business?</h2>
                <p className="mt-2 max-w-lg text-[15px] text-neutral-600">
                  Start your free 7-day trial and let the AI team do the work.
                </p>
              </div>
              <Link href="/register" className="wink-btn shrink-0">
                Start Free Trial
                <ChevronRightIcon className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}

/** A reusable FAQ accordion (used on the FAQ + Contact pages). */
export function FaqAccordion({ items }: { items: { q: string; a: string }[] }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="divide-y divide-[#e5e9dc] overflow-hidden rounded-2xl border border-[#e5e9dc] bg-white">
      {items.map((it, i) => {
        const isOpen = open === i;
        return (
          <div key={i} className="bg-white">
            <button
              type="button"
              onClick={() => setOpen(isOpen ? null : i)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
            >
              <span className="text-[15px] font-bold text-wink-ink">{it.q}</span>
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-wink-soft text-wink-lime2 transition-transform ${
                  isOpen ? 'rotate-45' : ''
                }`}
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
            </button>
            {isOpen && <p className="px-5 pb-5 text-[14px] leading-relaxed text-neutral-600">{it.a}</p>}
          </div>
        );
      })}
    </div>
  );
}

/** A small stat / value card used across marketing pages. */
export function InfoCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="wink-card p-6">
      <h3 className="text-[15px] font-extrabold text-wink-ink">{title}</h3>
      <div className="mt-2 text-[14px] leading-relaxed text-neutral-600">{children}</div>
    </div>
  );
}

/** A check-bullet list item. */
export function CheckItem({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5 text-[14px] font-medium text-wink-ink">
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-wink-lime">
        <CheckIcon className="h-3 w-3 text-wink-ink" />
      </span>
      {children}
    </li>
  );
}

/** A wrapped reveal for page sections. */
export function Block({ children }: { children: ReactNode }) {
  return (
    <Reveal>
      <div className="space-y-4 text-[15px] leading-relaxed text-neutral-600">{children}</div>
    </Reveal>
  );
}
