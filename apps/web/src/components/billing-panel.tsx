'use client';

import { useEffect, useState } from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { apiClient } from '@/lib/api';

// B7 — in-product checkout: create Razorpay order → pay with Razorpay.js →
// verify signature server-side → activate. Webhook (signed) is the source of
// truth for activation; this UI is the payment action. All amounts are the
// server-confirmed term prices (INR) returned with the order.
//
// Term pricing (aligned to grexa.ai): the server prices each term; this panel
// only chooses the plan + term and shows the server-confirmed amount.

const PLAN_TERMS: Record<string, { label: string; terms: { cycle: string; label: string; price: number }[] }> = {
  STARTER: {
    label: 'Discovery',
    terms: [
      { cycle: 'SEMI_ANNUAL', label: '6 months', price: 6999 },
      { cycle: 'YEARLY', label: '1 year', price: 9999 },
    ],
  },
  GROWTH: {
    label: 'Growth',
    terms: [
      { cycle: 'QUARTERLY', label: '3 months', price: 15000 },
      { cycle: 'SEMI_ANNUAL', label: '6 months', price: 30000 },
      { cycle: 'YEARLY', label: '1 year', price: 60000 },
    ],
  },
  SCALE: {
    label: 'Scale',
    terms: [{ cycle: 'MONTHLY', label: 'monthly', price: 7499 }],
  },
};

type AnyWindow = Window & { Razorpay?: any };

function loadRazorpay(): Promise<any> {
  return new Promise((resolve, reject) => {
    const w = window as AnyWindow;
    if (w.Razorpay) return resolve(w.Razorpay);
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve((window as AnyWindow).Razorpay);
    s.onerror = () => reject(new Error('Could not load Razorpay checkout'));
    document.body.appendChild(s);
    setTimeout(() => reject(new Error('Razorpay checkout load timeout')), 10000);
  });
}

