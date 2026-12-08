import type { Metadata } from 'next';
import Link from 'next/link';
import '../../components/landing/landing.css';
import { MarketingLayout, FaqAccordion, InfoCard } from '@/components/landing/marketing-layout';
import { ChevronRightIcon } from '@/components/landing/icons';
import { FAQ_ITEMS } from '../faq-data';

export const metadata: Metadata = {
  title: 'FAQ — WalkIn Engine',
  description: 'Answers to common questions about WalkIn Engine, the autonomous AI local-business growth platform.',
};

export default function FaqPage() {
  return (
    <MarketingLayout
      eyebrow="Frequently Asked Questions"
      title="Everything you want to know."
      subtitle="Can't find an answer below? The team is a message away."
    >
      <FaqAccordion items={FAQ_ITEMS} />

      {/* Quick links */}
      <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <InfoCard title="Still have a question?">
          <p>
            Send us your question and we&apos;ll get back to you within one business day.
          </p>
          <Link href="/contact" className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-bold text-wink-lime2 hover:underline">
            Contact the team
            <ChevronRightIcon className="h-4 w-4" />
          </Link>
        </InfoCard>
        <InfoCard title="Watch it work">
          <p>
            See the AI team executing on a Google Business Profile — the live workbench demo.
          </p>
          <Link href="/" className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-bold text-wink-lime2 hover:underline">
            Visit the home page
            <ChevronRightIcon className="h-4 w-4" />
          </Link>
        </InfoCard>
      </div>
    </MarketingLayout>
  );
}
