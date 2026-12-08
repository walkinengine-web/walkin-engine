import { DataForSeoLocalProvider } from '../src/seo/rank/dataforseo-local.provider';

// No import interop: require() returns the factory result directly, so
// `axios.post` is the mock (an ESM default import would wrap it).
jest.mock('axios', () => ({ post: jest.fn() }));
const axios: any = require('axios');
const post = axios.post as jest.Mock;

function providerWithCreds(login = 'login', password = 'pass') {
  const config = {
    get: (k: string, d?: string) =>
      k === 'DATAFORSEO_LOGIN' ? login : k === 'DATAFORSEO_PASSWORD' ? password : d,
  };
  return new DataForSeoLocalProvider(config as any);
}

function resolveItem(statusCode: number, result: any = {}) {
  post.mockResolvedValue({ data: { items: [{ status_code: statusCode, result }] } });
}

describe('DataForSeoLocalProvider (licensed geo-grid provider) — honesty invariants', () => {
  beforeEach(() => post.mockReset());

  it('is not configured without credentials and checkAt throws (never fabricates)', async () => {
    const p = providerWithCreds('', '');
    expect(p.isConfigured()).toBe(false);
    await expect(p.checkAt('pet grooming', { latitude: 28.6, longitude: 77.2 })).rejects.toThrow(
      'Provider Not Configured',
    );
  });

  it('returns the provider-observed position for a matched target, skipping sponsored slots', async () => {
    resolveItem(200, {
      items: [
        { item_type: 'ad', name: 'Some Ad', rank_absolute: 1 },
        { item_type: 'organic', name: 'Dream Tails Pet Shop & Spa', rank_absolute: 2 },
        { item_type: 'organic', name: 'Other Groomer', rank_absolute: 3 },
      ],
    });
    const r = await providerWithCreds().checkAt('pet grooming delhi', { latitude: 28.6, longitude: 77.2 }, {
      targetName: 'Dream Tails',
    });
    expect(r).toEqual({ position: 2, notFound: false, provider: 'dataforseo_local' });
  });

  it('reports NOT_FOUND (position null, notFound true) when the target is absent from the observed list', async () => {
    resolveItem(200, {
      items: [{ item_type: 'organic', name: 'Unrelated Place', rank_absolute: 1 }],
    });
    const r = await providerWithCreds().checkAt('pet grooming delhi', { latitude: 28.6, longitude: 77.2 }, {
      targetName: 'Dream Tails',
    });
    expect(r).toEqual({ position: null, notFound: true, provider: 'dataforseo_local' });
  });

  it('throws a precise "Not Authorized" error on HTTP 401 (module not entitled)', async () => {
    post.mockRejectedValue({ response: { status: 401 } });
    await expect(providerWithCreds().checkAt('pet grooming delhi', { latitude: 28.6, longitude: 77.2 })).rejects.toThrow(
      'Provider Not Authorized (HTTP 401)',
    );
  });

  it('throws a precise "Not Found" error on HTTP 404 (module not on this tier)', async () => {
    post.mockRejectedValue({ response: { status: 404 } });
    await expect(providerWithCreds().checkAt('pet grooming delhi', { latitude: 28.6, longitude: 77.2 })).rejects.toThrow(
      'Provider Not Found (HTTP 404)',
    );
  });

  it('throws a precise "Not Authorized" error when DfS returns a non-2xx item status (401 in item)', async () => {
    resolveItem(401, {});
    await expect(providerWithCreds().checkAt('pet grooming delhi', { latitude: 28.6, longitude: 77.2 })).rejects.toThrow(
      'Provider Not Authorized (DfS item status 401)',
    );
  });
});