export function BillingPanel() {
  const [sub, setSub] = useState<any>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [plan, setPlan] = useState('GROWTH');
  const [term, setTerm] = useState('QUARTERLY');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    refresh();
  }, []);

  // When the plan changes, snap the term to that plan's default (first) term.
  function choosePlan(id: string) {
    setPlan(id);
    const first = PLAN_TERMS[id]?.terms?.[0];
    if (first) setTerm(first.cycle);
  }

  async function refresh() {
    try {
      const s = await apiClient.get('/billing/subscription');
      setSub(s.data || s);
      const inv = await apiClient.get('/billing/invoices');
      setInvoices(inv.data || []);
    } catch (e: any) {
      setSub(null);
      setInvoices([]);
    }
  }

  async function pay() {
    setBusy(true);
    setErr('');
    setNote('');
    try {
      const keyResp: any = await apiClient.get('/billing/razorpay/key');
      const keyId = keyResp.data?.keyId;
      if (!keyId || keyId.includes('demo')) {
        setErr('No live payment key configured — pilot activation is support-managed (PAST_DUE/ACTIVE set by staff, no self-serve charge yet).');
        return;
      }

      const p = PLAN_TERMS[plan];
      const termLabel = p?.terms?.find((t) => t.cycle === term)?.label ?? term;
      // Send planId + term; the SERVER prices the term and confirms the amount
      // on the order — the panel never sets a price itself.
      const orderResp: any = await apiClient.post('/billing/razorpay/order', {
        planId: plan,
        term,
        currency: 'INR',
        receipt: keyId,
      });
      const order = orderResp.data;
      if (!order?.id) throw new Error('Could not create payment order');

      const Razorpay = await loadRazorpay();
      const rzp = new Razorpay({
        key: keyId,
        order_id: order.id,
        amount: order.amount,
        currency: order.currency || 'INR',
        name: 'WalkIn Engine',
        description: `${p?.label ?? plan} plan — ${termLabel}`,
        notes: { planId: plan, term },
        theme: { color: '#4f46e5' },
        handler: async (res: any) => {
          // Verify server-side; the webhook is the authoritative activator.
          const v: any = await apiClient.post('/billing/razorpay/verify', {
            paymentId: res.razorpay_payment_id,
            orderId: res.razorpay_order_id,
            signature: res.razorpay_signature,
          });
          if (v.data?.valid) {
            setNote(`Payment verified — ${p?.label ?? plan} / ${termLabel}. Subscription status will flip to ACTIVE (webhook).`);
            await refresh();
          } else {
            setErr(`Payment verification failed: ${v.data?.reason || 'unknown'}`);
          }
        },
      });
      rzp.open();
    } catch (e: any) {
      setErr(e.message || 'Checkout failed');
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    setBusy(true);
    try {
      await apiClient.post('/billing/subscription/cancel');
      setNote('Cancellation scheduled at period end.');
      await refresh();
    } catch (e: any) {
      setErr(e.message || 'Cancel failed');
    } finally {
      setBusy(false);
    }
  }

  // B8 — consent opt-in/opt-out (Google policy: automated GBP actions require
  // the customer's express consent; revocation stops them immediately).
  const [consent, setConsent] = useState<any>(null);
  const [consentBusy, setConsentBusy] = useState(false);
  useEffect(() => {
    apiClient.get('/consent').then((c: any) => setConsent(c.data || c)).catch(() => setConsent(null));
  }, []);
  async function setConsentField(field: string, value: boolean) {
    setConsentBusy(true);
    try {
      const c = await apiClient.post('/consent', { [field]: value });
      setConsent((prev: any) => ({ ...prev, ...(c.data || c) }));
      await new Promise((r) => setTimeout(r, 300)); // server persists; re-read state
      const c2 = await apiClient.get('/consent');
      setConsent(c2.data || c2);
    } catch (e: any) {
      setErr(e.message || 'Consent update failed');
    } finally {
      setConsentBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Subscription</CardTitle>
          <CardDescription>
            {sub?.planName || 'No subscription'} · {sub?.status}
            {sub?.currentPeriodEnd ? ` · renews ${new Date(sub.currentPeriodEnd).toLocaleDateString()}` : ''}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {Object.entries(PLAN_TERMS).map(([id, p]) => (
              <button
                key={id}
                onClick={() => choosePlan(id)}
                className={`rounded-md border p-3 text-left ${plan === id ? 'border-primary bg-accent' : 'border-border'}`}
              >
                <div className="font-medium">{p.label}</div>
                <div className="text-xs text-muted-foreground">from ₹{Math.min(...p.terms.map((t) => t.price))} / {p.terms[0].label}</div>
              </button>
            ))}
          </div>
          {plan && PLAN_TERMS[plan] && (
            <div className="flex gap-2">
              {PLAN_TERMS[plan].terms.map((t) => (
                <button
                  key={t.cycle}
                  onClick={() => setTerm(t.cycle)}
                  className={`rounded-md border px-3 py-2 text-sm ${term === t.cycle ? 'border-primary bg-accent' : 'border-border'}`}
                >
                  {t.label} · ₹{t.price}
                </button>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <Button onClick={pay} disabled={busy}>
              {busy ? 'Working…' : `Pay for ${PLAN_TERMS[plan]?.label ?? plan} (${PLAN_TERMS[plan]?.terms.find((t) => t.cycle === term)?.label ?? term})`}
            </Button>
            {sub?.status === 'ACTIVE' && <Button variant="outline" onClick={cancel} disabled={busy}>Cancel at period end</Button>}
          </div>
          {note && <p className="text-sm text-green-600">{note}</p>}
          {err && <p className="text-sm text-red-600">{err}</p>}
          <p className="text-xs text-muted-foreground">
            Charges are processed by Razorpay; activation is confirmed by our signed payment webhook.
            Failed payments mark the account PAST_DUE and pause automated work until resolved.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Consent & opt-outs</CardTitle>
          <CardDescription>What we may do automatically, and what you&apos;ve agreed to</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={Boolean(consent?.automatedActionsConsent)}
              onChange={(e) => setConsentField('automatedActionsConsent', e.target.checked)}
              disabled={consentBusy}
              className="mt-0.5"
            />
            <span>
              <b>Automated Google Business Profile actions</b> — let agents draft/publish posts and
              review replies on my location. Requires Google manager access; revoking stops automated
              writes immediately (Google policy).
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={Boolean(consent?.marketingOptIn)}
              onChange={(e) => setConsentField('marketingOptIn', e.target.checked)}
              disabled={consentBusy}
              className="mt-0.5"
            />
            <span>Marketing communications (opt-in only; off by default).</span>
          </label>
          {consent?.thirdPartyDisclosures?.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Disclosed third parties: {consent.thirdPartyDisclosures.join(', ')} — see{' '}
              <a href="/legal/integrations" target="_blank" className="underline">
                integration disclosures
              </a>
              .
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Data retention & deletion: see the{' '}
            <a href="/privacy-policy" target="_blank" className="underline">
              Privacy Policy
            </a>
            . Self-service account/tenant deletion is available any time.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Invoices</CardTitle>
          <CardDescription>Payment, refund and past-due events</CardDescription>
        </CardHeader>
        <CardContent>
          {invoices.length === 0 ? (
            <p className="text-sm text-muted-foreground">No invoices yet.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {invoices.map((i: any) => (
                <li key={i.id} className="flex justify-between">
                  <span>{i.recordType} · {i.amount} {i.unit}</span>
                  <span className="text-muted-foreground">{new Date(i.recordedAt).toLocaleDateString()}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
