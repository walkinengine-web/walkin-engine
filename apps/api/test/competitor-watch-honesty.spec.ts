import { CompetitorWatchService } from '../src/competitors/competitor-watch.service';

// §5.6 honesty (mocked, no live SERP / no live directories). Hand-instantiated
// service with a mocked Prisma + mock Recommendation/Memory/Audit — matches
// the style of the other API specs. The invariants under test:
//   - no seeded competitors → NO_COMPETITORS, zero writes, nothing invented
//   - unobserved competitor + no own signals → NO_DATA, no "we lost" claims
//   - a diff dimension exists only when BOTH sides carry real numbers
//   - keyword positions are read only from lastSyncStatus SUCCESS rows
//   - recommendations carry competitor provenance and are deduped (PENDING)
//   - persist:false is read-only
//   - foreign business → NO_DATA before anything is observed

const T = 'tenant1';
const B = 'business1';

// Defaults: our side = 4.7★ across 3 synced Google reviews, one below-fold
// tracked keyword; two competitors — one fully observed, one unobserved.
const DEFAULT_GROUPBY = [
  { rating: 5, _avg: { rating: 5 }, _count: { _all: 2 } },
  { rating: 4, _avg: { rating: 4 }, _count: { _all: 1 } }, // (5*2+4)/3 = 4.7
];
const DEFAULT_KEYWORDS = [
  { term: 'pet shop gurgaon', position: 14, lastSyncStatus: 'SUCCESS' }, // below the fold
  { term: 'grooming near me', position: null, lastSyncStatus: 'NOT_FOUND' }, // not observed
  { term: 'emergency vet gurgaon', position: 4, lastSyncStatus: 'SUCCESS' },
];
const DEFAULT_COMPETITORS = [
  { id: 'cmp1', name: 'Dream Tails Spa', source: 'MANUAL', rating: 4.8, reviewCount: 300 },
  { id: 'cmp2', name: 'Pet Palace', source: 'SEARCH_RESULT', rating: null, reviewCount: null },
];

function makeDeps(overrides: any = {}) {
  const calls: Record<string, jest.Mock> = {};
  // Mirrors gbp-loop-honesty.spec.ts: function impls wire directly,
  // non-function values are resolved results.
  const fn = (name: string, value?: any) => {
    calls[name] = typeof value === 'function' ? jest.fn(value) : jest.fn().mockResolvedValue(value);
    return calls[name];
  };

  const prisma: any = {
    client: {
      business: { findFirst: fn('business.findFirst', overrides.business ?? { id: B, name: 'Test Co' }) },
      review: {
        groupBy: fn('review.groupBy', overrides.reviewGroupBy ?? DEFAULT_GROUPBY),
        count: fn('review.count', overrides.reviewCount ?? 3),
      },
      keyword: { findMany: fn('keyword.findMany', overrides.keywords ?? DEFAULT_KEYWORDS) },
      competitor: { findMany: fn('competitor.findMany', overrides.competitors ?? DEFAULT_COMPETITORS) },
      recommendation: { findFirst: fn('recommendation.findFirst', overrides.dupeRec ?? null) },
    },
  };
  const recommendations = {
    create: fn('rec.create', async (o: any) => ({
      id: 'rec_' + o.title.slice(0, 8),
      title: o.title,
      priority: o.priority,
      status: 'PENDING',
    })),
  };
  const memory = { record: fn('memory.record') };
  const audit = { record: fn('audit.record') };

  const svc = new CompetitorWatchService(prisma, recommendations as any, memory as any, audit as any);
  return { svc, calls, prisma, recommendations, memory, audit };
}

