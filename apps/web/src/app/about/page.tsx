import type { Metadata } from 'next';
import Link from 'next/link';
import '../../components/landing/landing.css';
import { MarketingLayout, InfoCard, Block } from '@/components/landing/marketing-layout';
import { CheckIcon } from '@/components/landing/icons';
import { Mascot } from '@/components/landing/mascot';

export const metadata: Metadata = {
  title: 'About Us — WalkIn Engine',
  description: 'WalkIn Engine builds the autonomous AI team that runs local-business growth for you.',
};

const VALUES = [
  {
    title: 'Outcomes over dashboards',
    body: 'We would rather see your reviews answered, your content published and your rank climb than hand you more charts. The AI executes; you approve.',
  },
  {
    title: 'Local-first, always',
    body: 'Every recommendation is grounded in your city, your category and your Google Business Profile — not in generic, one-size-fits-all advice.',
  },
  {
    title: 'Human-approved by design',
    body: 'Nothing goes live without you. The agents draft, you review, we publish. Control stays with you at every step.',
  },
  {
    title: 'Honest about results',
    body: 'We show you what we worked on, what it changed and where it came from. No vanity metrics, no hidden claims.',
  },
];

export default function AboutPage() {
  return (
    <MarketingLayout
      eyebrow="About WalkIn Engine"
      title="The AI team behind your local growth."
      subtitle="WalkIn Engine helps small and local businesses get found, get chosen and grow — by doing the marketing work for them with a coordinated team of AI agents."
      wide
    >
      {/* Mission */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <Block>
          <h2 className="wink-h2 text-2xl text-wink-ink">Why we exist</h2>
          <p>
            Running a business is hard enough — marketing shouldn&apos;t add a second job. Most local
            owners know they should be answering reviews, posting content and keeping their profile
            sharp, but between running the place and the people, it never happens.
          </p>
          <p>
            We built WalkIn Engine to close that gap: a team of specialized AI agents that research
            your market, understand your customers, draft the marketing and track the results — the
            kind of growth work a bigger team would do, working around the clock for a local
            business.
          </p>
        </Block>

        {/* Mascot moment */}
        <div className="flex flex-col items-center justify-center gap-4 rounded-3xl bg-wink-soft p-8 ring-1 ring-[#e5e9dc]">
          <Mascot pose="celebrating" className="h-40 w-40" />
          <p className="max-w-xs text-center text-[13px] font-semibold text-neutral-500">
            Meet WALKIN AI — the Chief Growth Officer of your new team. It does the work; you stay in
            control.
          </p>
        </div>
      </div>

      {/* Values */}
      <div className="mt-14">
        <h2 className="wink-h2 mb-6 text-2xl text-wink-ink">What we stand for</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {VALUES.map((v) => (
            <InfoCard key={v.title} title={v.title}>
              {v.body}
            </InfoCard>
          ))}
        </div>
      </div>

      {/* The team (placeholder roster — fill with real people later) */}
      <div className="mt-14">
        <h2 className="wink-h2 mb-2 text-2xl text-wink-ink">The people behind the product</h2>
        <p className="mb-6 max-w-2xl text-[14px] text-neutral-500">
          A small, senior team of product, engineering and growth folks.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            { name: 'Founder & CEO', role: 'Product & vision' },
            { name: 'Head of Engineering', role: 'Platform & AI' },
            { name: 'Head of Growth', role: 'Customer success' },
          ].map((p) => (
            <InfoCard key={p.role} title={p.name}>
              <span className="text-[13px] font-semibold text-wink-lime2">{p.role}</span>
              <p className="mt-1 text-[12px] text-neutral-400">Bio to be added.</p>
            </InfoCard>
          ))}
        </div>
      </div>

      {/* CTA */}
      <div className="mt-14 flex flex-col items-start gap-4 rounded-3xl bg-wink-black p-8 sm:flex-row sm:items-center sm:justify-between sm:p-10">
        <div>
          <h2 className="wink-h2 text-2xl text-white">Want to be part of the story?</h2>
          <p className="mt-2 max-w-lg text-[15px] text-neutral-400">
            We&apos;re onboarding a small number of local businesses for the paid pilot.
          </p>
        </div>
        <Link href="/register" className="wink-btn shrink-0">
          Start Free Trial
          <CheckIcon className="h-4 w-4" />
        </Link>
      </div>
    </MarketingLayout>
  );
}
