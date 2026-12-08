import type { Metadata } from 'next';
import Link from 'next/link';
import '../../components/landing/landing.css';
import { MarketingLayout, InfoCard, CheckItem, Block } from '@/components/landing/marketing-layout';
import { IndustryArt } from '@/components/landing/illustrations';
import { CheckIcon } from '@/components/landing/icons';

export const metadata: Metadata = {
  title: 'Solutions by Industry — WalkIn Engine',
  description: 'See how WalkIn Engine works for salons, restaurants, clinics, retail, pet care, fitness, home services and more.',
};

const INDUSTRIES = [
  {
    label: 'Salons & Spas',
    blurb: 'Keep your booking page and profile fresh, respond to reviews fast and stand out in "salon near me" searches.',
    points: ['Review replies that turn 4★ into regulars', 'Weekly posts of your best work', 'Local ranking watch vs. nearby salons'],
  },
  {
    label: 'Restaurants & Cafes',
    blurb: 'Show your menu and offers, win the "best restaurant near me" slot and answer every review before competitors do.',
    points: ['Menu & offer posting automation', 'Review sentiment tracking', 'Photo highlights of your dishes'],
  },
  {
    label: 'Clinics & Healthcare',
    blurb: 'Stay accurate and consistent across your profile, convert local searches into appointments and build calm, trustworthy reviews.',
    points: ['Service & hours accuracy checks', 'Compliant, warm reply drafts', 'Appointment-focused posts'],
  },
  {
    label: 'Retail Stores',
    blurb: 'Turn your storefront into a local magnet: products, offers and reviews working for you around the clock.',
    points: ['Product & offer posts', 'Local ranking vs. nearby stores', 'Review velocity tracking'],
  },
  {
    label: 'Pet Care & Grooming',
    blurb: 'Make "pet grooming near me" land with you — happy-pet photos, fast replies and regular content that keeps you top of mind.',
    points: ['Happy-pet content ideas', 'Quick, friendly review replies', 'Local visibility tracking'],
  },
  {
    label: 'Fitness & Gyms',
    blurb: 'Fill classes, answer prospects fast and outshine nearby gyms in the local pack with consistent, energetic content.',
    points: ['Class & offer promotion', 'Prospect-question reply library', 'Competitor rank watch'],
  },
  {
    label: 'Home Services',
    blurb: 'Get found for "plumber / electrician / cleaner near me" — profile strength, reviews and local rank, managed for you.',
    points: ['Service-keyword optimization', 'Review generation nudges', 'Call & click tracking'],
  },
  {
    label: 'Professional Services',
    blurb: 'Law firms, consultants, agencies: convert high-intent local searches into leads with a profile that works while you sleep.',
    points: ['Authority-building posts', 'Lead-intent keyword tracking', 'Polished review responses'],
  },
];

export default function SolutionsPage() {
  return (
    <MarketingLayout
      eyebrow="Solutions"
      title="Built for your industry, tuned to your city."
      subtitle="One platform, different businesses — strategies that adapt to your category, competitors and goals."
      wide
    >
      <Block>
        <p>
          Every business has the same core growth levers — profile strength, reviews, content,
          local ranking — but the details change by industry. Pick yours to see what the AI team
          would focus on first.
        </p>
      </Block>

      <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2">
        {INDUSTRIES.map((ind) => (
          <div key={ind.label} className="wink-card wink-card-lift flex gap-4 p-5">
            <div className="hidden h-24 w-20 shrink-0 overflow-hidden rounded-xl sm:block">
              <IndustryArt label={ind.label} />
            </div>
            <div className="min-w-0">
              <h3 className="text-[15px] font-extrabold text-wink-ink">{ind.label}</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-neutral-600">{ind.blurb}</p>
              <ul className="mt-3 space-y-1.5">
                {ind.points.map((p) => (
                  <CheckItem key={p}>{p}</CheckItem>
                ))}
              </ul>
              <Link
                href="/register"
                className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-bold text-wink-lime2 hover:underline"
              >
                Start free for {ind.label.split(' ')[0]}
                <CheckIcon className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-12">
        <InfoCard title="Multi-location?">
          <p>
            Running more than one branch? The Pro plan adds multi-location management — one dashboard
            for every outlet, with per-location rankings, reviews and content.
          </p>
        </InfoCard>
      </div>
    </MarketingLayout>
  );
}
