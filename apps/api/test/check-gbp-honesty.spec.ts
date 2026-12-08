import { RankCheckService } from '../src/seo/rank/rank-check.service';

// No import interop: require() returns the factory result directly, so
// `axios.post` is the mock (an ESM default import would wrap it).
jest.mock('axios', () => ({ post: jest.fn() }));

function providerStub(name: string, checkAt?: any) {
  return {
    name,
    isConfigured: jest.fn(() => false),
    checkRank: jest.fn(),
    checkAt: checkAt ?? jest.fn(async () => ({ position: null, notFound: true, provider: name })),
  };
}

function serviceWith(opts: {
  business?: any;
  serperLocalCheckAt?: any;
  serperLocalConfigured?: boolean;
  quotaAllowed?: boolean;
}) {
  const prisma: any = {
    client: {
      business: {
        findFirst: jest.fn(async () => opts.business ?? null),
      },
      keyword: {
        upsert: jest.fn(async () => ({ id: 'kw-1', position: null })),
        update: jest.fn(async () => ({})),
      },
      rankingSnapshot: {
        create: jest.fn(async () => ({ id: 'snap-1' })),
      },
    },
  };
  const dfseo = providerStub('dataforseo');
  const dfseoLocal = providerStub('dataforseo_local');
  const serper = providerStub('serper');
  const serperLocal = providerStub('serper_local', opts.serperLocalCheckAt);
  if (opts.serperLocalConfigured) serperLocal.isConfigured.mockReturnValue(true);

  const usage = {
    checkQuota: jest.fn(async () => ({ allowed: opts.quotaAllowed ?? true, reason: undefined })),
    record: jest.fn(() => Promise.resolve()),
  };
  const svc = new RankCheckService(
    prisma as any,
    dfseo as any,
    dfseoLocal as any,
    serper as any,
    serperLocal as any,
    usage as any,
  );
  return { svc, prisma, usage, serperLocal };
}

