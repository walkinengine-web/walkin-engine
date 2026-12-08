export const metadata = { title: 'Terms of Service — WalkIn Engine' };

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 text-sm leading-6 text-foreground">
      <h1 className="text-2xl font-bold mb-4">Terms of Service</h1>
      <p className="text-muted-foreground">WalkIn Engine — AI business-growth platform. Last updated: pilot launch.</p>

      <section className="mt-4 space-y-3">
        <h2 className="font-semibold">1. Service</h2>
        <p>
          WalkIn Engine provides AI-assisted local-business growth tools: audits, recommendations,
          content drafts, and Google Business Profile (GBP) actions on the customer&apos;s behalf.
          During the closed paid pilot, availability, feature access, and pricing may change with
          reasonable notice.
        </p>

        <h2 className="font-semibold">2. Accounts & eligibility</h2>
        <p>
          You must provide accurate business information and be authorized to act for the business
          and GBP locations you connect. You are responsible for activity under your account and for
          complying with Google&apos;s Business Profile policies for any automated actions you
          authorize (see our consent flow and the integration disclosures).
        </p>

        <h2 className="font-semibold">3. Billing</h2>
        <p>
          Paid plans bill on the plan cycle selected at purchase. Fees are non-refundable except
          where required by law; refunds are handled per our support team. Failed payments may put
          the account into a grace state until resolved, after which automated work pauses (agents
          stop running while the plan is not active).
        </p>

        <h2 className="font-semibold">4. Customer content & data</h2>
        <p>
          You retain ownership of your business content. We may process your data to provide the
          service as described in the <a className="underline" href="/privacy-policy">Privacy Policy</a>.
          AI-generated outputs are drafts and must be reviewed before public publication where the
          customer requires approval.
        </p>

        <h2 className="font-semibold">5. Limitation of liability</h2>
        <p>
          To the maximum extent permitted by law, our aggregate liability for claims arising out of
          or related to the service is limited to the fees paid in the 12 months preceding the claim.
          Third-party services (Google, AI providers, payment processors) are governed by their own
          terms; we are not responsible for their availability or policy changes.
        </p>

        <h2 className="font-semibold">6. Termination</h2>
        <p>
          You may cancel at any time; access continues to the end of the paid period (cancel-at-
          period-end). On termination we provide a 7-business-day window to disassociate GBP access,
          consistent with Google&apos;s third-party requirements.
        </p>
      </section>
    </main>
  );
}
