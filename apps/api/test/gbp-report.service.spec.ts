import { GbpReportService, GbpReport } from '../src/gbpreport/gbp-report.service';

describe('GbpReportService cache (P0-3: bounded LRU + TTL)', () => {
  const stubCipher = { decryptCredentials: (c: Record<string, unknown>) => c };
  const MAX = (GbpReportService as any).MAX_CACHE_ENTRIES as number;
  const TTL = (GbpReportService as any).TTL_MS as number;

  const makeReport = (name: string): GbpReport => ({
    businessName: name,
    categories: [],
    optimizationScore: 0,
    optimizationChecklist: [],
    seoScore: 0,
    seoFactors: [],
    missingKeywords: [],
    businessSummary: name,
    generatedAt: new Date().toISOString(),
    disclaimers: [],
  });

  const makeService = (): GbpReportService => {
    const svc = new GbpReportService(stubCipher as any);
    (svc as any).resolveAccessToken = jest.fn(async () => 'stub-token');
    (svc as any).buildReport = jest.fn(async (_creds: unknown, locationId: string) => makeReport(locationId));
    return svc;
  };

  afterEach(() => jest.useRealTimers());

  it('caches two different locationIds as disjoint entries; a second call within TTL is served from cache (buildReport called once)', async () => {
    const svc = makeService();
    const a = await svc.generateReport({ locationId: 'loc-a' });
    const b = await svc.generateReport({ locationId: 'loc-b' });

    // Disjoint entries: both keys present, each pointing at its own value.
    const cache = (svc as any).cache as Map<string, { at: number; value: GbpReport }>;
    expect(cache.get('loc-a')?.value).toBe(a);
    expect(cache.get('loc-b')?.value).toBe(b);
    expect(a).not.toBe(b);
    expect((svc as any).buildReport).toHaveBeenCalledTimes(2);

    // Second call within TTL: served from cache, no new build.
    const a2 = await svc.generateReport({ locationId: 'loc-a' });
    expect(a2).toBe(a);
    expect((svc as any).buildReport).toHaveBeenCalledTimes(2); // unchanged
  });

  it('LRU eviction: the cache is bounded and the first-inserted key is evicted while the most recent survives', async () => {
    const svc = makeService();
    for (let i = 0; i < MAX + 5; i++) {
      await svc.generateReport({ locationId: `loc-${i}` });
    }

    const cache = (svc as any).cache as Map<string, unknown>;
    expect(cache.size).toBeLessThanOrEqual(MAX);
    expect(cache.has('loc-0')).toBe(false); // first-inserted, evicted
    expect(cache.has('loc-4')).toBe(false); // still within the evicted tail
    expect(cache.has(`loc-${MAX + 4}`)).toBe(true); // most recent, present
  });

  it('TTL expiry: after 30 minutes the same key refetches (buildReport called again)', async () => {
    jest.useFakeTimers();
    const svc = makeService();

    const first = await svc.generateReport({ locationId: 'loc-ttl' });
    expect((svc as any).buildReport).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(TTL + 1000); // > 30 min

    const second = await svc.generateReport({ locationId: 'loc-ttl' });
    expect(second).not.toBe(first); // a fresh build (stub returns a new object)
    expect((second as GbpReport).businessName).toBe('loc-ttl');
    expect((svc as any).buildReport).toHaveBeenCalledTimes(2);
  });
});
