import { SerperProvider } from '../src/seo/rank/serper.provider';
import { SerperLocalProvider } from '../src/seo/rank/serper-local.provider';

// No import interop: require() returns the factory result directly, so
// `axios.post` is the mock (an ESM default import would wrap it).
jest.mock('axios', () => ({ post: jest.fn() }));
const axios: any = require('axios');
const post = axios.post as jest.Mock;

function providerWithKey(key = 'serper-test-key') {
  const config = {
    get: (k: string, d?: string) => (k === 'SERPER_API_KEY' ? key : d),
  };
  return new SerperProvider(config as any);
}

function localWithKey(key = 'serper-test-key') {
  const config = {
    get: (k: string, d?: string) => (k === 'SERPER_API_KEY' ? key : d),
  };
  return new SerperLocalProvider(config as any);
}

describe('SerperProvider (national rank) — honesty invariants', () => {
  beforeEach(() => post.mockReset());

  it('is not configured without a key and checkRank returns an honest API_ERROR (never fabricates)', async () => {
    const p = providerWithKey('');
    expect(p.isConfigured()).toBe(false);
    const r = await p.checkRank('pet shop delhi', { country: 'IN', device: 'desktop' });
    expect(r.status).toBe('API_ERROR');
    expect(r.position).toBeNull();
    expect(r.error).toMatch(/Not Configured/);
    expect(post).not.toHaveBeenCalled();
  });

  it('reports OBSERVED with the target SERP position when the website host matches', async () => {
    post.mockResolvedValue({
      data: {
        organic: [
          { position: 1, title: 'Google', link: 'https://google.com' },
          { position: 2, title: 'Dream Tails', link: 'https://www.dreamtails.in/' },
        ],
        local_pack: [],
      },
    });
    const r = await providerWithKey().checkRank('pet shop delhi', {
      country: 'IN',
      device: 'desktop',
      targetUrl: 'https://www.dreamtails.in',
    });
    expect(r).toMatchObject({ status: 'OBSERVED', position: 2, notFound: false, provider: 'serper' });
    expect(post).toHaveBeenCalledTimes(1);
    // Verify the request used the API key header + the target query.
    const [url, body, cfg] = post.mock.calls[0];
    expect(url).toBe('https://google.serper.dev/search');
    expect(body.q).toBe('pet shop delhi');
    expect(cfg.headers['X-API-KEY']).toBe('serper-test-key');
  });

  it('reports NOT_FOUND (position null, notFound true) when the target host is absent from the observed SERP', async () => {
    post.mockResolvedValue({ data: { organic: [{ position: 1, title: 'X', link: 'https://example.org' }], local_pack: [] } });
    const r = await providerWithKey().checkRank('pet shop delhi', {
      country: 'IN',
      device: 'desktop',
      targetUrl: 'https://www.dreamtails.in',
    });
    expect(r).toMatchObject({ status: 'NOT_FOUND', position: null, notFound: true });
  });

  it('sends no ad/sponsored slot as a position', async () => {
    post.mockResolvedValue({
      data: {
        organic: [
          { position: 1, sponsored: true, link: 'https://www.dreamtails.in' },
          { position: 2, title: 'Other', link: 'https://other.example' },
        ],
        local_pack: [],
      },
    });
    const r = await providerWithKey().checkRank('pet shop delhi', {
      country: 'IN',
      device: 'desktop',
      targetUrl: 'https://dreamtails.in',
    });
    // The sponsored hit is skipped, so the target is genuinely absent.
    expect(r).toMatchObject({ status: 'NOT_FOUND', position: null, notFound: true });
  });

  it('maps HTTP 401 to a precise "Not Authorized" API_ERROR', async () => {
    post.mockRejectedValue({ response: { status: 401 }, message: 'Unauthorized' });
    const r = await providerWithKey().checkRank('pet shop delhi', { country: 'IN', device: 'desktop' });
    expect(r.status).toBe('API_ERROR');
    expect(r.error).toMatch(/Not Authorized \(HTTP 401\)/);
  });

  it('maps HTTP 403 to a precise "Forbidden" API_ERROR', async () => {
    post.mockRejectedValue({ response: { status: 403 }, message: 'Forbidden' });
    const r = await providerWithKey().checkRank('pet shop delhi', { country: 'IN', device: 'desktop' });
    expect(r.status).toBe('API_ERROR');
    expect(r.error).toMatch(/Forbidden \(HTTP 403\)/);
  });

  it('maps HTTP 429 to a precise rate-limit API_ERROR', async () => {
    post.mockRejectedValue({ response: { status: 429 }, message: 'Too Many Requests' });
    const r = await providerWithKey().checkRank('pet shop delhi', { country: 'IN', device: 'desktop' });
    expect(r.status).toBe('API_ERROR');
    expect(r.error).toMatch(/HTTP 429/);
  });

  it('clamps depth to the provider maximum and requests it via `num`', async () => {
    post.mockResolvedValue({ data: { organic: [], local_pack: [] } });
    const r = await providerWithKey().checkRank('pet shop delhi', { country: 'IN', device: 'desktop', depth: 500 });
    const [, body] = post.mock.calls[0];
    expect(body.num).toBe(50);
    expect(r.checkDepth).toBe(50);
  });
});

