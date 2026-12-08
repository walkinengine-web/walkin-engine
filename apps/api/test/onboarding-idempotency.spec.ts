import { OnboardingService } from '../src/onboarding/onboarding.service';
import { CredentialCipher } from '../src/common/crypto/credential-cipher.service';

/**
 * Onboarding must be idempotent: re-running for an email that already has a
 * tenant must NOT duplicate the business / agents / subscription. This suite
 * drives a stateful mock DB through "fresh" and "re-run" and asserts which
 * creates actually fired.
 */
function makeFixture(existingUser: any = null, tenantPlan: string = 'FREE_TRIAL') {
  const calls = {
    tenantCreate: 0,
    userCreate: 0,
    businessCreate: 0,
    agentCreate: 0,
    agentToolCreate: 0,
    departmentCreate: 0,
    subscriptionCreate: 0,
    tenantUpdate: 0,
  };
  // Captured payloads so we can assert WHAT was written (limits, sub status).
  const captured = { tenantCreate: null as any, tenantUpdate: null as any, subscriptionCreate: null as any };

  const prisma: any = {
    client: {
      user: {
        findUnique: jest.fn(async () => existingUser),
        create: jest.fn(async () => { calls.userCreate++; return { id: 'u1' }; }),
      },
      tenant: {
        findUnique: jest.fn(async ({ where }: any) => {
          // Slug lookup (fresh path) → free. Id lookup (existing path) → the row.
          if (where.id === 't1') return { id: 't1', plan: tenantPlan, limits: { maxAgents: 5 } };
          return null;
        }),
        create: jest.fn(async (q: any) => { calls.tenantCreate++; captured.tenantCreate = q; return { id: 't1' }; }),
        update: jest.fn(async (q: any) => { calls.tenantUpdate++; captured.tenantUpdate = q; return {}; }),
      },
      tenantMember: { create: jest.fn(async () => ({ id: 'm1' })) },
      business: {
        findFirst: jest.fn(async () => (existingUser ? { id: 'biz1', name: 'Dream Tails' } : null)),
        create: jest.fn(async () => { calls.businessCreate++; return { id: 'biz1', name: 'Dream Tails' }; }),
        update: jest.fn(async () => ({ id: 'biz1' })),
      },
      location: { count: jest.fn(async () => 0) },
      department: {
        findMany: jest.fn(async () => (existingUser ? [{ code: 'REPUTATION', id: 'd1' }] : [])),
        create: jest.fn(async () => { calls.departmentCreate++; return { id: 'd' + calls.departmentCreate }; }),
      },
      agent: {
        count: jest.fn(async () => (existingUser ? 36 : 0)),
        create: jest.fn(async () => { calls.agentCreate++; return { id: 'a' + calls.agentCreate }; }),
      },
      agentTool: { create: jest.fn(async () => { calls.agentToolCreate++; return {}; }) },
      event: {
        findFirst: jest.fn(async () => null),
        create: jest.fn(async () => ({ id: 'ev1' })),
      },
      subscription: {
        findFirst: jest.fn(async () => (existingUser ? { id: 'sub1' } : null)),
        create: jest.fn(async (q: any) => { calls.subscriptionCreate++; captured.subscriptionCreate = q; return { id: 'sub1' }; }),
      },
    },
  };

  const consent = {
    grant: jest.fn(async () => ({ id: 'consent-1' })),
    update: jest.fn(async () => ({})),
  };
  const memory: any = { record: jest.fn(async () => ({})), retrieveForAgent: jest.fn(async () => ({ block: '', facts: [], count: 0 })) };
  // 7-arg ctor: prisma, autopilot, consent, cipher, memory, gbpPlan, taskQueue.
  // The idempotency tests only exercise onboardTenant, so the plan/queue deps
  // are inert stubs.
  const gbpPlan: any = { ensurePlan: jest.fn(async () => null), getPlan: jest.fn(async () => null) };
  const taskQueue: any = { add: jest.fn(async () => ({ id: 'q1' })) };
  const svc = new OnboardingService(prisma, {} as any, consent as any, new CredentialCipher(), memory, gbpPlan, taskQueue);
  // Bypass the real bcrypt import — onboarding idempotency is not about hashing.
  svc['hashPassword'] = async () => 'hashed';

  return { svc, calls, consent, captured, memory };
}

const input = (extra: Partial<{ plan?: string; phone?: string; website?: string }> = {}) => ({
  name: 'Walk In',
  email: 'owner@example.com',
  password: 'secret',
  businessName: 'Dream Tails',
  industry: 'Pet Grooming',
  ...extra,
});

