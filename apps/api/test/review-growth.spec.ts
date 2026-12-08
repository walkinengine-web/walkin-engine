import { ReviewUrlService } from '../src/review-growth/review-url.service';
import { ReviewCampaignService } from '../src/review-growth/review-campaign.service';
import { ReviewWritingService } from '../src/review-growth/review-writing.service';
import { ReviewInsightsService } from '../src/review-growth/review-insights.service';
import { ReviewPublicService } from '../src/review-growth/review-public.service';

/**
 * GBP Review Growth Engine — the honesty + entitlement invariants that must
 * never regress:
 *   - a review destination is never fabricated (placeId→RESOLVED, else a
 *     labeled FALLBACK maps-search link, else GATED);
 *   - a Google redirect is NEVER counted as a published review;
 *   - QR-campaign + AI-writing entitlements are enforced on the BACKEND;
 *   - AI polish refuses to flip sentiment; no provider → honest no-content.
 */

const cfg = (mapsKey = ''): any => ({ get: (k: string, d?: unknown) => (k === 'GOOGLE_MAPS_API_KEY' ? mapsKey : d) });
const noUsage = { estimateAiCostFor: jest.fn(() => 0) } as any;

// A minimal Prisma client mock — only the delegates the services under test
// actually call. Every create/update is captured for assertion. Services read
// `this.prisma.client.<model>`, so wrap the client: `{ client }`.
function prismaMock(overrides: Record<string, any> = {}) {
  const calls: Record<string, any[]> = {};
  const maybeFn = (v: any, q: any) => (typeof v === 'function' ? v(q) : v);
  const delegate = (model: string) => {
    const d = {
      findUnique: jest.fn(async (q: any) => maybeFn(overrides[`${model}.findUnique`] ?? overrides[`${model}Row`] ?? null, q)),
      findFirst: jest.fn(async (q: any) => maybeFn(overrides[`${model}.findFirst`] ?? overrides[`${model}Row`] ?? null, q)),
      findMany: jest.fn(async (q: any) => (maybeFn(overrides[`${model}.findMany`] ?? overrides[`${model}Rows`] ?? [], q))),
      create: jest.fn(async (q: any) => { (calls[`${model}.create`] ??= []).push(q); return { id: `${model}-1`, ...q.data }; }),
      update: jest.fn(async (q: any) => { (calls[`${model}.update`] ??= []).push(q); return { ...(overrides[`${model}Row`] || {}), ...q.data }; }),
      upsert: jest.fn(async (q: any) => { (calls[`${model}.upsert`] ??= []).push(q); return { ...q.create }; }),
      count: jest.fn(async () => maybeFn(overrides[`${model}.count`] ?? 0, undefined)),
      groupBy: jest.fn(async () => (overrides[`${model}.groupBy`] ?? [])),
    };
    return d;
  };
  const models: any = {};
  for (const m of ['reviewCampaign', 'reviewQrEvent', 'reviewInsight', 'reviewAiRequest', 'review', 'business', 'tenant']) {
    models[m] = delegate(m);
  }
  // `service` is what the service holds as `this.prisma` → `{ client: models }`.
  // `models` exposes the delegates (jest.fn mocks) for assertions.
  return { service: { client: models }, models, calls };
}

describe('ReviewUrlService — honest destination resolution', () => {
  test('a known placeId → the official writereview link (RESOLVED)', async () => {
    const svc = new ReviewUrlService(cfg());
    const r = await svc.resolve({ name: 'Cafe', address: 'Main St', placeId: 'ChIJabc123' });
    expect(r.status).toBe('RESOLVED');
    expect(r.reviewUrl).toBe('https://search.google.com/local/writereview?placeid=ChIJabc123');
    expect(r.placeId).toBe('ChIJabc123');
  });

  test('no placeId and no maps key → a labeled FALLBACK maps-search link (never a fake placeId)', async () => {
    const svc = new ReviewUrlService(cfg());
    const r = await svc.resolve({ name: 'Cafe', address: 'Main St, Delhi' });
    expect(r.status).toBe('FALLBACK');
    expect(r.placeId).toBeNull();
    expect(r.reviewUrl).toMatch(/^https:\/\/www\.google\.com\/maps\/search/);
    expect(r.note).toMatch(/Not a direct review page/i);
  });

  test('a custom link on a non-Google host is rejected → falls to the honest chain', async () => {
    const svc = new ReviewUrlService(cfg());
    const r = await svc.resolve({ name: 'Cafe', address: 'Main St', customUrl: 'https://evil-leadgen.example/review' });
    expect(r.status).not.toBe('CUSTOM');
    expect(r.status).toBe('FALLBACK');
  });

  test('a custom Google-host link is honored as CUSTOM', async () => {
    const svc = new ReviewUrlService(cfg());
    const r = await svc.resolve({ name: 'C', address: 'a', customUrl: 'https://maps.google.com/?cid=123' });
    expect(r.status).toBe('CUSTOM');
  });

  test('no name, no address, no placeId → GATED (no reliable destination)', async () => {
    const svc = new ReviewUrlService(cfg());
    const r = await svc.resolve({});
    expect(r.status).toBe('GATED');
    expect(r.reviewUrl).toBeNull();
  });
});

