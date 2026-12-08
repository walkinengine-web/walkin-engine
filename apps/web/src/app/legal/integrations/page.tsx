export const metadata = { title: 'Integration Disclosures — WalkIn Engine' };

export default function IntegrationsLegalPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 text-sm leading-6 text-foreground">
      <h1 className="text-2xl font-bold mb-4">Third-Party Integration Disclosures</h1>
      <p className="text-muted-foreground">
        Services we connect to, what data flows, and what each one is used for.
      </p>

      <section className="mt-4 space-y-4">
        <div>
          <h2 className="font-semibold">Google Business Profile (GBP)</h2>
          <p>
            Connects only after <b>you</b> authorize your own location via Google OAuth.
            We store your OAuth tokens, read location data (profile, performance, reviews),
            and — only with your express automated-actions consent — may draft or publish
            posts and review replies. We never share your data with other customers; each
            tenant&apos;s connections are isolated.
          </p>
        </div>

        <div>
          <h2 className="font-semibold">AI providers (DeepSeek / OpenAI / Anthropic)</h2>
          <p>
            Agent prompts and generated content pass through the configured provider under
            its terms. Usage is metered per tenant; outputs are labeled as AI-generated.
          </p>
        </div>

        <div>
          <h2 className="font-semibold">Rank / SEO providers (DataForSEO / Semrush)</h2>
          <p>
            Keyword terms you track are queried against licensed rank APIs. No
            unauthorized Google scraping is performed.
          </p>
        </div>

        <div>
          <h2 className="font-semibold">Payments (Razorpay)</h2>
          <p>
            Subscription charges and refunds. Card data is handled by the gateway; we
            never store card numbers.
          </p>
        </div>

        <div>
          <h2 className="font-semibold">CRM / notifications</h2>
          <p>
            Only a provider you explicitly connect (WhatsApp/CRM SaaS, etc.). Until you
            connect one, our labeled mock is used and no external delivery happens —
            results are marked &ldquo;mock&rdquo;.
          </p>
        </div>

        <p className="text-muted-foreground">
          Questions or removal requests: use Settings → consent, or contact support.
          You may revoke automated-actions consent at any time; automated GBP writes stop
          immediately.
        </p>
      </section>
    </main>
  );
}
