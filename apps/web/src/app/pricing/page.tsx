import type { Metadata } from 'next';
import Link from 'next/link';
import '../../components/landing/landing.css';
import { MarketingLayout, FaqAccordion, InfoCard } from '@/components/landing/marketing-layout';
import { PRICING } from '@/components/landing/data';
import { FAQ_ITEMS } from '../faq-data';
import { TrophyIcon, CheckIcon, ChevronRightIcon } from '@/components/landing/icons';

export const metadata: Metadata = {
  title: 'Pricing — WalkIn Engine',
  description:
    'Simple, flexible plans for local businesses. Start with a 7-day free trial, no credit card required.',
};

const PLAN_ICONS: Record<string, string> = {
  Starter: 'S',
  Growth: '★',
  Pro: 'P',
};

const BILLING_FAQ = FAQ_ITEMS.filter((f) =>
  /trial|credit card|cancel|change my plan|billing|payment/i.test(f.q),
);

export default function PricingPage() {
  return (
    <MarketingLayout
      eyebrow="Pricing"
      title="Simple, flexible plans that grow with you."
      subtitle="Start with what you need today. Every plan begins with a free trial — no credit card, no lock-in."
      wide
    >
      {/* Plan cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {PRICING.map((p) => {
          const featured = p.badge != null;
          return (
            <div
              key={p.name}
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
                  {p.name === 'Growth' ? (
                    <TrophyIcon className="h-5 w-5 text-wink-ink" />
                  ) : (
                    <span className="text-lg font-black text-wink-ink">{PLAN_ICONS[p.name] ?? p.name[0]}</span>
                  )}
                </span>
                <p className="text-lg font-extrabold text-wink-ink">{p.name}</p>
              </div>
              <p className="mt-2 text-[13px] text-neutral-600">{p.tag}</p>

              {/* Honest: trial-first, final amounts confirmed at sign-up (product-truth rule). */}
              <div className="mt-4 border-b border-[#e5e9dc] pb-4">
                <p className="text-2xl font-black text-wink-ink">7-day free trial</p>
                <p className="text-[13px] font-semibold text-neutral-500">No credit card · cancel anytime</p>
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
          );
        })}
      </div>

      {/* What every plan includes */}
      <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <InfoCard title="Human-approved AI">
          Every AI action is a draft you approve. Nothing publishes without you.
        </InfoCard>
        <InfoCard title="Cancel anytime">
          Cancel at period-end; access continues until the paid period ends.
        </InfoCard>
        <InfoCard title="Pilot support">
          During the pilot you get direct access to the team building the product.
        </InfoCard>
      </div>

      {/* Billing FAQ */}
      <div className="mt-12">
        <h2 className="wink-h2 mb-4 text-2xl text-wink-ink">Billing, in plain terms</h2>
        <FaqAccordion items={BILLING_FAQ.length > 0 ? BILLING_FAQ : FAQ_ITEMS.slice(0, 4)} />
        <p className="mt-5 text-center text-[12px] text-neutral-400">
          7-day free trial included. Paid plans activate only after a verified payment.
        </p>
      </div>
    </MarketingLayout>
  );
}