describe('OnboardingService.onboardTenant', () => {
  test('fresh run creates tenant, user, business, agents, and a subscription exactly once', async () => {
    const { svc, calls } = makeFixture(null);
    const res = await svc.onboardTenant(input());

    expect(res.success).toBe(true);
    expect(calls.tenantCreate).toBe(1);
    expect(calls.userCreate).toBe(1);
    expect(calls.businessCreate).toBe(1);
    expect(calls.agentCreate).toBe(36); // the 36 AGENT_DEFINITIONS (27 + 4 §3 agents + 5 review-growth agents), seeded once
    expect(calls.subscriptionCreate).toBe(1);
    // 36 agents are the honest, real count — never a fabricated figure.
    expect(res.data.agentCount).toBe(36);
  });

  test('re-run for an existing user does NOT duplicate business / agents / subscription', async () => {
    const existingUser = { id: 'u1', email: 'owner@example.com', tenantId: 't1' };
    const { svc, calls } = makeFixture(existingUser);
    const res = await svc.onboardTenant(input());

    expect(res.success).toBe(true);
    // Nothing new is created: business already there, agents already seeded, sub exists.
    expect(calls.businessCreate).toBe(0);
    expect(calls.agentCreate).toBe(0);
    expect(calls.agentToolCreate).toBe(0);
    expect(calls.subscriptionCreate).toBe(0);
    expect(calls.tenantCreate).toBe(0);
    // The count reflects the existing agents, not a re-seed.
    expect(res.data.agentCount).toBe(36);
  });

  test('P0.1: existing user selecting a PAID plan grants NO paid entitlements', async () => {
    const existingUser = { id: 'u1', email: 'owner@example.com', tenantId: 't1' };
    const { svc, calls, captured } = makeFixture(existingUser);
    await svc.onboardTenant(input({ plan: 'GROWTH' }));

    // Paid selection must NOT push paid limits onto the tenant row.
    expect(calls.tenantUpdate).toBe(0);
    // Still no row duplication on re-run.
    expect(calls.businessCreate).toBe(0);
    expect(calls.agentCreate).toBe(0);
    expect(captured.tenantUpdate ?? null).toBeNull();
  });

  test('existing user selecting FREE_TRIAL reconciles free-tier limits once', async () => {
    const existingUser = { id: 'u1', email: 'owner@example.com', tenantId: 't1' };
    // The fixture tenant row is FREE_TRIAL, so a FREE_TRIAL selection is a no-op
    // on limits (plan already free). Use a tenant row on a paid plan to see a
    // real reconcile: drop to FREE_TRIAL grants free limits.
    const { svc, calls, captured } = makeFixture(existingUser, 'SCALE');
    await svc.onboardTenant(input({ plan: 'FREE_TRIAL' }));

    // Downgrade paid→free: free-tier limits are written (they were withheld).
    expect(calls.tenantUpdate).toBe(1);
    expect(captured.tenantUpdate.data.limits.maxAgents).toBe(5); // FREE_TRIAL cap
  });

  test('P0.1: fresh onboarding selecting a PAID plan stores free-tier limits + a PENDING subscription', async () => {
    const { svc, calls, captured } = makeFixture(null);
    await svc.onboardTenant(input({ plan: 'SCALE' }));

    // Paid selection → tenant keeps FREE_TRIAL limits, not SCALE's.
    expect(captured.tenantCreate.data.limits.maxAgents).toBe(5);
    expect(captured.tenantCreate.data.limits.maxTasksPerDay).toBe(50);
    // The subscription is created but PENDING (no activation, no paid grant).
    expect(calls.subscriptionCreate).toBe(1);
    expect(captured.subscriptionCreate.data.status).toBe('PENDING');
    expect(captured.subscriptionCreate.data.planId).toBe('SCALE');
    expect(captured.subscriptionCreate.data.metadata.awaitingPayment).toBe(true);
    // No trial window on a pending paid order.
    expect(captured.subscriptionCreate.data.trialStart).toBeNull();
    expect(captured.subscriptionCreate.data.trialEnd).toBeNull();
  });

  test('fresh onboarding selecting FREE_TRIAL starts TRIALING with a 7-day window', async () => {
    const { svc, captured } = makeFixture(null);
    await svc.onboardTenant(input({ plan: 'FREE_TRIAL' }));
    expect(captured.subscriptionCreate.data.status).toBe('TRIALING');
    expect(captured.subscriptionCreate.data.trialStart).not.toBeNull();
    expect(captured.subscriptionCreate.data.trialEnd).not.toBeNull();
    expect(captured.subscriptionCreate.data.metadata.awaitingPayment).toBeUndefined();
  });

  test('an existing user with no tenant is a hard conflict (never silently creates a second tenant)', async () => {
    const { svc } = makeFixture({ id: 'u1', email: 'owner@example.com', tenantId: null });
    await expect(svc.onboardTenant(input())).rejects.toThrow('User exists without a tenant');
  });

  test('P1.7: onboarding seeds customer-provided business facts into tenant-scoped memory', async () => {
    const { svc, memory } = makeFixture(null);
    await svc.onboardTenant(input({ phone: '+91-999', website: 'https://dreamtails.example' }));
    await new Promise((r) => setTimeout(r, 0)); // memory write is fire-and-forget
    const recorded = memory.record.mock.calls.map((c: any[]) => c[0]);
    const keys = recorded.map((r: any) => `${r.category}.${r.key}`).sort();
    expect(keys).toEqual([
      'contact.email',
      'contact.phone',
      'contact.website',
      'identity.businessName',
      'identity.industry',
    ]);
    // Every seeded fact is customer-provided (the honest tier).
    for (const r of recorded) {
      expect(r.source).toBe('CUSTOMER_PROVIDED');
      expect(r.tenantId).toBe('t1');
      expect(r.businessId).toBe('biz1');
    }
  });
});
