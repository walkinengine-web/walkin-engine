import type { Metadata } from 'next';
import Link from 'next/link';
import '../../components/landing/landing.css';
import { MarketingLayout, InfoCard, CheckItem, Block } from '@/components/landing/marketing-layout';
import { Mascot } from '@/components/landing/mascot';
import { ChevronRightIcon } from '@/components/landing/icons';

export const metadata: Metadata = {
  title: 'Careers — WalkIn Engine',
  description:
    'Build the AI team that runs local-business growth. Join WalkIn Engine — engineering, product, growth and support.',
};

const PERKS = [
  'Remote-first, small senior team',
  'Meaningful equity in a pre-launch company',
  'Build autonomous AI agents used by real businesses',
  'Learn from a working multi-tenant SaaS, not a sandbox',
  'Flexible hours across time zones',
];

/** Open roles — placeholders until real reqs are written. */
const ROLES = [
  {
    team: 'Engineering',
    title: 'Senior Full-Stack Engineer (TypeScript)',
    location: 'Remote',
    kind: 'Full-time',
    blurb: 'Own features end to end across the NestJS API and Next.js app. You will ship the agent orchestration and integrations that power the product.',
  },
  {
    team: 'AI / ML',
    title: 'Applied AI Engineer (agents & retrieval)',
    location: 'Remote',
    kind: 'Full-time',
    blurb: 'Design and evaluate the specialized agents — reviews, content, local SEO. You care about accuracy, guardrails and honest evaluation, not just demos.',
  },
  {
    team: 'Product',
    title: 'Product Manager — Growth Loops',
    location: 'Remote',
    kind: 'Full-time',
    blurb: 'Own the “research → draft → approve → publish → report” loop. You turn messy local-business growth into clear, approvable actions.',
  },
  {
    team: 'Growth',
    title: 'Founding Customer Success',
    location: 'Remote',
    kind: 'Full-time',
    blurb: 'Be the human behind the pilot. You onboard local businesses, learn what actually moves their metrics and feed that back into the product.',
  },
];

export default function CareersPage() {
  return (
    <MarketingLayout
      eyebrow="Careers"
      title="Help local businesses win. Build the AI team that does it."
      subtitle="We are a small, senior team building the autonomous growth stack for local businesses. Come build with us."
      wide
    >
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <Block>
          <div className="rounded-3xl bg-wink-soft p-6 ring-1 ring-[#e5e9dc]">
            <Mascot pose="hero" className="mx-auto h-36 w-36" />
          </div>
          <h2 className="wink-h2 text-2xl text-wink-ink">Why join</h2>
          <ul className="space-y-2.5">
            {PERKS.map((p) => (
              <CheckItem key={p}>{p}</CheckItem>
            ))}
          </ul>
        </Block>

        <div>
          <h2 className="wink-h2 mb-4 text-2xl text-wink-ink">Open roles</h2>
          <div className="space-y-4">
            {ROLES.map((r) => (
              <InfoCard key={r.title} title={r.title}>
                <div className="mb-2 flex flex-wrap gap-2">
                  <span className="rounded-full bg-wink-soft px-2 py-0.5 text-[11px] font-bold text-wink-lime2">{r.team}</span>
                  <span className="rounded-full bg-wink-soft px-2 py-0.5 text-[11px] font-bold text-neutral-500">{r.location}</span>
                  <span className="rounded-full bg-wink-soft px-2 py-0.5 text-[11px] font-bold text-neutral-500">{r.kind}</span>
                </div>
                <p>{r.blurb}</p>
              </InfoCard>
            ))}
          </div>
        </div>
      </div>

      {/* Apply — placeholder email, replace when recruiting is live */}
      <div className="mt-12 flex flex-col items-start gap-4 rounded-3xl bg-wink-black p-8 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="wink-h2 text-xl text-white">Don&apos;t see your role?</h2>
          <p className="mt-1.5 max-w-lg text-[14px] text-neutral-400">
            Send us a short note about what you have built. We read every one.
            <br />
            <a href="mailto:careers@walkin.engine" className="font-semibold text-wink-lime underline underline-offset-2">careers@walkin.engine</a>{' '}
            <span className="text-[11px] text-neutral-500">(placeholder)</span>
          </p>
        </div>
        <Link href="/contact" className="wink-btn shrink-0">
          Get in touch
          <ChevronRightIcon className="h-4 w-4" />
        </Link>
      </div>
    </MarketingLayout>
  );
}
