import { LocalRankService } from '../src/seo/rank/local-rank.service';

/**
 * The load-bearing invariant of the whole rank feature: we NEVER fabricate a
 * position. NOT_FOUND / API_ERROR must persist position=null, never a guessed
 * number. This suite locks that down by mocking the provider and asserting on
 * exactly what gets written to ranking_snapshot + keyword.
 */
function makeFixture(providerResults: Array<Record<string, unknown>>, providerName = 'google_maps_browser') {
  const snapshots: Array<Record<string, unknown>> = [];
  const business: any = {
    id: 'biz1',
    name: 'Dream Tails Pet Shop & Spa',
    category: 'Pet Grooming',
    city: 'Delhi',
    state: null,
    website: 'https://dreamtails.example',
    gbpAccountName: 'Dream Tails',
    latitude: 28.6,
    longitude: 77.2,
    locations: [{ isPrimary: true, latitude: 28.6, longitude: 77.2 }],
  };
  const keywordRow: any = { id: 'kw1', tenantId: 't1', businessId: 'biz1', term: 'Pet Grooming Delhi', position: 3 };

  const prisma: any = {
    client: {
      business: { findFirst: jest.fn(async () => business) },
      keyword: {
        upsert: jest.fn(async () => keywordRow),
        findFirst: jest.fn(async () => keywordRow),
        update: jest.fn(async () => ({ id: 'kw1' })),
        findMany: jest.fn(async (args: any) => ({ take: args.take, count: 0 }).take ? Array.from({ length: Math.min(args.take, 5) }, (_, i) => ({ id: `kw${i + 1}`, term: `term ${i + 1}`, latitude: 28.6, longitude: 77.2 })) : []),
      },
      rankingSnapshot: {
        create: jest.fn(async (args: any) => {
          snapshots.push(args.data);
          return { id: `snap-${snapshots.length}` };
        }),
      },
    },
  };

  let call = 0;
  const provider: any = {
    name: providerName,
    isConfigured: jest.fn(() => true),
    checkLocalRank: jest.fn(async () => providerResults[call++] ?? providerResults[providerResults.length - 1]),
  };

  const svc = new LocalRankService(prisma, provider, {} as any);
  return { svc, prisma, provider, snapshots };
}

const observedAt = (rank: number, name: string) => ({
  provider: 'google_maps_browser',
  status: 'OBSERVED',
  position: rank,
  notFound: false,
  results: [{ rank, name, rating: 4.5, reviewCount: 12, url: 'https://maps.google.example/place' }],
  matchedName: name,
  matchedUrl: 'https://maps.google.example/place',
  searchQuery: 'Pet Grooming Delhi',
  center: { latitude: 28.6, longitude: 77.2 },
  checkDepth: 20,
  requestedAt: new Date('2026-11-01T00:00:00Z'),
});

