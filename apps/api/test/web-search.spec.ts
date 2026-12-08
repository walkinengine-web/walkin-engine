import { WebSearchService } from '../src/websearch/web-search.service';
import { BraveWebProvider, DuckDuckGoWebProvider } from '../src/websearch/providers';
import { WebSearchResponse } from '../src/websearch/web-search.provider.interface';

// P1.8 — web research: use a real provider when configured; when nothing can
// answer, the service returns GATED and explicitly forbids fabrication.
function makeService(overrides: { brave?: Partial<WebSearchResponse> | null; duck?: Partial<WebSearchResponse> | null } = {}) {
  const brave = new BraveWebProvider({ get: () => '' } as any); // no key → not configured
  const duck = new DuckDuckGoWebProvider();
  const svc = new WebSearchService({ isConfigured: () => false, returnsWebResults: false, search: async () => ({ status: 'GATED', results: [], notes: [], provider: 'none', configured: false, fetchedAt: new Date().toISOString() }) } as any, brave, duck);
  return { svc, brave, duck };
}

function providerMock(response: WebSearchResponse | null) {
  return {
    isConfigured: jest.fn(() => Boolean(response?.configured)),
    search: jest.fn(async () => response as WebSearchResponse),
    name: 'mock',
    returnsWebResults: true,
  };
}

describe('WebSearchService (P1.8)', () => {
  it('returns GATED with an anti-fabrication note when no provider can answer', async () => {
    // Brave not configured (no key), DuckDuckGo returns nothing usable.
    const gatedBrave: WebSearchResponse = {
      query: 'pet grooming delhi',
      provider: 'brave',
      configured: false,
      status: 'GATED',
      results: [],
      notes: ['Brave is not configured.'],
      fetchedAt: new Date().toISOString(),
    };
    const { svc } = makeService();
    (svc as any)['providers'] = () => [
      providerMock(gatedBrave), // brave: not configured → GATED, no results
      {
        name: 'duck',
        returnsWebResults: false,
        isConfigured: () => true,
        search: jest.fn(async (): Promise<WebSearchResponse> => ({
          query: 'pet grooming delhi',
          provider: 'duckduckgo',
          configured: true,
          status: 'NO_RESULTS',
          results: [],
          notes: ['No answer or related topics returned.'],
          fetchedAt: new Date().toISOString(),
        })),
      },
    ];
    const r = await svc.search('pet grooming delhi');
    expect(r.status).toBe('GATED');
    expect(r.results).toEqual([]);
    expect(r.notes.join(' ')).toMatch(/GATED/i);
    expect(r.notes.join(' ')).toMatch(/do NOT invent/i); // the honesty contract
  });

  it('returns the real keyed provider results (with source URLs) when configured', async () => {
    const { svc } = makeService();
    const braveResp: WebSearchResponse = {
      query: 'competitors',
      provider: 'brave',
      configured: true,
      status: 'OK',
      results: [
        { title: 'Salon A', url: 'https://salona.example', snippet: 'best', provider: 'brave' },
        { title: 'Salon B', url: 'https://salonb.example', snippet: 'cheap', provider: 'brave' },
      ],
      notes: [],
      fetchedAt: new Date().toISOString(),
    };
    (svc as any)['providers'] = () => [providerMock(braveResp), providerMock(null)];
    const r = await svc.search('competitors');
    expect(r.status).toBe('OK');
    expect(r.results.map((x) => x.url)).toEqual(['https://salona.example', 'https://salonb.example']);
    expect(r.results[0].provider).toBe('brave');
  });

  it('rejects an empty query as GATED (no fabrication)', async () => {
    const { svc } = makeService();
    const r = await svc.search('   ');
    expect(r.status).toBe('GATED');
    expect(r.results).toEqual([]);
  });
});

describe('BraveWebProvider (P1.8)', () => {
  it('is GATED when unconfigured and does not call the network', async () => {
    const p = new BraveWebProvider({ get: () => '' } as any);
    expect(p.isConfigured()).toBe(false);
    const r = await p.search('anything');
    expect(r.status).toBe('GATED');
    expect(r.results).toEqual([]);
    expect(r.notes.join(' ')).toMatch(/not configured/i);
  });

  it('reports an HTTP 401 as API_ERROR (no invented results)', async () => {
    const p = new BraveWebProvider({ get: () => 'sk-bad' } as any);
    const origFetch = global.fetch;
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 401,
      json: async () => ({ message: 'auth' }),
    })) as any;
    const r = await p.search('anything');
    expect(r.status).toBe('API_ERROR');
    expect(r.results).toEqual([]);
    expect(r.error).toMatch(/401/);
    global.fetch = origFetch;
  });

  it('maps real Brave results to source-URL-bearing items', async () => {
    const p = new BraveWebProvider({ get: () => 'sk-good' } as any);
    const origFetch = global.fetch;
    global.fetch = jest.fn(async () => {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          web: {
            results: [
              { title: 'A', url: 'https://a.example', description: 'd1' },
              { title: 'B', url: 'https://b.example', description: 'd2' },
            ],
          },
        }),
      } as unknown as Response;
    }) as any;
    const r = await p.search('query');
    expect(r.status).toBe('OK');
    expect(r.results).toHaveLength(2);
    expect(r.results[0].url).toBe('https://a.example');
    expect(r.results.every((x) => x.provider === 'brave')).toBe(true);
    global.fetch = origFetch;
  });
});
