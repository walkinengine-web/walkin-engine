import type { Metadata } from 'next';
import '../../components/landing/landing.css';
import { MarketingLayout, InfoCard, FaqAccordion } from '@/components/landing/marketing-layout';
import { ContactForm } from './contact-form';
import { FAQ_ITEMS } from '../faq-data';

export const metadata: Metadata = {
  title: 'Contact & Support — WalkIn Engine',
  description: 'Get in touch with the WalkIn Engine team — sales, support and general questions.',
};

export default function ContactPage() {
  return (
    <MarketingLayout
      eyebrow="Contact & Support"
      title="We reply fast — usually within a day."
      subtitle="Questions about the platform, pricing or the pilot? Reach out and a real person will get back to you."
      wide
    >
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-5">
        {/* Contact channels */}
        <div className="space-y-4 lg:col-span-2">
          <InfoCard title="Email">
            <a className="font-bold text-wink-lime2 underline decoration-wink-lime/40 underline-offset-4" href="mailto:support@walkin.engine">
              support@walkin.engine
            </a>
            <p className="mt-1 text-[12px] text-neutral-400">placeholder — replace with your real address</p>
          </InfoCard>
          <InfoCard title="Support hours">
            Monday to Saturday, 9:00–18:00 IST.
            <p className="mt-1 text-[12px] text-neutral-400">placeholder — adjust to your actual hours</p>
          </InfoCard>
          <InfoCard title="Headquarters">
            <p>WalkIn Engine · [city, country] — placeholder, fill in later.</p>
          </InfoCard>
          <InfoCard title="For customers">
            Already onboarded? Log in and use the in-app support channel from your dashboard&apos;s
            Settings — it&apos;s the fastest way to reach the team working on your account.
          </InfoCard>
        </div>

        {/* Form */}
        <div className="lg:col-span-3">
          <ContactForm />
        </div>
      </div>

      {/* Quick FAQ */}
      <div className="mt-16">
        <h2 className="wink-h2 mb-2 text-2xl text-wink-ink">Quick answers</h2>
        <p className="mb-6 text-[14px] text-neutral-500">The things people ask us most before getting started.</p>
        <FaqAccordion items={FAQ_ITEMS.slice(0, 5)} />
      </div>
    </MarketingLayout>
  );
}
