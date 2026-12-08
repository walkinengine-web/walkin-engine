export const metadata = { title: 'Privacy Policy — WalkIn Engine' };

export default function PrivacyPolicyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 text-sm leading-6 text-foreground">
      <h1 className="text-2xl font-bold mb-4">Privacy Policy</h1>
      <p className="text-muted-foreground">What we collect, why, how long, and how to delete it.</p>

      <section className="mt-4 space-y-3">
        <h2 className="font-semibold">1. Data we process</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li><b>Account data:</b> name, email, password (bcrypt-hashed), role.</li>
          <li><b>Business data:</b> profile fields you provide (name, category, phone, website, location).</li>
          <li><b>Integration credentials:</b> Google Business Profile OAuth tokens you authorize; CRM/notification provider credentials you configure. Stored encrypted-at-rest at the storage layer; secret fields are redacted in every API response we return to the dashboard.</li>
          <li><b>AI usage:</b> prompts/responses passed to third-party LLM providers under their terms; token counts retained for metering.</li>
          <li><b>Agent output:</b> recommendations, drafts, published posts, audit results.</li>
        </ul>

        <h2 className="font-semibold">2. Retention & deletion schedule</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li><b>Active account:</b> data retained for the life of the subscription.</li>
          <li><b>After cancellation:</b> we keep business + subscription records for 12 months (support / billing), then delete agent output and integrations; accounting minimums apply to invoices.</li>
          <li><b>Right to erasure:</b> any user can self-delete their account (<code>DELETE /users/me</code>); tenant admins can delete the whole tenant and all its data (<code>DELETE /tenants/me</code>). No separate support ticket needed.</li>
          <li><b>Consent records:</b> kept indefinitely as the audit trail of what you agreed to (we cannot lawfully erase the record of your consent to the processing that created it).</li>
        </ul>

        <h2 className="font-semibold">3. Third parties (disclosures)</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li><b>Google Business Profile:</b> only after you authorize your own location; automated actions only when you gave express consent in the consent flow. See the <a className="underline" href="/legal/integrations">integration disclosures</a>.</li>
          <li><b>AI providers (DeepSeek/OpenAI/Anthropic):</b> your prompt content is sent to the selected provider; providers do not train on your data by default under their enterprise/standard terms, but see their policies.</li>
          <li><b>Payment (Razorpay):</b> payment data is processed by the gateway; we store no card numbers.</li>
          <li><b>CRM/notifications:</b> only a provider you explicitly connect (or clearly-labeled mock, which never leaves our servers).</li>
        </ul>

        <h2 className="font-semibold">4. Opt-outs</h2>
        <p>
          Marketing opt-out and automated-actions opt-out are available in Settings
          (<code>POST /consent</code> with <code>marketingOptIn: false</code> / <code>automatedActionsConsent: false</code>);
          opting out of automated actions immediately stops GBP write actions.
        </p>
      </section>
    </main>
  );
}
