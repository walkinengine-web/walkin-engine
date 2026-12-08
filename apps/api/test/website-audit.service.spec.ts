import { WebsiteAuditService, SiteAudit } from '../src/gbpreport/website-audit.service';

describe('WebsiteAuditService cache (P0-3: bounded LRU + TTL)', () => {
  const MAX = (WebsiteAuditService as any).MAX_CACHE_ENTRIES as number;
  const TTL = (WebsiteAuditService as any).TTL_MS as number;

  const makeAudit = (url: string): SiteAudit => ({
    url,
    reachable: true,
    https: url.startsWith('https'),
    titleOk: true,
    descriptionOk: true,
    h1Count: 1,
    h1Ok: true,
    ogTags: [],
    viewportOk: true,
    images: 0,
    imagesMissingAlt: 0,
    altCoverage: 100,
    internalLinks: 0,
    externalLinks: 0,
    jsonLdBlocks: 0,
    schemaTypes: [],
    wordCount: 400,
    faviconOk: true,
    score: 100,
    scoreBreakdown: [],
    recommendations: [],
    disclaimers: [],
  });

  const makeService = (): WebsiteAuditService => {
    const svc = new WebsiteAuditService();
    (svc as any).audit = jest.fn(async (target: string) => makeAudit(target));
    return svc;
  };

  afterEach(() => jest.useRealTimers());

  it('caches two different URLs as disjoint entries; a second call within TTL is served from cache (audit called once)', async () => {
    const svc = makeService();
    const a = await svc.auditSite('example.com');
    const b = await svc.auditSite('shop.example.net');

    // Disjoint entries keyed by normalized URL.
    const cache = (svc as any).cache as Map<string, { at: number; value: SiteAudit }>;
    expect(cache.get('https://example.com/')?.value).toBe(a);
    expect(cache.get('https://shop.example.net/')?.value).toBe(b);
    expect(a).not.toBe(b);
    expect((svc as any).audit).toHaveBeenCalledTimes(2);

    // Second call within TTL: served from cache, no new audit.
    const a2 = await svc.auditSite('example.com');
    expect(a2).toBe(a);
    expect((svc as any).audit).toHaveBeenCalledTimes(2); // unchanged
  });

  it('LRU eviction: the cache is bounded and the first-inserted key is evicted while the most recent survives', async () => {
    const svc = makeService();
    for (let i = 0; i < MAX + 5; i++) {
      await svc.auditSite(`https://site-${i}.example.com/`);
    }

    const cache = (svc as any).cache as Map<string, unknown>;
    expect(cache.size).toBeLessThanOrEqual(MAX);
    expect(cache.has('https://site-0.example.com/')).toBe(false); // first-inserted, evicted
    expect(cache.has('https://site-4.example.com/')).toBe(false); // still within the evicted tail
    expect(cache.has(`https://site-${MAX + 4}.example.com/`)).toBe(true); // most recent, present
  });

  it('TTL expiry: after 30 minutes the same URL refetches (audit called again)', async () => {
    jest.useFakeTimers();
    const svc = makeService();

    const first = await svc.auditSite('example.com');
    expect((svc as any).audit).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(TTL + 1000); // > 30 min

    const second = await svc.auditSite('example.com');
    expect(second).not.toBe(first); // a fresh audit (stub returns a new object)
    expect(second.url).toBe('https://example.com/');
    expect((svc as any).audit).toHaveBeenCalledTimes(2);
  });
});
