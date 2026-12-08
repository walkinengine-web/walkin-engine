import { ReportingService } from '../src/reporting/reporting.service';

// Quality 6 — the client-facing digest honesty (mocked DB, no live data):
//   - every claim carries a verified number + source table; absent numbers
//     go to dataGaps, never to highlights/attention
//   - tone is derived from verified-signal coverage, never asserted
//   - nextSteps are the owner's PENDING recommendations, priority-ordered
//   - a business with NO data still gets an honest "building" digest,
//     not a fabricated confident one

const T = 't1';
const B = 'b1';

const business = (over: Partial<any> = {}) => ({
  id: B,
  tenantId: T,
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

function makeDb(over: Record<string, any> = {}) {
  const db = {
    business: { findFirst: jest.fn(async () => business()) },
    // reviews: groupBy + count + responded count
    review: {
      groupBy: jest.fn(async () => []),
      count: jest.fn(async (q: any) => (q.where.respondedAt ? 0 : 0)),
    },
    rankingSnapshot: { findMany: jest.fn(async () => []) },
    keyword: { findMany: jest.fn(async () => []) },
    profileAudit: { findFirst: jest.fn(async () => null) },
    websiteAudit: { findFirst: jest.fn(async () => null) },
    recommendation: { findMany: jest.fn(async () => []) },
    businessMemory: { findFirst: jest.fn(async () => null) },
    ...over,
  };
  return { db, svc: new ReportingService({ client: db } as any) };
}

const groupByRated = (avg: number, total: number) => [
  { rating: 5, _avg: { rating: 5 }, _count: { _all: total - 1 } },
  { rating: 4, _avg: { rating: 4 }, _count: { _all: 1 } },
];

describe('ReportingService.buildDigest (Quality 6) — honesty', () => {
  it('empty business: tone "building", zero highlights/attention, gaps named, no next steps', async () => {
    const { svc } = makeDb();
    const d = await svc.buildDigest(T, B);
    expect(d.tone).toBe('building');
    expect(d.highlights).toHaveLength(0);
    expect(d.attention).toHaveLength(0);
    expect(d.nextSteps).toHaveLength(0);
    expect(d.dataGaps.map((g) => g.claim)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/No reviews are on file/i),
        expect.stringMatching(/No live rank observations/i),
        expect.stringMatching(/No profile audit/i),
      ]),
    );
    // No confident headline from nothing.
    expect(d.headline).toMatch(/early signals only/i);
    expect(d.plainSummary).toMatch(/no verified signals yet/i);
  });

  it('good rating + answered reviews → verified highlight; below-4 rating → attention', async () => {
    // 5,5,5,4 → avg 4.75, 2 of 4 responded
    const { svc } = makeDb({
      review: {
        groupBy: jest.fn(async () => groupByRated(4.75, 4)),
        count: jest.fn(async (q: any) => (q.where.respondedAt ? 2 : 4)),
      },
    });
    const d = await svc.buildDigest(T, B);
    expect(d.highlights.some((h) => h.source === 'reviews' && /4\.8\/5|4\.75\/5|4\.8|4\.7/.test(h.claim))).toBe(true);
    expect(d.highlights.find((h) => h.source === 'reviews')!.confidence).toBe('verified');
    // 2 of 4 answered → a verified "silent reviews" attention item.
    expect(d.attention.some((a) => a.source === 'reviews' && /50%/.test(a.claim))).toBe(true);
    // coverage: reviews only → not "confident" (needs ≥4 verified groups).
    expect(d.tone).not.toBe('confident');
  });

  it('unanswered reviews are flagged attention, answered ones are not', async () => {
    const { svc } = makeDb({
      review: {
        groupBy: jest.fn(async () => groupByRated(4.9, 3)),
        count: jest.fn(async (q: any) => (q.where.respondedAt ? 3 : 3)),
      },
    });
    const d = await svc.buildDigest(T, B);
    expect(d.attention.filter((a) => a.source === 'reviews').length).toBe(0);
    expect(d.highlights.some((h) => h.source === 'reviews')).toBe(true);
  });

  it('rank claims only from OBSERVED positions; a NOT_FOUND snapshot produces no rank claim', async () => {
    const snaps = [
      { keywordId: 'k1', status: 'OBSERVED', position: 2, provider: 'dataforseo', checkedAt: new Date() },
      { keywordId: 'k2', status: 'OBSERVED', position: 14, provider: 'dataforseo', checkedAt: new Date() },
      { keywordId: 'k3', status: 'NOT_FOUND', position: null, provider: 'dataforseo', checkedAt: new Date() },
    ];
    const { svc } = makeDb({
      rankingSnapshot: { findMany: jest.fn(async () => snaps) },
      keyword: { findMany: jest.fn(async () => [{ id: 'k1', term: 'bakery austin' }, { id: 'k2', term: 'best cake austin' }, { id: 'k3', term: 'cupcakes austin' }]) },
    });
    const d = await svc.buildDigest(T, B);
    // Best observed position is the top highlight.
    expect(d.highlights.some((h) => h.source === 'ranking_snapshots' && /position 2/.test(h.claim))).toBe(true);
    // Below-fold observed position is attention.
    expect(d.attention.some((a) => a.source === 'ranking_snapshots' && /position 14/.test(a.claim))).toBe(true);
    // The NOT_FOUND keyword must NOT appear anywhere as a rank claim.
    const allClaims = [...d.highlights, ...d.attention].map((x) => x.claim);
    expect(allClaims.join(' ')).not.toMatch(/cupcakes austin/);
  });

  it('incomplete profile audit → attention with the exact missing fields, never a scoreless claim', async () => {
    const { svc } = makeDb({
      profileAudit: { findFirst: jest.fn(async () => ({ completionScore: 55, status: 'COMPLETED', missingFields: ['website', 'businessHours'] })) },
    });
    const d = await svc.buildDigest(T, B);
    const att = d.attention.find((a) => a.source === 'profile_audits')!;
    expect(att.claim).toMatch(/55%/);
    expect(att.claim).toMatch(/website/);
    expect(att.detail).toBe('website, businessHours');
    // The paren-wrapped field list must be closed (regression: it read
    // "missing (website, businessHours." with no closing paren).
    expect(att.claim).toMatch(/missing \(.*\)\.$/);
  });

  it('complete profile (≥90%, no missing) is a highlight, not an attention item', async () => {
    const { svc } = makeDb({
      profileAudit: { findFirst: jest.fn(async () => ({ completionScore: 100, status: 'COMPLETED', missingFields: [] })) },
    });
    const d = await svc.buildDigest(T, B);
    expect(d.highlights.some((h) => h.source === 'profile_audits' && /100%/.test(h.claim))).toBe(true);
    expect(d.attention.filter((a) => a.source === 'profile_audits')).toHaveLength(0);
  });

  it('nextSteps = PENDING recommendations only, CRITICAL before LOW; AI flag carries "estimated" confidence', async () => {
    const { svc } = makeDb({
      recommendation: {
        findMany: jest.fn(async () => [
          { id: 'r1', title: 'Fix pricing page', priority: 'LOW', aiGenerated: false, recommendedAction: 'owner task' },
          { id: 'r2', title: 'Reply to negative reviews', priority: 'CRITICAL', aiGenerated: true, recommendedAction: 'run reply flow' },
          { id: 'r3', title: 'Update photos', priority: 'MEDIUM', aiGenerated: false, recommendedAction: 'upload' },
        ]),
      },
    });
    const d = await svc.buildDigest(T, B);
    expect(d.nextSteps.map((s) => s.claim)).toEqual(['Reply to negative reviews', 'Update photos', 'Fix pricing page']);
    expect(d.nextSteps[0].confidence).toBe('estimated'); // AI-generated
    expect(d.nextSteps[1].confidence).toBe('verified');
  });

  it('competitor-watch memory fact: lags are attention, clean watch is a highlight', async () => {
    const { svc } = makeDb({
      businessMemory: {
        findFirst: jest.fn(async () => ({
          key: 'last_competitor_watch',
          value: { competitors: [{ name: 'Rival A', ratingLags: true, reviewCountLags: false }, { name: 'Rival B', ratingLags: false, reviewCountLags: false }] },
        })),
      },
    });
    const d = await svc.buildDigest(T, B);
    expect(d.attention.some((a) => a.source === 'business_memory(competition)' && /Rival A/.test(a.claim))).toBe(true);

    const clean = makeDb({
      businessMemory: {
        findFirst: jest.fn(async () => ({ key: 'last_competitor_watch', value: { competitors: [{ name: 'Rival A', ratingLags: false, reviewCountLags: false }] } })),
      },
    });
    const d2 = await clean.svc.buildDigest(T, B);
    expect(d2.highlights.some((h) => h.source === 'business_memory(competition)' && /Rival A/.test(h.claim))).toBe(true);
  });

  it('tone derives from verified-signal coverage: 4+ groups → confident, 2–3 → steady', async () => {
    const reviews = { groupBy: jest.fn(async () => groupByRated(4.8, 2)), count: jest.fn(async (q: any) => (q.where.respondedAt ? 2 : 2)) };
    const profile = { findFirst: jest.fn(async () => ({ completionScore: 95, status: 'COMPLETED', missingFields: [] })) };
    // steady: reviews + profile (2 groups)
    const s1 = new ReportingService({ client: { business: { findFirst: jest.fn(async () => business()) }, review: reviews, rankingSnapshot: { findMany: jest.fn(async () => []) }, keyword: { findMany: jest.fn(async () => []) }, profileAudit: profile, websiteAudit: { findFirst: jest.fn(async () => null) }, recommendation: { findMany: jest.fn(async () => []) }, businessMemory: { findFirst: jest.fn(async () => null) } } } as any);
    expect((await s1.buildDigest(T, B)).tone).toBe('steady');
    // confident: add a live rank + a website audit (4 groups)
    const s2 = new ReportingService({ client: { business: { findFirst: jest.fn(async () => business()) }, review: reviews, rankingSnapshot: { findMany: jest.fn(async () => [{ keywordId: 'k1', status: 'OBSERVED', position: 3, provider: 'x', checkedAt: new Date() }]) }, keyword: { findMany: jest.fn(async () => [{ id: 'k1', term: 'bakery' }]) }, profileAudit: profile, websiteAudit: { findFirst: jest.fn(async () => ({ overallScore: 80, provider: 'seo', status: 'COMPLETED' })) }, recommendation: { findMany: jest.fn(async () => []) }, businessMemory: { findFirst: jest.fn(async () => null) } } } as any);
    expect((await s2.buildDigest(T, B)).tone).toBe('confident');
  });

  it('plain summary keeps proper nouns capitalized (the "Google" casing polish)', async () => {
    // A "going well" reputation highlight splices into the plain summary —
    // its proper noun ("Google") must survive, not be mangled to "google".
    const { svc } = makeDb({
      review: {
        groupBy: jest.fn(async () => [
          { rating: 5, _avg: { rating: 5 }, _count: { _all: 1 } },
          { rating: 4, _avg: { rating: 4 }, _count: { _all: 1 } }, // avg 4.5 → highlight
        ]),
        count: jest.fn(async (q: any) => (q.where.respondedAt ? 2 : 2)),
      },
    });
    const d = await svc.buildDigest(T, B);
    expect(d.plainSummary).toMatch(/your Google reputation/);
    expect(d.plainSummary).not.toMatch(/your google reputation/);
  });

  it('limitations disclose AI-generated next steps + pending data gaps', async () => {
    const { svc } = makeDb({
      recommendation: { findMany: jest.fn(async () => [{ id: 'r', title: 'x', priority: 'MEDIUM', aiGenerated: true }]) },
    });
    const d = await svc.buildDigest(T, B);
    expect(d.limitations.some((l) => /no verified data/.test(l))).toBe(true);
    expect(d.limitations.some((l) => /AI-generated/.test(l))).toBe(true);
  });

  it('foreign business → 404, nothing read', async () => {
    const { db, svc } = makeDb();
    (db.business.findFirst as any).mockImplementation(async (q: any) => {
      if (q.where.id !== B) return null;
      return business();
    });
    await expect(svc.buildDigest(T, 'other-biz')).rejects.toThrow(/not found/i);
  });
});
