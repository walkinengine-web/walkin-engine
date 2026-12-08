import { BillingService } from '../src/billing/billing.service';

// B7 — verified-webhook event handlers: captured → ACTIVE + INVOICE row;
// failed → PAST_DUE + PAST_DUE_CHARGE row; refund → REFUND row. Mock prisma.
function makeService(subRow: any = { id: 'sub1', tenantId: 'T1', planId: 'GROWTH', planName: 'Growth', status: 'TRIALING', metadata: {} }) {
  const created: any[] = [];
  const updates: any[] = [];
  const tenantUpdates: any[] = [];
  const prisma = {
    client: {
      subscription: {
        findUnique: async () => subRow,
        update: async (q: any) => {
          updates.push(q.data);
          return { ...subRow, ...q.data };
        },
      },
      usageRecord: {
        create: async (q: any) => {
          created.push(q.data);
          return q.data;
        },
        findMany: async () => [],
      },
      tenant: {
        findUnique: async () => ({ id: 'T1', limits: { maxTeamMembers: 2 } }),
        update: async (q: any) => {
          tenantUpdates.push(q.data);
          return q.data;
        },
      },
    },
  };
  return { svc: new BillingService(prisma as any), created, updates, tenantUpdates };
}

describe('BillingService webhook event handlers (B7)', () => {
  it('payment.captured (full price, default term) → subscription ACTIVE on the order plan + entitlements + INVOICE', async () => {
    const { svc, created, updates, tenantUpdates } = makeService();
    // GROWTH's default term is the 3-month (QUARTERLY) at ₹15,000 (grexa.ai) → 1500000 paise.
    await svc.onPaymentCaptured('T1', { id: 'pay_1', amount: 1500000 }, 'GROWTH');
    const invoice = created.find((c) => c.recordType === 'INVOICE');
    expect(invoice.amount).toBe(15000); // paise → currency
    expect(invoice.metadata).toMatchObject({ paymentId: 'pay_1', planId: 'GROWTH' });
    expect(updates[0]).toMatchObject({ status: 'ACTIVE', planId: 'GROWTH', planName: 'Growth' });
    expect(tenantUpdates[0].limits).toMatchObject({ maxTasksPerDay: 1000, maxBusinesses: 3, maxTeamMembers: 2 });
  });

  it('payment.captured with an explicit YEARLY term grants a 12-month period at the yearly price', async () => {
    const { svc, updates } = makeService();
    // ₹60,000 = GROWTH 1-year term (grexa.ai).
    await svc.onPaymentCaptured('T1', { id: 'pay_yearly', amount: 6000000 }, 'GROWTH', { term: 'YEARLY' });
    expect(updates[0].status).toBe('ACTIVE');
    const start = new Date(updates[0].currentPeriodStart);
    const end = new Date(updates[0].currentPeriodEnd);
    const months = Math.round((end.getTime() - start.getTime()) / (30 * 86400000));
    expect(months).toBe(12);
  });

  it('payment.captured underpaid → invoice recorded, NO activation, NO entitlement change', async () => {
    const { svc, created, updates, tenantUpdates } = makeService();
    // ₹1 does not cover GROWTH's default term (₹15,000): money is recorded, nothing activated.
    await svc.onPaymentCaptured('T1', { id: 'pay_cheap', amount: 100 }, 'GROWTH');
    expect(created.find((c) => c.recordType === 'INVOICE')?.metadata).toMatchObject({ underpaid: true, planId: 'GROWTH' });
    expect(updates).toHaveLength(0);
    expect(tenantUpdates).toHaveLength(0);
  });

  it('payment for a non-billable plan (price 0) → NEVER activates entitlements', async () => {
    const { svc, created, updates, tenantUpdates } = makeService();
    // ENTERPRISE is custom-priced (0): a stray webhook payment must not grant
    // enterprise limits for free.
    await svc.onPaymentCaptured('T1', { id: 'pay_0', amount: 50000 }, 'ENTERPRISE');
    expect(created.find((c) => c.recordType === 'INVOICE')?.metadata).toMatchObject({ underpaid: true, planId: 'ENTERPRISE' });
    expect(updates).toHaveLength(0);
    expect(tenantUpdates).toHaveLength(0);
  });

  it('payment.failed → PAST_DUE + PAST_DUE_CHARGE billing event', async () => {
    const { svc, created, updates } = makeService();
    await svc.onPaymentFailed('T1', { id: 'pay_2', failure_reason: 'insufficient_funds' });
    expect(created.find((c) => c.recordType === 'PAST_DUE_CHARGE')?.metadata).toMatchObject({
      paymentId: 'pay_2',
      reason: 'insufficient_funds',
    });
    expect(updates[0].status).toBe('PAST_DUE');
  });

  it('refund.processed → REFUND billing event', async () => {
    const { svc, created } = makeService();
    await svc.recordInvoice('T1', 'REFUND', 1500, { paymentId: 'pay_3' });
    const refund = created.find((c) => c.recordType === 'REFUND');
    expect(refund.amount).toBe(15);
  });
});
