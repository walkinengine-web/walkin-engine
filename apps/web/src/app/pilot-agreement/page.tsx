export const metadata = { title: 'Pilot Agreement — WalkIn Engine' };

export default function PilotAgreementPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 text-sm leading-6 text-foreground">
      <h1 className="text-2xl font-bold mb-4">Closed Paid Pilot Agreement</h1>
      <p className="text-muted-foreground">Applies to WalkIn Engine closed paid pilot participation.</p>

      <section className="mt-4 space-y-3">
        <h2 className="font-semibold">1. Pilot scope</h2>
        <p>
          This is a closed pilot: a limited set of participating businesses, support-managed
          onboarding, and honest labeling of every feature that depends on external integrations
          you have not yet authorized. Features shown as &ldquo;unavailable&rdquo; / &ldquo;gated&rdquo;
          are not available in the pilot — they will not be shown as results.
        </p>

        <h2 className="font-semibold">2. Payment & refund policy</h2>
        <p>
          Pilot participants are billed per the plan selected. No real-money charge moves without
          your explicit payment action. Refunds: pro-rated refund available within 14 days of a
          failed charge; otherwise non-refundable except where required by law. Cancellation stops
          automated work at period end (agents pause when the plan is inactive).
        </p>

        <h2 className="font-semibold">3. Data & consent</h2>
        <p>
          By enrolling you consent to processing your business data as described in the Privacy
          Policy. Automated Google Business Profile actions (posts, review replies) run only if
          you give the explicit automated-actions consent at onboarding, and your account must
          hold manager access to each location. You can revoke at any time (Settings → consent);
          revocation stops all automated actions immediately.
        </p>

        <h2 className="font-semibold">4. Fair use & quotas</h2>
        <p>
          Each plan includes quotas (agents, tasks/day, API calls/day, storage). Using the service
          to abuse quotas, resell raw data, or circumvent tenant isolation is grounds for
          suspension. Quota enforcement is verified per plan.
        </p>

        <h2 className="font-semibold">5. Support & incidents</h2>
        <p>
          Pilot participants get priority support. Incident communication via the support channel;
          we disclose outages affecting your data or billing.
        </p>

        <h2 className="font-semibold">6. Termination</h2>
        <p>
          Either party may end the pilot with 7 days notice; Google-related access is
          disassociated within 7 business days on churn (Google third-party requirement).
        </p>
      </section>
    </main>
  );
}
