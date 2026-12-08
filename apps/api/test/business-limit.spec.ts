import { BusinessesService } from '../src/businesses/businesses.service';

// Plan entitlement: createBusiness must deny a new business when the tenant's
// maxBusinesses limit is reached. Locks the deny (and the unlimited fallback).
function makeService({
  businessCount = 0,
  existingBySlug = null,
  tenantLimits,
}: {
  businessCount?: number;
  existingBySlug?: any;
  tenantLimits?: Record<string, unknown>;
} = {}) {
  const prisma = {
    client: {
      business: {
        findFirst: () => existingBySlug,
        count: () => businessCount,
        create: (args: any) => ({ id: 'new', ...args.data }),
      },
      tenant: { findUnique: () => ({ id: 't1', limits: tenantLimits }) },
    },
  };
  return new BusinessesService(prisma as any);
}

const dto = {
  name: 'New Biz',
  slug: 'new-biz',
  industry: 'Retail',
  phone: '+1',
  country: 'US',
} as any;

describe('createBusiness plan entitlement (maxBusinesses)', () => {
  it('blocks the (max+1)th business when a limit is set', async () => {
    const svc = makeService({ businessCount: 3, tenantLimits: { maxBusinesses: 3 } });
    await expect(svc.createBusiness('t1', dto)).rejects.toThrow('Business limit reached');
  });

  it('allows when below the limit', async () => {
    const svc = makeService({ businessCount: 1, tenantLimits: { maxBusinesses: 3 } });
    await expect(svc.createBusiness('t1', dto)).resolves.toBeDefined();
  });

  it('treats a missing/zero limit as unlimited (legacy tenants)', async () => {
    const svc = makeService({ businessCount: 99, tenantLimits: {} });
    await expect(svc.createBusiness('t1', dto)).resolves.toBeDefined();
  });
});
