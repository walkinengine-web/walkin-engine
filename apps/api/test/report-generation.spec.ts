import { ReportingService } from '../src/reporting/reporting.service';

// P1.9 — reports are built ONLY from persisted verified data. The honesty rule
// under test: a business with no data produces an INSUFFICIENT_DATA report,
// never a fabricated "success".

function makeService(db: Record<string, any>) {
  const prisma: any = { client: db };
  return { svc: new ReportingService(prisma), client: db };
}

const business = (over: Partial<any> = {}) => ({
  id: 'b1',
  tenantId: 't1',
  name: 'Probe Bakery',
  category: 'Bakery',
  industry: 'Food',
  website: 'https://probe.example',
  phone: '+1-555',
  address: '1 Main St',
  city: 'Austin',
  locations: [],
  updatedAt: new Date('2026-11-01T00:00:00Z'),
  ...over,
});

// A DB where every source is empty: no ranks, no perf memory, no reviews, no
// audits, no executions, no web research.
const emptyDb = (biz: any) => ({
  business: { findFirst: jest.fn(async () => biz) },
  report: { create: jest.fn(async (q: any) => ({ id: 'rep1', ...q.data })) },
  rankingSnapshot: { findMany: jest.fn(async () => []) },
  businessMemory: { findMany: jest.fn(async () => []) },
  review: { findMany: jest.fn(async () => []) },
  healthScore: { findFirst: jest.fn(async () => null) },
  profileAudit: { findFirst: jest.fn(async () => null) },
  websiteAudit: { findFirst: jest.fn(async () => null) },
  recommendation: { findMany: jest.fn(async () => []) },
  task: {
    groupBy: jest.fn(async () => []),
    findMany: jest.fn(async () => []),
  },
  agentExecution: { findMany: jest.fn(async () => []) },
  keyword: { findMany: jest.fn(async () => []) },
  post: { findMany: jest.fn(async () => []) },
  citation: { findMany: jest.fn(async () => []) },
  actionLog: { findMany: jest.fn(async () => []) },
  competitor: { findMany: jest.fn(async () => []) },
});

describe('ReportingService.generateReport (P1.9)', () => {
  test('a business with NO persisted data is INSUFFICIENT_DATA, not a fake success', async () => {
    const db = emptyDb(business());
    const { svc, client } = makeService(db);
    const res = await svc.generateReport('t1', 'b1', 'BUSINESS_OVERVIEW');

    // The report row must NOT be marked completed/successful.
    const created = client.report.create.mock.calls[0][0].data;
    expect(created.status).toBe('INSUFFICIENT_DATA');

    // The payload flags the global limitation and lists section sources.
    expect(res.payload.status).toBe('INSUFFICIENT_DATA');
    expect(res.payload.limitations.join(' ')).toMatch(/NO verified live data/i);
    for (const s of res.payload.sections) {
      expect(Array.isArray(s.sources)).toBe(true);
      expect(Array.isArray(s.limitations)).toBe(true);
      // Any section without data is explicitly INSUFFICIENT_DATA (the overview
      // has identity, so it can be COMPLETED even with no live data).
      if (s.key !== 'overview') expect(s.status).toBe('INSUFFICIENT_DATA');
    }
    // The market section specifically must not present invented competitors.
    const market = res.payload.sections.find((s) => s.key === 'market')!;
    expect(market.status).toBe('INSUFFICIENT_DATA');
    expect(market.summary).toMatch(/gated|not available/i);
  });

  test('sections with real data are COMPLETED and cite their sources', async () => {
    const biz = business();
    const db = emptyDb(biz);
    db.rankingSnapshot.findMany = jest.fn(async () => [
      {
        keywordId: 'k1',
        status: 'OBSERVED',
        position: 3,
        provider: 'browser_maps',
        checkedAt: new Date('2026-11-15T00:00:00Z'),
        url: 'https://probe.example',
        checkDepth: 20,
      },
    ]);
    db.review.findMany = jest.fn(async () => [
      { externalId: 'r1', rating: 5, text: 'great', sentiment: 'POSITIVE', sentimentSource: 'AI', fetchedAt: new Date('2026-11-12T00:00:00Z') },
    ]);
    db.keyword.findMany = jest.fn(async () => [{ term: 'bakery austin', lastSyncStatus: 'SUCCESS', position: 3 }]);

    const { svc, client } = makeService(db);
    const res = await svc.generateReport('t1', 'b1', 'BUSINESS_OVERVIEW');

    const rankings = res.payload.sections.find((s) => s.key === 'rankings')!;
    expect(rankings.status).toBe('COMPLETED');
    expect(rankings.confidence).toBe('verified');
    const rankData = rankings.data as any;
    expect(rankData.observed[0].position).toBe(3);
    expect(rankData.observed[0].provider).toBe('browser_maps');
    // Sources are named, not just asserted.
    expect(rankings.sources.some((src) => src.table === 'ranking_snapshots' && src.rows === 1)).toBe(true);

    const reviews = res.payload.sections.find((s) => s.key === 'reviews')!;
    expect(reviews.status).toBe('COMPLETED');
    const reviewData = reviews.data as any;
    expect(reviewData.averageRating).toBe(5);
    expect(reviewData.reviews[0].sentimentSource).toBe('AI'); // AI sentiment labelled

    const created = client.report.create.mock.calls[0][0].data;
    expect(created.status).toBe('COMPLETED');
  });
});
