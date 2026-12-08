import { CitationsService } from '../src/citations/citations.service';
import { GatedCitationSource } from '../src/citations/gated-citation-source';
import { CITATION_DIRECTORIES } from '@walkin/shared';

// §5.4 honesty (mocked, no live directories): the matching engine only ever
// scores OBSERVED rows; a GATED source produces no observations and no score.

const T = 'tenant1';
const B = 'business1';

const business = (over: any = {}) => ({
  id: B,
  name: 'Test Co',
  phone: '+91-11-12345678',
  address: '12 Main St',
  city: 'Gurgaon',
  state: 'Haryana',
  country: 'India',
  businessType: 'HYPER_LOCAL',
  ...over,
});

function makePrisma(rows: any[] = []) {
  const prisma: any = {
    client: {
      citation: {
        upsert: jest.fn().mockResolvedValue({}),
        findMany: jest.fn().mockResolvedValue(rows),
        update: jest.fn(async (a: any) => a.where.id),
        findFirst: jest.fn().mockResolvedValue(null),
      },
    },
  };
  return { prisma };
}

describe('CitationsService §5.4 honesty (no live directories)', () => {
  it('targets HYPER_LOCAL to India tier-1 only (deterministic, curated list)', () => {
    const s = new CitationsService(makePrisma().prisma, new GatedCitationSource());
    const t = s.targetDirectories('HYPER_LOCAL');
    expect(t.length).toBeGreaterThan(0);
    for (const d of t) {
      expect(d.region).toBe('IN');
      expect(d.tier).toBe(1);
      expect(CITATION_DIRECTORIES.some((c) => c.id === d.id)).toBe(true);
    }
  });

  it('ONLINE_ONLY has no physical citation targets', () => {
    const s = new CitationsService(makePrisma().prisma, new GatedCitationSource());
    expect(s.targetDirectories('ONLINE_ONLY')).toEqual([]);
  });

  it('expectedNap is read straight off the business record (no inference)', () => {
    const s = new CitationsService(makePrisma().prisma, new GatedCitationSource());
    const nap = s.expectedNapFor(business());
    expect(nap.name).toBe('Test Co');
    expect(nap.phone).toBe('+91-11-12345678');
    expect(nap.address).toContain('12 Main St, Gurgaon, Haryana');
  });

  it('GATED audit: no observations → consistencyScore is null, not fabricated', async () => {
    const { prisma } = makePrisma([
      { id: 'c1', directoryId: 'justdial', directoryName: 'Justdial', tier: 1, status: 'PLANNED', expectedNap: { name: 'Test Co' }, observedNap: null, observedSource: null, observedAt: null },
      { id: 'c2', directoryId: 'sulekha', directoryName: 'Sulekha', tier: 1, status: 'PLANNED', expectedNap: { name: 'Test Co' }, observedNap: null, observedSource: null, observedAt: null },
    ]);
    const s = new CitationsService(prisma, new GatedCitationSource());
    const audit = await s.audit(T, business());
    expect(audit.gated).toBe(true);
    expect(audit.consistencyScore).toBeNull();
    expect(audit.observed).toBe(0);
    expect(audit.rows.every((r) => r.status === 'PLANNED')).toBe(true);
    // No row was ever marked observed from a baseline alone.
    expect(prisma.client.citation.update).not.toHaveBeenCalled();
  });

  it('owner-confirmed observations DO drive the consistency score', async () => {
    // justdial matches, sulekha has a phone mismatch, bing not listed → 1/3 = 33.
    // The expected address is the full NAP (address+city+state) recomputed by
    // audit(), so the observed NAPs must carry that full address to match.
    const fullAddr = '12 Main St, Gurgaon, Haryana';
    const { prisma } = makePrisma([
      { id: 'c1', directoryId: 'justdial', directoryName: 'Justdial', tier: 1, status: 'LISTED', expectedNap: { name: 'Test Co', phone: '+91-11-12345678', address: fullAddr }, observedNap: { name: 'Test Co', phone: '+91-11-12345678', address: fullAddr }, observedSource: 'owner', observedAt: new Date() },
      { id: 'c2', directoryId: 'sulekha', directoryName: 'Sulekha', tier: 1, status: 'MISMATCH', expectedNap: { name: 'Test Co', phone: '+91-11-12345678', address: fullAddr }, observedNap: { name: 'Test Co', phone: '+91-99-0000', address: fullAddr }, observedSource: 'owner', observedAt: new Date() },
      { id: 'c3', directoryId: 'bing', directoryName: 'Bing Places', tier: 1, status: 'NOT_LISTED', expectedNap: { name: 'Test Co', address: fullAddr }, observedNap: null, observedSource: 'owner', observedAt: new Date() },
    ]);
    const s = new CitationsService(prisma, new GatedCitationSource());
    const audit = await s.audit(T, business());
    expect(audit.observed).toBe(3);
    expect(audit.listed).toBe(1);
    expect(audit.mismatch).toBe(1);
    expect(audit.notListed).toBe(1);
    expect(audit.consistencyScore).toBe(33);
    const sulekha = audit.rows.find((r) => r.directoryId === 'sulekha');
    expect(sulekha?.mismatches).toEqual(['phone']);
  });

  it('diff normalizes phones (digits only, case-insensitive)', () => {
    const s = new CitationsService(makePrisma().prisma, new GatedCitationSource());
    const diff = (s as any).diff.bind(s);
    expect(diff({ phone: '+91-11-12345678' }, { phone: '911112345678' })).toEqual([]);
    expect(diff({ phone: '+91-11-12345678' }, { phone: '+91-11-0000000' })).toEqual(['phone']);
    expect(diff({ name: 'Test Co', address: '12 Main St, Gurgaon' }, { name: 'test co', address: '12 Main St, Gurgaon' })).toEqual([]);
  });

  it('confirmListing: a foreign/absent business row returns ok:false, nothing written', async () => {
    const { prisma } = makePrisma([]);
    prisma.client.citation.findFirst.mockResolvedValue(null);
    const s = new CitationsService(prisma, new GatedCitationSource());
    const r = await s.confirmListing(T, B, 'justdial', { found: false });
    expect(r.ok).toBe(false);
  });

  it('ensureBaselines is idempotent (upsert, never duplicates; baseline stays PLANNED)', async () => {
    const { prisma } = makePrisma([]);
    const s = new CitationsService(prisma, new GatedCitationSource());
    const n = await s.ensureBaselines(T, business());
    expect(n).toBeGreaterThan(0);
    expect(prisma.client.citation.upsert).toHaveBeenCalledTimes(n);
    const last = prisma.client.citation.upsert.mock.calls[0][0];
    expect(last.create.status).toBe('PLANNED');
  });

  it('status: returns all rows with summary counts and score over observed rows', async () => {
    const fullAddr = '12 Main St, Gurgaon, Haryana';
    const { prisma } = makePrisma([
      { id: 'c1', directoryId: 'justdial', directoryName: 'Justdial', tier: 1, status: 'LISTED', region: 'IN', expectedNap: { name: 'Test Co', address: fullAddr }, observedNap: { name: 'Test Co', address: fullAddr }, observedSource: 'owner', observedAt: new Date() },
      { id: 'c2', directoryId: 'sulekha', directoryName: 'Sulekha', tier: 1, status: 'NOT_LISTED', region: 'IN', expectedNap: { name: 'Test Co', address: fullAddr }, observedNap: null, observedSource: null, observedAt: new Date() },
      { id: 'c3', directoryId: 'bing', directoryName: 'Bing Places', tier: 1, status: 'PLANNED', region: 'GLOBAL', expectedNap: { name: 'Test Co', address: fullAddr }, observedNap: null, observedSource: null, observedAt: null },
    ]);
    const s = new CitationsService(prisma, new GatedCitationSource());
    const result = await s.status(T, B);
    expect(result.businessId).toBe(B);
    expect(result.total).toBe(3);
    expect(result.listed).toBe(1);
    expect(result.missing).toBe(2); // NOT_LISTED + PLANNED
    expect(result.inconsistent).toBe(0);
    expect(result.consistencyScore).toBe(50); // 1 listed / 2 observed (NOT_LISTED counts as observed)
    expect(result.rows).toHaveLength(3);
    expect(result.rows[0].url).toContain('justdial.com');
    expect(result.rows[2].url).toContain('bingplaces.com');
  });

  it('build: re-seeds baselines and returns the targeted count', async () => {
    const { prisma } = makePrisma([]);
    const s = new CitationsService(prisma, new GatedCitationSource());
    const result = await s.build(T, business());
    expect(result.businessId).toBe(B);
    expect(result.targeted).toBeGreaterThan(0);
    expect(prisma.client.citation.upsert).toHaveBeenCalled();
  });
});