describe('ReviewCampaignService — backend entitlements', () => {
  function make(prismaOverrides: Record<string, any> = {}) {
    const mock = prismaMock(prismaOverrides);
    const svc = new ReviewCampaignService(mock.service as any, noUsage, new ReviewUrlService(cfg()) as any);
    return { svc, mock };
  }

  test('create enforces the maxQrCampaigns cap → CAMPAIGN_QUOTA when exceeded', async () => {
    const { svc } = make({
      businessRow: { id: 'b1', name: 'Cafe', address: 'Main St' },
      tenantRow: { id: 't1', limits: { maxQrCampaigns: 1 } },
      'reviewCampaign.count': 1, // already at the cap
    });
    await expect(svc.create('t1', 'b1', { locationId: null })).rejects.toThrow(/CAMPAIGN_QUOTA/);
  });

  test('create under the cap persists a campaign with an honest destination', async () => {
    const { svc, mock } = make({
      businessRow: { id: 'b1', name: 'Cafe', address: 'Main St' },
      tenantRow: { id: 't1', limits: { maxQrCampaigns: 3 } },
      'reviewCampaign.count': 0,
    });
    const c = await svc.create('t1', 'b1', { locationId: null });
    expect(c.destinationStatus).toBe('FALLBACK'); // no placeId available
    const created = mock.models.reviewCampaign.create.mock.calls[0][0].data;
    expect(created.code).toHaveLength(10); // unguessable short code, never a cuid
    expect(created.status).toBe('ACTIVE');
  });
});

describe('ReviewWritingService — Google policy guardrails', () => {
  test('a sentiment-flipping edit is refused (negative → clearly positive)', async () => {
    const llm = { generateText: jest.fn(async () => ({ ok: true, text: 'Amazing wonderful great best experience, we loved it!', inputTokens: 10, outputTokens: 10, model: 'm' })) };
    const svc = new ReviewWritingService(llm as any, noUsage);
    const r = await svc.polishReviewText('Terrible awful service, worst place ever, never again', {}, { tenantId: 't', id: 'c' } as any);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('SENTIMENT_FLIPPED');
  });

  test('no LLM provider → honest no-content (the customer keeps their own text)', async () => {
    const llm = { generateText: jest.fn(async () => ({ ok: false, error: 'LLM provider not configured' })) };
    const svc = new ReviewWritingService(llm as any, noUsage);
    const r = await svc.polishReviewText('The food was good but a bit slow', {}, { tenantId: 't', id: 'c' } as any);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('NO_PROVIDER');
  });

  test('a clarity edit that preserves a negative review is accepted', async () => {
    const llm = { generateText: jest.fn(async () => ({ ok: true, text: 'Terrible service, worst place ever. We would never come back.', inputTokens: 10, outputTokens: 10, model: 'm' })) };
    const svc = new ReviewWritingService(llm as any, noUsage);
    const r = await svc.polishReviewText('Terrible awful service, worst place ever, never again', {}, { tenantId: 't', id: 'c' } as any);
    expect(r.ok).toBe(true);
    expect(r.text).toMatch(/Terrible/);
  });
});

