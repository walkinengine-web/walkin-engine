import type { Metadata } from 'next';
import Link from 'next/link';
import '../../components/landing/landing.css';
import { MarketingLayout, InfoCard, CheckItem, Block } from '@/components/landing/marketing-layout';
import { ShieldCheckIcon, ChevronRightIcon } from '@/components/landing/icons';

export const metadata: Metadata = {
  title: 'Security & Data — WalkIn Engine',
  description:
    'How WalkIn Engine protects your business data: tenant isolation, least-privilege Google access, human-approved actions and audit trails.',
};

const PILLARS = [
  {
    title: 'Your data stays yours',
    body: 'You own your business content. We process it only to run the service you signed up for — no selling, no cross-customer use. Delete your account and we remove the associated data on schedule.',
  },
  {
    title: 'Isolated by design',
    body: 'Every account is a separate tenant. Each query is scoped to your tenant, so one business can never read another business — enforced at the database layer, not just the UI.',
  },
  {
    title: 'Least-privilege Google access',
    body: 'We connect to your Google Business Profile with the minimum scopes needed for the work you authorize, and you can revoke access at any time. No broad, standing access.',
  },
  {
    title: 'Human-approved actions',
    body: 'AI output is a draft. Nothing is published, replied or changed on your profile without your explicit approval, and every action is logged so you can see exactly what happened and why.',
  },
];

const GUARANTEES = [
  'Encrypted in transit (TLS) and at rest',
  'Role-based access: people only see what their role allows',
  'Full audit trail of every AI action on your profile',
  'Secure credential storage — Google tokens are encrypted, not plaintext',
  'Graceful disconnects: revoking Google access stops all agent work immediately',
  'Access reviews and an incident-response runbook',
];

export default function SecurityPage() {
  return (
    <MarketingLayout
      eyebrow="Security & Data"
      title="Your business data, protected at every layer."
      subtitle="WalkIn Engine touches your Google Business Profile, so security is not a feature — it is the foundation. Here is how we keep your data safe."
      wide
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {PILLARS.map((p) => (
          <InfoCard key={p.title} title={p.title}>
            {p.body}
          </InfoCard>
        ))}
      </div>

      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-2">
        <Block>
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-wink-lime/20 text-wink-lime2">
              <ShieldCheckIcon className="h-5 w-5" />
            </span>
            <h2 className="wink-h2 text-2xl text-wink-ink">Everyday guarantees</h2>
          </div>
          <ul className="space-y-2.5">
            {GUARANTEES.map((g) => (
              <CheckItem key={g}>{g}</CheckItem>
            ))}
          </ul>
        </Block>

        <Block>
          <h2 className="wink-h2 text-2xl text-wink-ink">How actions are governed</h2>
          <p>
            The AI team works in a loop: <strong className="text-wink-ink">research → draft → you approve →
            publish → report</strong>. At the “you approve” step, the action is held until you accept or
            edit it. You can also choose which actions are automatic and which always need you — the
            control stays with you at every step.
          </p>
          <div className="wink-card p-5">
            <p className="text-[13px] font-bold text-wink-ink">Audit trail</p>
            <p className="mt-1 text-[13px] leading-relaxed text-neutral-600">
              Every AI action stores what changed, when, and the evidence behind it. It is the same data
              our growth reports show you — transparency is the product, not just a policy.
            </p>
          </div>
        </Block>
      </div>

      <div className="mt-12 flex flex-col items-start gap-4 rounded-3xl bg-wink-black p-8 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="wink-h2 text-xl text-white">Questions about your data?</h2>
          <p className="mt-1.5 max-w-md text-[14px] text-neutral-400">
            Read the <Link href="/privacy-policy" className="font-semibold text-wink-lime underline underline-offset-2">Privacy Policy</Link>{' '}
            for full data processing details, or just ask us.
          </p>
        </div>
        <Link href="/contact" className="wink-btn shrink-0">
          Talk to us
          <ChevronRightIcon className="h-4 w-4" />
        </Link>
      </div>

      <p className="mt-6 text-center text-[12px] text-neutral-400">
        Looking for the formal integration disclosures? <Link href="/legal/integrations" className="font-semibold text-wink-lime2 underline underline-offset-2">View integration details</Link>.
      </p>
    </MarketingLayout>
  );
}