describe('RankCheckService.checkGbpRank — customer GBP-URL live rank (honesty invariants)', () => {
  const biz = {
    id: 'biz-1',
    name: 'Pet Grooming & Bathing Delhi',
    gbpAccountName: null,
    category: 'pet grooming',
    city: 'Delhi',
    state: 'Delhi',
    serviceArea: null,
    latitude: null,
    longitude: null,
  };

  it('returns OBSERVED with the observed position + persists a keyword + snapshot', async () => {
    const checkAt = jest.fn(async () => ({ position: 4, notFound: false, provider: 'serper_local' }));
    const { svc, prisma, usage } = serviceWith({ business: biz, serperLocalCheckAt: checkAt, serperLocalConfigured: true });
    const r = await svc.checkGbpRank('t-1', 'biz-1', { term: 'pet grooming', name: 'Pet Grooming & Bathing Delhi' });
    expect(r.status).toBe('OBSERVED');
    expect(r.position).toBe(4);
    expect(r.provider).toBe('serper_local');
    expect(r.keywordId).toBe('kw-1');
    expect(r.snapshotId).toBe('snap-1');
    const snap = prisma.client.rankingSnapshot.create.mock.calls[0][0].data;
    expect(snap.status).toBe('OBSERVED');
    expect(snap.position).toBe(4);
    expect(usage.record).toHaveBeenCalledWith('RANK_CHECK', 't-1', expect.anything());
  });

  it('returns NOT_FOUND (a genuine observation, not an error) when the place is absent', async () => {
    const checkAt = jest.fn(async () => ({ position: null, notFound: true, provider: 'serper_local' }));
    const { svc } = serviceWith({ business: biz, serperLocalCheckAt: checkAt, serperLocalConfigured: true });
    const r = await svc.checkGbpRank('t-1', 'biz-1', { term: 'pet grooming', name: 'Pet Grooming & Bathing Delhi' });
    expect(r.status).toBe('NOT_FOUND');
    expect(r.position).toBeNull();
  });

  it('returns NEEDS_DETAILS when neither a term nor a matchable name can be derived', async () => {
    const emptyBiz = { ...biz, category: '', city: '', name: '', gbpAccountName: null };
    const checkAt = jest.fn();
    const { svc } = serviceWith({ business: emptyBiz, serperLocalCheckAt: checkAt, serperLocalConfigured: true });
    const r = await svc.checkGbpRank('t-1', 'biz-1', {});
    expect(r.status).toBe('NEEDS_DETAILS');
    expect(checkAt).not.toHaveBeenCalled();
  });

  it('returns UNRESOLVED_LOCATION when there is no center and no area', async () => {
    const noAreaBiz = { ...biz, city: null, state: null, serviceArea: null, latitude: null, longitude: null };
    const checkAt = jest.fn();
    const { svc } = serviceWith({ business: noAreaBiz, serperLocalCheckAt: checkAt, serperLocalConfigured: true });
    const r = await svc.checkGbpRank('t-1', 'biz-1', { term: 'pet grooming', name: 'Pet Grooming & Bathing Delhi' });
    expect(r.status).toBe('UNRESOLVED_LOCATION');
    expect(checkAt).not.toHaveBeenCalled();
  });

  it('returns PROVIDER_UNAVAILABLE (and never a position) when no licensed local provider is configured', async () => {
    const { svc } = serviceWith({ business: biz, serperLocalConfigured: false });
    const r = await svc.checkGbpRank('t-1', 'biz-1', { term: 'pet grooming', name: 'Pet Grooming & Bathing Delhi' });
    expect(r.status).toBe('PROVIDER_UNAVAILABLE');
    expect(r.position).toBeNull();
  });

  it('maps a provider failure to PROVIDER_ERROR (never fabricates a rank)', async () => {
    const checkAt = jest.fn(async () => {
      throw new Error('Provider Not Authorized (HTTP 401) — the SERPER_API_KEY is missing or invalid.');
    });
    const { svc } = serviceWith({ business: biz, serperLocalCheckAt: checkAt, serperLocalConfigured: true });
    const r = await svc.checkGbpRank('t-1', 'biz-1', { term: 'pet grooming', name: 'Pet Grooming & Bathing Delhi' });
    expect(r.status).toBe('PROVIDER_ERROR');
    expect(r.position).toBeNull();
    expect(r.message).toMatch(/Not Authorized/);
  });

  it('denies before provider spend when the tenant is over its daily API-call quota', async () => {
    const checkAt = jest.fn();
    const { svc, usage } = serviceWith({ business: biz, serperLocalCheckAt: checkAt, serperLocalConfigured: true, quotaAllowed: false });
    usage.checkQuota.mockResolvedValue({ allowed: false, reason: 'Daily API-call limit reached' });
    await expect(svc.checkGbpRank('t-1', 'biz-1', { term: 'pet grooming', name: 'Pet Grooming & Bathing Delhi' })).rejects.toThrow(
      'Daily API-call limit reached',
    );
    expect(checkAt).not.toHaveBeenCalled();
  });

  it('throws NotFoundException for a foreign/unknown business', async () => {
    const { svc } = serviceWith({ business: null });
    await expect(svc.checkGbpRank('t-1', 'biz-1', { term: 'x' })).rejects.toThrow('Business not found');
  });

  it('prefers a pasted Maps link name+center over business defaults', async () => {
    const seen: any[] = [];
    const checkAt = jest.fn(async (_k: string, _p: any, o: any) => {
      seen.push(o);
      return { position: 1, notFound: false, provider: 'serper_local' };
    });
    const { svc } = serviceWith({ business: biz, serperLocalCheckAt: checkAt, serperLocalConfigured: true });
    const r = await svc.checkGbpRank('t-1', 'biz-1', {
      term: 'pet shop',
      name: 'From Link',
      url: 'https://www.google.com/maps/place/Some+Place/@10.5,77.1,17z',
    });
    expect(r.placeName).toBe('From Link');
    expect(r.center).toEqual({ latitude: 10.5, longitude: 77.1 });
    expect(seen[0].targetName).toBe('From Link');
  });
});