describe('ReviewInsightsService — idempotent weekly upsert', () => {
  test('isoWeekKey returns a valid ISO week number (1-53), not an off-by-7 figure', () => {
    // 2026-01-01 (Thursday) is in ISO week 1; 2026-12-28 (Monday) belongs to
    // the ISO week whose Thursday is 2026-12-31 → week 53 OF 2026 (the ISO
    // year is the year containing the week's Thursday).
    expect(ReviewInsightsService.isoWeekKey(new Date(2026, 0, 1))).toBe('2026-01');
    expect(ReviewInsightsService.isoWeekKey(new Date(2026, 11, 28))).toBe('2026-53');
    // 2027-01-01 (Friday) belongs to week 53 of 2026 as well (Thursday 2026-12-31).
    expect(ReviewInsightsService.isoWeekKey(new Date(2027, 0, 1))).toBe('2026-53');
    const m = ReviewInsightsService.isoWeekKey().match(/^(\d{4})-(\d{2})$/);
    expect(m).not.toBeNull();
    const w = parseInt(m![2], 10);
    expect(w).toBeGreaterThanOrEqual(1);
    expect(w).toBeLessThanOrEqual(53);
  });

  test('one ReviewInsight per business+ISO-week; LLM off → honest null summary', async () => {
    const { service, calls } = prismaMock({
      'review.findMany': [
        { id: 'r1', text: 'Great friendly staff, clean place', rating: 5, publishedAt: new Date(), response: null },
        { id: 'r2', text: 'Slow service, rude waitstaff, disappointed', rating: 2, publishedAt: new Date(), response: 'Sorry!' },
      ],
    });
    const llm = { generateText: jest.fn(async () => ({ ok: false })) };
    const svc = new ReviewInsightsService(service as any, llm as any);
    const week = ReviewInsightsService.isoWeekKey();
    const res = await svc.runForBusiness('t1', 'b1', week);

    expect(res.upserted).toBe(true);
    expect(res.reviews).toBe(2);
    expect(res.positive).toBe(1);
    expect(res.negative).toBe(1);
    expect(res.summaryGenerated).toBe(false); // no provider → never a fake summary
    const upsert = calls['reviewInsight.upsert'][0];
    expect(upsert.where.businessId_periodWeek).toEqual({ businessId: 'b1', periodWeek: week });
    expect(upsert.create.summary).toBeNull();
    expect(upsert.create.aiGenerated).toBe(false);
  });
});

describe('ReviewPublicService — metered, quota-gated, honest polish', () => {
  test('an unknown code → NOT_FOUND (no enumeration oracle)', async () => {
    const { service } = prismaMock({}); // no campaign rows
    const svc = new ReviewPublicService(service as any, {} as any, {} as any, noUsage, cfg());
    const r = await svc.polish('unknown-code', { text: 'Great!' });
    expect(r.status).toBe('NOT_FOUND');
  });

  test('the aiWritingRequestsPerDay cap is enforced on the backend (before the LLM call)', async () => {
    const { service } = prismaMock({
      reviewCampaignRow: { id: 'c1', tenantId: 't1', businessId: 'b1', code: 'abc123' },
      tenantRow: { id: 't1', limits: { aiWritingRequestsPerDay: 2 } },
      'reviewAiRequest.count': 2, // already at the daily cap
    });
    const writing = { polishReviewText: jest.fn(async () => ({ ok: true, text: 'x' })) };
    const svc = new ReviewPublicService(service as any, {} as any, writing as any, noUsage, cfg());
    const r = await svc.polish('abc123', { text: 'The food was good but slow' });
    expect(r.status).toBe('QUOTA_EXCEEDED');
    expect(writing.polishReviewText).not.toHaveBeenCalled();
  });

  test('a Google redirect is recorded as a CLICK, never as a published review; no raw IP stored', async () => {
    const { service, calls } = prismaMock({
      reviewCampaignRow: { id: 'c1', tenantId: 't1', businessId: 'b1', code: 'abc123' },
    });
    const svc = new ReviewPublicService(service as any, {} as any, {} as any, noUsage, cfg());
    await svc.record({ id: 'c1', tenantId: 't1', businessId: 'b1' }, 'GOOGLE_CLICK', {});
    const ev = calls['reviewQrEvent.create'][0].data;
    expect(ev.type).toBe('GOOGLE_CLICK'); // a link tap — not a review
    expect(ev.ipHash).toBeNull();
  });
});
