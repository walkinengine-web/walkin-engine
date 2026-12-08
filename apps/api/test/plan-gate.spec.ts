import { AutopilotService } from '../src/autopilot/autopilot.service';

function makeService(
  sub: Record<string, unknown> | null,
  tenant: Record<string, unknown> | null,
) {
  const prisma: any = {
    client: {
      subscription: { findUnique: jest.fn(async () => sub) },
      tenant: { findUnique: jest.fn(async () => tenant) },
    },
  };
  const svc = new AutopilotService(prisma, {} as any);
  return { svc };
}

const future = () => new Date(Date.now() + 86_400_000);
const past = () => new Date(Date.now() - 86_400_000);

describe('AutopilotService.isPlanActive (the gate every agent run obeys)', () => {
  test('no subscription + tenant TRIAL/ACTIVE → active', async () => {
    for (const status of ['TRIAL', 'ACTIVE']) {
      const { svc } = makeService(null, { id: 't', status });
      await expect(svc.isPlanActive('t')).resolves.toBe(true);
    }
  });

  test('no subscription + tenant SUSPENDED/NULL → inactive', async () => {
    const a = makeService(null, { id: 't', status: 'SUSPENDED' });
    await expect(a.svc.isPlanActive('t')).resolves.toBe(false);
    const b = makeService(null, null);
    await expect(b.svc.isPlanActive('t')).resolves.toBe(false);
  });

  test('ACTIVE subscription with a future period end → active; past end → inactive', async () => {
    const ok = makeService({ status: 'ACTIVE', currentPeriodEnd: future() }, null);
    await expect(ok.svc.isPlanActive('t')).resolves.toBe(true);
    const bad = makeService({ status: 'ACTIVE', currentPeriodEnd: past() }, null);
    await expect(bad.svc.isPlanActive('t')).resolves.toBe(false);
  });

  test('ACTIVE with no period end = unlimited → active', async () => {
    const { svc } = makeService({ status: 'ACTIVE', currentPeriodEnd: null }, null);
    await expect(svc.isPlanActive('t')).resolves.toBe(true);
  });

  test('CANCELLED immediately → inactive even if the period would run later', async () => {
    const { svc } = makeService({ status: 'CANCELLED', cancelAtPeriodEnd: false, currentPeriodEnd: future() }, null);
    await expect(svc.isPlanActive('t')).resolves.toBe(false);
  });

  test('CANCELLED at period end → active until the period end passes', async () => {
    const a = makeService({ status: 'CANCELLED', cancelAtPeriodEnd: true, currentPeriodEnd: future() }, null);
    await expect(a.svc.isPlanActive('t')).resolves.toBe(true);
    const b = makeService({ status: 'CANCELLED', cancelAtPeriodEnd: true, currentPeriodEnd: past() }, null);
    await expect(b.svc.isPlanActive('t')).resolves.toBe(false);
  });
});
