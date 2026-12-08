import type { Metadata } from 'next';
import Link from 'next/link';
import '../../components/landing/landing.css';
import { MarketingLayout, InfoCard } from '@/components/landing/marketing-layout';
import { ChevronRightIcon } from '@/components/landing/icons';

export const metadata: Metadata = {
  title: 'Resources — WalkIn Engine',
  description: 'Guides, checklists and templates to grow your local business — from the WalkIn Engine team.',
};

/**
 * Guides hub. Guide bodies are placeholders until real content is written —
 * each card is clearly labeled "Coming soon" so nothing looks finished when
 * it isn't. The structure (categories, titles) is final.
 */
const GUIDES = [
  {
    title: 'The local visibility checklist',
    category: 'Checklist',
    body: 'Everything Google looks at when deciding whether to show you — profile, reviews, consistency and more.',
    status: 'Coming soon',
  },
  {
    title: 'How to turn reviews into repeat customers',
    category: 'Guide',
    body: 'A practical framework: respond fast, sound human, turn 4★ into 5★ and use reviews as content.',
    status: 'Coming soon',
  },
  {
    title: 'Getting found: a plain-English guide to local search',
    category: 'Guide',
    body: 'The “near me” economy explained: how the local pack works and how to earn your spot in it.',
    status: 'Coming soon',
  },
  {
    title: 'Posting on your profile: what actually works',
    category: 'Playbook',
    body: 'Post types, cadence and formats — the content that moves local rankings instead of disappearing into the feed.',
    status: 'Coming soon',
  },
  {
    title: 'Competitor watch: what to track and why',
    category: 'Playbook',
    body: 'The handful of competitor signals that predict whether they will take your customers next month.',
    status: 'Coming soon',
  },
  {
    title: 'Onboarding your team in 30 minutes',
    category: 'Quick start',
    body: 'Connect your profile, approve your first actions and set your automation preferences — a step-by-step.',
    status: 'Available',
  },
];

export default function ResourcesPage() {
  return (
    <MarketingLayout
      eyebrow="Resources"
      title="Learn the local growth playbook."
      subtitle="Guides, checklists and playbooks from the team that builds WalkIn Engine — practical, not theoretical."
      wide
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {GUIDES.map((g) => (
          <div key={g.title} className="wink-card wink-card-lift p-5">
            <div className="flex items-center justify-between gap-3">
              <span className="rounded-full bg-wink-soft px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-neutral-500">
                {g.category}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                  g.status === 'Available' ? 'bg-wink-lime text-wink-ink' : 'bg-wink-soft text-neutral-400'
                }`}
              >
                {g.status}
              </span>
            </div>
            <h3 className="mt-3 text-[16px] font-extrabold text-wink-ink">{g.title}</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-neutral-600">{g.body}</p>
            {g.status === 'Available' ? (
              <Link href="/onboarding" className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-bold text-wink-lime2 hover:underline">
                Open quick start
                <ChevronRightIcon className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <p className="mt-4 text-[12px] text-neutral-400">We are writing it — join the pilot and we will walk you through it.</p>
            )}
          </div>
        ))}
      </div>

      <div className="mt-10">
        <InfoCard title="Prefer to just do it?">
          <p>
            Most of what these guides teach, the AI team does for you automatically. Start the free
            trial and watch it work in the workbench.
          </p>
          <Link href="/register" className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-bold text-wink-lime2 hover:underline">
            Start Free Trial
            <ChevronRightIcon className="h-3.5 w-3.5" />
          </Link>
        </InfoCard>
      </div>
    </MarketingLayout>
  );
}
