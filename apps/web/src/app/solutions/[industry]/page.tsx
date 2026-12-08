import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import '../../../components/landing/landing.css';
import { MarketingLayout, InfoCard, CheckItem, Block } from '@/components/landing/marketing-layout';
import { IndustryArt } from '@/components/landing/illustrations';
import { ChevronRightIcon } from '@/components/landing/icons';
import { INDUSTRIES, INDUSTRY_MAP, FIRST_30_DAYS } from '../industry-data';

type Params = { params: { industry: string } };

export function generateStaticParams() {
  return INDUSTRIES.map((i) => ({ industry: i.slug }));
}

export function generateMetadata({ params }: Params): Metadata {
  const industry = INDUSTRY_MAP[params.industry];
  if (!industry) return { title: 'Solutions — WalkIn Engine' };
  return {
    title: `WalkIn Engine for ${industry.label}`,
    description: `${industry.blurb} Let the AI team run local growth for your ${industry.label.toLowerCase()} business.`,
  };
}

export default function IndustryPage({ params }: Params) {
  const industry = INDUSTRY_MAP[params.industry];
  if (!industry) notFound();

  const others = INDUSTRIES.filter((i) => i.slug !== industry.slug).slice(0, 3);

  return (
    <MarketingLayout
      eyebrow={`Solutions · ${industry.label}`}
      title={`Built for ${industry.label}.`}
      subtitle={industry.blurb}
      wide
    >
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        {/* Industry art + key focus */}
        <div className="space-y-4 lg:col-span-1">
          <div className="overflow-hidden rounded-2xl">
            <IndustryArt label={industry.label} />
          </div>
          <InfoCard title="Where the AI team focuses first">
            <ul className="space-y-1.5">
              {industry.points.map((p) => (
                <CheckItem key={p}>{p}</CheckItem>
              ))}
            </ul>
          </InfoCard>
        </div>

        {/* Details */}
        <div className="space-y-8 lg:col-span-2">
          <Block>
            <h2 className="wink-h2 text-2xl text-wink-ink">What happens in your first 30 days</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {FIRST_30_DAYS.map((s) => (
                <div key={s.n} className="wink-card p-4">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-wink-lime text-[13px] font-extrabold text-wink-ink">
                    {s.n}
                  </span>
                  <h3 className="mt-3 text-[14px] font-extrabold text-wink-ink">{s.title}</h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-neutral-600">{s.body}</p>
                </div>
              ))}
            </div>
          </Block>

          <Block>
            <h2 className="wink-h2 text-2xl text-wink-ink">How it works on your Google Business Profile</h2>
            <p>
              The same coordinated AI team runs for every industry, tuned to yours: it audits your
              profile, keeps it accurate and active, answers reviews in your voice, publishes content
              on a schedule and watches your local rank against nearby competitors. You approve each
              action from the workbench — nothing goes live without you.
            </p>
            <ul className="space-y-2.5">
              <CheckItem>Full profile audit and competitor scan on day one</CheckItem>
              <CheckItem>Review replies drafted in your brand voice, ready for your approval</CheckItem>
              <CheckItem>Content calendar: posts, offers and photos that keep you visible</CheckItem>
              <CheckItem>Local rank tracking, so you see what actually moved</CheckItem>
            </ul>
          </Block>

          <div className="flex flex-col items-start gap-4 rounded-3xl bg-wink-black p-8 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="wink-h2 text-xl text-white">Start free with {industry.label}</h2>
              <p className="mt-1.5 text-[14px] text-neutral-400">7-day trial · no credit card · connect your profile in minutes</p>
            </div>
            <Link href="/register" className="wink-btn shrink-0">
              Start Free Trial
              <ChevronRightIcon className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>

      {/* More industries */}
      <div className="mt-14">
        <h2 className="wink-h2 mb-4 text-xl text-wink-ink">Explore other industries</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {others.map((o) => (
            <Link
              key={o.slug}
              href={`/solutions/${o.slug}`}
              className="wink-card wink-card-lift flex items-center justify-between gap-3 p-4"
            >
              <span className="text-[14px] font-extrabold text-wink-ink">{o.label}</span>
              <ChevronRightIcon className="h-4 w-4 shrink-0 text-wink-lime2" />
            </Link>
          ))}
        </div>
        <Link href="/solutions" className="mt-4 inline-block text-[13px] font-bold text-wink-lime2 hover:underline">
          View all solutions →
        </Link>
      </div>
    </MarketingLayout>
  );
}
