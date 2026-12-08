'use client';

import Link from 'next/link';
import { CheckIcon, TrophyIcon, ChevronRightIcon } from './icons';
import { Reveal, SectionHead } from './primitives';
import { PRICING } from './data';

const PLAN_ICONS: Record<string, 'shield' | 'trophy' | 'star'> = {
  Starter: 'shield',
  Growth: 'trophy',
  Pro: 'star',
};

export function Pricing() {
  return (
    <section id="pricing" className="bg-white py-16 sm:py-20">
      <div className="wink-container">
        <SectionHead
          center
          eyebrow="Simple, Flexible Plans"
          title="Choose the Right Growth Plan for Your Business."
          subtitle="Start with what you need today and expand as you grow."
        />

        <div className="mx-auto grid max-w-4xl grid-cols-1 gap-5 md:grid-cols-3">
          {PRICING.map((p, i) => {
            const featured = p.badge != null;
            const IcoKey = PLAN_ICONS[p.name] ?? 'shield';
            return (
              <Reveal key={p.name} delay={i * 80}>
                <div
                  className={`wink-card wink-card-lift relative flex h-full flex-col p-6 ${
                    featured ? 'ring-2 ring-wink-lime' : ''
                  }`}
                >
                  {featured && (
                    <span className="absolute right-4 top-4 rounded-full bg-wink-lime px-2.5 py-1 text-[11px] font-extrabold text-wink-ink">
                      {p.badge}
                    </span>
                  )}

                  <div className="flex items-center gap-2">
                    <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${featured ? 'bg-wink-lime' : 'bg-wink-soft'}`}>
                      {IcoKey === 'trophy' ? (
                        <TrophyIcon className="h-5 w-5 text-wink-ink" />
                      ) : (
                        <span className="text-lg font-black text-wink-ink">{p.name[0]}</span>
                      )}
                    </span>
                    <p className="text-lg font-extrabold text-wink-ink">{p.name}</p>
                  </div>
                  <p className="mt-2 text-[13px] text-neutral-600">{p.tag}</p>

                  {/* Honest pricing: trial-first, no invented amounts (design-spec product-truth rule). */}
                  <div className="mt-4 border-b border-[#e5e9dc] pb-4">
                    <p className="text-2xl font-black text-wink-ink">
                      {featured ? 'Best value' : 'Trial first'}
                    </p>
                    <p className="text-[13px] font-semibold text-neutral-500">
                      7-day free trial · no card needed · cancel anytime
                    </p>
                  </div>

                  <ul className="mt-4 flex-1 space-y-2.5">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-start gap-2 text-[13px] font-medium text-wink-ink">
                        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-wink-lime">
                          <CheckIcon className="h-2.5 w-2.5 text-wink-ink" />
                        </span>
                        {f}
                      </li>
                    ))}
                  </ul>

                  <Link
                    href="/register"
                    className={`mt-6 ${featured ? 'wink-btn w-full' : 'wink-btn-ghost w-full'}`}
                  >
                    Start Free Trial
                    <ChevronRightIcon className="h-4 w-4" />
                  </Link>
                </div>
              </Reveal>
            );
          })}
        </div>
        <p className="mt-5 text-center text-[12px] text-neutral-400">
          7-day free trial included. Paid plans activate only after a verified payment.
        </p>
      </div>
    </section>
  );
}