describe('SerperLocalProvider (geo-grid / local pack) — honesty invariants', () => {
  beforeEach(() => post.mockReset());

  it('is not configured without a key and checkAt throws (never fabricates)', async () => {
    const p = localWithKey('');
    expect(p.isConfigured()).toBe(false);
    await expect(p.checkAt('pet grooming', { latitude: 28.6, longitude: 77.2 })).rejects.toThrow(
      'Provider Not Configured',
    );
    expect(post).not.toHaveBeenCalled();
  });

  it('returns the observed local position when the target name matches a local_pack item', async () => {
    post.mockResolvedValue({
      data: {
        local_pack: [
          { position: 1, title: 'Some Groomer', website: 'https://a.example' },
          { position: 2, title: 'Dream Tails Pet Shop & Spa', website: 'https://dreamtails.in' },
        ],
      },
    });
    const r = await localWithKey().checkAt('pet grooming delhi', { latitude: 28.6, longitude: 77.2 }, {
      targetName: 'Dream Tails',
    });
    expect(r).toMatchObject({ position: 2, notFound: false, provider: 'serper_local' });
  });

  it('reports NOT_FOUND (position null) when the target is absent from the observed local list', async () => {
    post.mockResolvedValue({
      data: { local_pack: [{ position: 1, title: 'Unrelated Place', website: 'https://x.example' }] },
    });
    const r = await localWithKey().checkAt('pet grooming delhi', { latitude: 28.6, longitude: 77.2 }, {
      targetName: 'Dream Tails',
    });
    expect(r).toMatchObject({ position: null, notFound: true, provider: 'serper_local' });
  });

  it('embeds the area label in the query (probe-verified: Serper coordinate params mis-centre; a named area does not)', async () => {
    post.mockResolvedValue({ data: { places: [] } });
    await localWithKey().checkAt('pet grooming', { latitude: 28.6, longitude: 77.2 }, { area: 'Delhi' });
    const [, body] = post.mock.calls[0];
    expect(body.q).toBe('pet grooming in Delhi');
    expect(body.type).toBe('places');
    // No coordinate params — they are unreliable on Serper and are omitted.
    expect(body.location).toBeUndefined();
    expect(body.near).toBeUndefined();
  });

  it('keeps the query plain (gl=IN biases region) when no area is supplied', async () => {
    post.mockResolvedValue({ data: { places: [] } });
    await localWithKey().checkAt('pet grooming', { latitude: 28.6, longitude: 77.2 });
    const [, body] = post.mock.calls[0];
    expect(body.q).toBe('pet grooming');
    expect(body.gl).toBe('IN');
    expect(body.location).toBeUndefined();
  });

  it('throws a precise "Not Authorized" error on HTTP 401', async () => {
    post.mockRejectedValue({ response: { status: 401 } });
    await expect(localWithKey().checkAt('pet grooming delhi', { latitude: 28.6, longitude: 77.2 })).rejects.toThrow(
      'Provider Not Authorized (HTTP 401)',
    );
  });

  it('throws a precise rate-limit error on HTTP 429', async () => {
    post.mockRejectedValue({ response: { status: 429 } });
    await expect(localWithKey().checkAt('pet grooming delhi', { latitude: 28.6, longitude: 77.2 })).rejects.toThrow(
      /HTTP 429/,
    );
  });
});