describe('CompetitorWatchService §5.6 honesty (mocked)', () => {
  it('no seeded competitors → NO_COMPETITORS, zero writes, no invented diffs', async () => {
    const { svc, calls, memory } = makeDeps({ competitors: [] });
    const r = await svc.runWatch(T, B);
    expect(r.status).toBe('NO_COMPETITORS');
    expect(r.dimensions).toHaveLength(0);
    expect(r.recommendationsCreated).toBe(0);
    expect(calls['rec.create']).not.toHaveBeenCalled();
    expect(memory.record).not.toHaveBeenCalled(); // early return: nothing LEARNed either
    expect(r.note).toMatch(/seed/i);
  });

  it('unobserved competitors + no own signals → NO_DATA, zero writes, no "we lost" claims', async () => {
    const { svc, calls, memory } = makeDeps({
      reviewGroupBy: [], // no synced reviews → ourRating null
      reviewCount: 0,
      competitors: [{ id: 'c', name: 'Mystery Rival', source: 'MANUAL', rating: null, reviewCount: null }],
    });
    const r = await svc.runWatch(T, B);
    expect(r.status).toBe('NO_DATA');
    expect(r.dimensions[0].ratingLags).toBeNull();
    expect(r.dimensions[0].reviewCountLags).toBeNull();
    expect(calls['rec.create']).not.toHaveBeenCalled();
    expect(memory.record).not.toHaveBeenCalled();
  });

  it('rating + volume gap → PENDING recommendations carrying competitor provenance', async () => {
    const { svc, calls } = makeDeps();
    const r = await svc.runWatch(T, B);
    expect(r.status).toBe('DIFFED');
    const cmp1 = r.dimensions.find((d) => d.competitorId === 'cmp1')!;
    expect(cmp1.ratingLags).toBe(true); // 4.7 < 4.8
    expect(cmp1.reviewCountLags).toBe(true); // 3 < 300
    const cmp2 = r.dimensions.find((d) => d.competitorId === 'cmp2')!;
    expect(cmp2.observed).toBe(false);
    expect(cmp2.ratingLags).toBeNull(); // no theirRating → no judgement
    const titles = calls['rec.create'].mock.calls.map((c: any[]) => c[0].title);
    expect(titles).toEqual([
      'Competitive gap: Dream Tails Spa out-ranks you on rating (4.8★ vs 4.7★)',
      'Competitive gap: Dream Tails Spa out-reviews you on volume (300 vs 3)',
      'Rank gap: "pet shop gurgaon" sits at position 14',
    ]);
    // Provenance must ride into the recommendation so a MANUAL seed is never read as live data.
    const ratingRec = calls['rec.create'].mock.calls[0][0];
    expect(ratingRec.source).toBe('COMPETITOR_WATCH');
    expect(ratingRec.evidence.competitorSource).toBe('MANUAL');
    expect(ratingRec.aiGenerated).toBe(true);
    const rankRec = calls['rec.create'].mock.calls.find((c: any[]) => c[0].title.startsWith('Rank gap'));
    expect(rankRec[0].priority).toBe('HIGH');
    expect(rankRec[0].evidence.position).toBe(14);
    expect(r.recommendationsCreated).toBe(3);
  });

  it('NOT_FOUND keyword positions are never claimed as ranks', async () => {
    const { svc, calls } = makeDeps();
    const r = await svc.runWatch(T, B);
    const gw = r.keywords.find((k) => k.term === 'grooming near me')!;
    expect(gw.position).toBeNull();
    expect(gw.belowFold).toBe(false);
    const rankTitles = calls['rec.create'].mock.calls.map((c: any[]) => c[0].title).filter((t: string) => t.startsWith('Rank gap'));
    expect(rankTitles).toEqual(['Rank gap: "pet shop gurgaon" sits at position 14']);
  });

  it('dedupe: an existing PENDING recommendation with the same title wins — no duplicate row', async () => {
    const { svc, calls } = makeDeps({ dupeRec: { id: 'existing' } });
    const r = await svc.runWatch(T, B);
    expect(calls['recommendation.findFirst']).toHaveBeenCalled();
    expect(calls['rec.create']).not.toHaveBeenCalled();
    expect(r.recommendationsCreated).toBe(0);
  });

  it('persist:false is read-only — no recommendation, memory or audit writes', async () => {
    const { svc, calls, memory, audit } = makeDeps();
    const r = await svc.runWatch(T, B, { persist: false });
    expect(r.recommendationsCreated).toBe(0);
    expect(calls['rec.create']).not.toHaveBeenCalled();
    expect(memory.record).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
    expect(r.dimensions).toHaveLength(2); // the diff itself is still reported
  });

  it('foreign business → NO_DATA, nothing observed', async () => {
    // A function returning null — `?? default` would swallow a bare `null`.
    const { svc, calls } = makeDeps({ business: () => null });
    const r = await svc.runWatch(T, 'foreign');
    expect(r.status).toBe('NO_DATA');
    expect(calls['competitor.findMany']).not.toHaveBeenCalled();
  });

  it('LEARN + REPORT: a diffed run records one memory fact + one audit event', async () => {
    const { svc, memory, audit } = makeDeps();
    await svc.runWatch(T, B);
    expect(memory.record).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: T,
        businessId: B,
        category: 'competition',
        key: 'last_competitor_watch',
        source: 'AI_DERIVED',
        ttlDays: 45,
      }),
    );
    const memValue = memory.record.mock.calls[0][0].value as any;
    expect(memValue.competitors[0].name).toBe('Dream Tails Spa');
    expect(memValue.weakKeywords).toEqual([{ term: 'pet shop gurgaon', position: 14 }]);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ type: 'COMPETITOR_WATCH', source: 'competitors' }));
  });

  it('runWatchForTenant: an observed competitor with zero own data creates no recommendations (honest, not "we lost")', async () => {
    const { svc } = makeDeps({
      // runWatchForTenant queries distinct businessIds; runWatch queries top-3.
      competitors: (arg: any) =>
        arg && arg.distinct ? [{ businessId: B }] : [{ id: 'c1', name: 'R1', source: 'MANUAL', rating: 4.9, reviewCount: 500 }],
      reviewGroupBy: [],
      reviewCount: 0,
      keywords: [], // no tracked keywords → the only recommendation source would be a competitor gap
    });
    const r = await svc.runWatchForTenant(T);
    expect(r.businesses).toBe(1);
    expect(r.created).toBe(0); // observed competitor + zero own signals → no fabricated gap
  });
});
