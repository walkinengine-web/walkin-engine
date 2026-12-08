import { BillingService } from '../src/billing/billing.service';
import { BillingController } from '../src/billing/billing.controller';

// P0.4 — webhook idempotency + replay protection.
// (a) The ledger dedups on (gateway, eventKey): first delivery PROCESSED,
//     any retry/replay with the same key is a no-op.
// (b) The controller runs plan side-effects ONLY on first delivery.

// ── (a) ledger dedup ─────────────────────────────────────────────────────
function makeLedgerMock(seen: Set<string>) {
  const rows: any[] = [];
  const prisma: any = {
    client: {
      webhookEvent: {
        create: jest.fn(async (q: any) => {
          // Simulate the unique constraint: a second insert of the same key throws P2002.
          if (seen.has(q.data.eventKey)) {
            const e: any = new Error('unique');
            e.code = 'P2002';
            throw e;
          }
          seen.add(q.data.eventKey);
          rows.push(q.data);
          return q.data;
        }),
      },
    },
  };
  return { svc: new BillingService(prisma), rows };
}

describe('BillingService.recordWebhookEvent (P0.4 ledger)', () => {
  it('first delivery returns first:true and records a PROCESSED row', async () => {
    const seen = new Set<string>();
    const { svc, rows } = makeLedgerMock(seen);
    const r = await svc.recordWebhookEvent({ eventKey: 'evt_1', eventType: 'payment.captured', tenantId: 'T1', paymentId: 'pay_1', rawHash: 'h' });
    expect(r).toEqual({ first: true });
    expect(rows[0]).toMatchObject({ gateway: 'razorpay', eventKey: 'evt_1', eventType: 'payment.captured', tenantId: 'T1', status: 'PROCESSED', rawHash: 'h' });
  });

  it('a replay / duplicate with the same key returns first:false (no side effect)', async () => {
    const seen = new Set<string>();
    const { svc } = makeLedgerMock(seen);
    await svc.recordWebhookEvent({ eventKey: 'evt_1', eventType: 'payment.captured', tenantId: 'T1' });
    const second = await svc.recordWebhookEvent({ eventKey: 'evt_1', eventType: 'payment.captured', tenantId: 'T1' });
    expect(second).toEqual({ first: false });
  });

  it('an unresolvable tenant records IGNORED but still dedups', async () => {
    const seen = new Set<string>();
    const { svc, rows } = makeLedgerMock(seen);
    await svc.recordWebhookEvent({ eventKey: 'evt_2', eventType: 'payment.captured', tenantId: null, status: 'IGNORED' });
    expect(rows[0].status).toBe('IGNORED');
    expect((await svc.recordWebhookEvent({ eventKey: 'evt_2', eventType: 'payment.captured' })).first).toBe(false);
  });
});

// ── (b) controller runs side-effects only on first delivery ─────────────
function makeController(overrides: { valid?: boolean; first?: boolean } = {}) {
  const onCaptured = jest.fn(async () => ({ planId: 'GROWTH' }));
  const onFailed = jest.fn(async () => ({}));
  const recordInvoice = jest.fn(async () => ({}));
  const billing: any = {
    onPaymentCaptured: onCaptured,
    onPaymentFailed: onFailed,
    recordInvoice,
    recordWebhookEvent: jest.fn(async () => ({ first: overrides.first ?? true })),
  };
  const razorpay: any = {
    verifyWebhookSignature: jest.fn(async () => ({ valid: overrides.valid ?? true })),
    fetchOrderNotes: jest.fn(async () => ({ tenantId: 'T1', planId: 'GROWTH' })),
  };
  const ctrl = new BillingController(billing, razorpay);
  return { ctrl, billing, razorpay, onCaptured, onFailed, recordInvoice };
}

const capturedBody = (eventId: string) => ({
  event: 'payment.captured',
  event_id: eventId,
  payload: { payment: { entity: { id: `pay_${eventId}`, order_id: 'order_1', amount: 14900 } } },
});

describe('BillingController.handleWebhook (P0.4)', () => {
  it('invalid signature → returns invalid, NO side effects run', async () => {
    const { ctrl, onCaptured, onFailed } = makeController({ valid: false });
    const out = await ctrl.handleWebhook({ headers: { 'x-razorpay-signature': 'bad' }, rawBody: 'x', body: capturedBody('evt_1') } as any);
    expect(out.status).toBe('invalid');
    expect(onCaptured).not.toHaveBeenCalled();
    expect(onFailed).not.toHaveBeenCalled();
  });

  it('valid signature + first delivery → onPaymentCaptured runs once', async () => {
    const { ctrl, onCaptured } = makeController({ valid: true, first: true });
    const out = await ctrl.handleWebhook({ headers: {}, rawBody: 'raw-bytes', body: capturedBody('evt_1') } as any);
    expect(out.status).toBe('ok');
    expect(onCaptured).toHaveBeenCalledTimes(1);
    expect(onCaptured).toHaveBeenCalledWith(
      'T1',
      expect.objectContaining({ id: 'pay_evt_1' }),
      'GROWTH',
      expect.objectContaining({ planId: 'GROWTH' }),
    );
  });

  it('valid signature + replay (ledger says not-first) → NO activation (idempotent no-op)', async () => {
    const { ctrl, onCaptured } = makeController({ valid: true, first: false });
    const out = await ctrl.handleWebhook({ headers: {}, rawBody: 'raw-bytes', body: capturedBody('evt_1') } as any);
    expect(out.status).toBe('ok');
    expect(onCaptured).not.toHaveBeenCalled(); // replay must not re-activate / double-invoice
  });

  it('payment.failed first delivery → onPaymentFailed runs; replay → no-op', async () => {
    const { ctrl, onFailed } = makeController({ valid: true, first: true });
    const body = { event: 'payment.failed', event_id: 'evt_f', payload: { payment: { entity: { id: 'pay_f', failure_reason: 'insufficient_funds' } } } };
    await ctrl.handleWebhook({ headers: {}, rawBody: 'raw', body } as any);
    expect(onFailed).toHaveBeenCalledTimes(1);
    // Simulate a replay of the same failed event.
    const { onFailed: onFailed2 } = makeController({ valid: true, first: false });
    // Reuse the same controller instance with the ledger now reporting not-first:
    const { ctrl: c2, onFailed: onFailedReplay } = makeController({ valid: true, first: false });
    await c2.handleWebhook({ headers: {}, rawBody: 'raw', body } as any);
    expect(onFailedReplay).not.toHaveBeenCalled();
  });
});