describe('LocalRankService.checkLocalRank — snapshot honesty', () => {
  test('OBSERVED persists a real 1-based position and records the change', async () => {
    const { svc, prisma, snapshots } = makeFixture([observedAt(5, 'Dream Tails Pet Shop & Spa')]);
    const res = await svc.checkLocalRank('t1', 'biz1');

    expect(res.position).toBe(5);
    expect(res.status).toBe('OBSERVED');
    // Snapshot carries the observed position, never null.
    expect(snapshots[0]).toMatchObject({ status: 'OBSERVED', position: 5, notFound: false, keywordId: 'kw1' });
    // Keyword update records position + change from previous (3 -> 5 = -2).
    const kwUpdate = prisma.client.keyword.update.mock.calls[0][0];
    expect(kwUpdate.data).toMatchObject({ position: 5, previousPosition: 3, change: -2, lastSyncStatus: 'SUCCESS' });
  });

  test('NOT_FOUND persists position=null (never a fabricated rank) and marks the keyword NOT_FOUND', async () => {
    const notFound = {
      provider: 'google_maps_browser',
      status: 'NOT_FOUND',
      position: null,
      notFound: true,
      results: [{ rank: 1, name: 'Other Shop', rating: 4, reviewCount: 2, url: 'https://maps.google.example/other' }],
      matchedName: null,
      matchedUrl: null,
      searchQuery: 'Pet Grooming Delhi',
      center: { latitude: 28.6, longitude: 77.2 },
      checkDepth: 20,
      requestedAt: new Date('2026-11-01T00:00:00Z'),
    };
    const { svc, prisma, snapshots } = makeFixture([notFound]);
    const res = await svc.checkLocalRank('t1', 'biz1');

    expect(res.position).toBeNull();
    expect(res.status).toBe('NOT_FOUND');
    // The honest invariant: snapshot position is null, not 0/101/guessed.
    expect(snapshots[0]).toMatchObject({ status: 'NOT_FOUND', position: null, notFound: true });
    const kwUpdate = prisma.client.keyword.update.mock.calls[0][0];
    expect(kwUpdate.data.lastSyncStatus).toBe('NOT_FOUND');
    // No fabricated position is written to the keyword either.
    expect(kwUpdate.data).not.toHaveProperty('position');
  });

  test('API_ERROR (provider unavailable) persists position=null + status API_ERROR and keyword ERROR', async () => {
    const apiError = {
      provider: 'google_maps_browser',
      status: 'API_ERROR',
      position: null,
      notFound: false,
      results: [],
      matchedName: null,
      matchedUrl: null,
      searchQuery: 'Pet Grooming Delhi',
      center: { latitude: 28.6, longitude: 77.2 },
      checkDepth: 0,
      error: 'Rank data unavailable: browser-based Google Maps checks are disabled by default.',
      requestedAt: new Date('2026-11-01T00:00:00Z'),
    };
    const { svc, prisma, snapshots } = makeFixture([apiError]);
    const res = await svc.checkLocalRank('t1', 'biz1');

    expect(res.position).toBeNull();
    expect(res.status).toBe('API_ERROR');
    expect(res.error).toMatch(/unavailable/i);
    expect(snapshots[0]).toMatchObject({ status: 'API_ERROR', position: null });
    expect(prisma.client.keyword.update.mock.calls[0][0].data.lastSyncStatus).toBe('ERROR');
  });

  test('a missing business throws NotFound (no snapshot is ever written for it)', async () => {
    const { svc, prisma, snapshots } = makeFixture([observedAt(5, 'x')]);
    prisma.client.business.findFirst.mockResolvedValueOnce(null);
    await expect(svc.checkLocalRank('t1', 'nope')).rejects.toThrow('Business not found');
    expect(snapshots).toHaveLength(0);
  });
});

describe('LocalRankService.checkAllTracked — bounded, independent, honest counts', () => {
  test('counts observed / notFound / errors across keywords and honours maxKeywords', async () => {
    // 5 keywords, capped at 3; provider returns OBSERVED, NOT_FOUND, API_ERROR.
    const results = [
      observedAt(2, 'Dream Tails Pet Shop & Spa'),
      { ...observedAt(2, 'x'), status: 'NOT_FOUND', position: null, notFound: true, matchedName: null, matchedUrl: null },
      { ...observedAt(2, 'x'), status: 'API_ERROR', position: null, notFound: false, matchedName: null, matchedUrl: null, error: 'blocked' },
    ];
    const { svc } = makeFixture(results);
    const out = await svc.checkAllTracked('t1', 'biz1', { maxKeywords: 3 });

    expect(out.total).toBe(3);
    expect(out.observed).toBe(1);
    expect(out.notFound).toBe(1);
    expect(out.errors).toBe(1);
    expect(out.results.map((r) => r.status)).toEqual(['OBSERVED', 'NOT_FOUND', 'API_ERROR']);
  });

  test('a single thrown keyword error is recorded as API_ERROR and never aborts the rest', async () => {
    const { svc, provider } = makeFixture([observedAt(2, 'Dream Tails')]);
    // First keyword blows up; the service must catch it and keep going.
    provider.checkLocalRank.mockRejectedValueOnce(new Error('browser crashed'));
    const out = await svc.checkAllTracked('t1', 'biz1', { maxKeywords: 2 });
    expect(out.errors).toBeGreaterThanOrEqual(1);
    expect(out.results[0]).toMatchObject({ status: 'API_ERROR', position: null });
  });
});
