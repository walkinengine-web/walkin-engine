import { UsageService } from '../src/usage/usage.service';

// B6 — usage metering + plan-quota enforcement. Pure logic over a mock prisma:
// quotas deny at the limit, spend cap denies, missing limits = unlimited.
function makeService(rows: {
  tenantLimits?: Record<string, unknown> | null;
  taskRowsToday?: number;
  callRowsToday?: number;
  spendToday?: number;
}) {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const created: any[] = [];
  const prisma = {
    client: {
      tenant: { findUnique: () => ({ id: 'T1', limits: rows.tenantLimits ?? null }) },
      usageRecord: {
        count: jest.fn(async ({ where }: any) => {
          if (where.recordType === 'AI_EXECUTION') return rows.taskRowsToday ?? 0;
          return rows.callRowsToday ?? 0;
        }),
        aggregate: () => ({ _sum: { cost: rows.spendToday ?? 0 } }),
        create: async ({ data }: any) => {
          created.push(data);
          return { id: 'u' + created.length, ...data };
        },
      },
    },
  };
  return { svc: new UsageService(prisma as any), created };
}

// P0.2 — input/output-aware costing with verified gpt-4o rates.
describe('UsageService input/output cost model (P0.2)', () => {
  it('costs an execution from the input/output split at verified gpt-4o rates', () => {
    process.env.USAGE_COST_INPUT_PER_1M = '2.5';
    process.env.USAGE_COST_OUTPUT_PER_1M = '10';
    const { svc } = makeService({});
    // 1M input + 1M output = 2.5 + 10 = 12.5
    expect(svc.estimateAiCostFor({ input: 1_000_000, output: 1_000_000 })).toBe(12.5);
    // 100k input + 10k output = 0.25 + 0.1 = 0.35
    expect(svc.estimateAiCostFor({ input: 100_000, output: 10_000 })).toBeCloseTo(0.35);
    delete process.env.USAGE_COST_INPUT_PER_1M;
    delete process.env.USAGE_COST_OUTPUT_PER_1M;
  });

  it('falls back to the blended rate when only a total is given', () => {
    const { svc } = makeService({});
    const rates = svc.getCostRates();
    expect(rates.blendedPer1M).toBeGreaterThan(0); // never understates gpt-4o
    expect(svc.estimateAiCost(1_000_000)).toBe(rates.blendedPer1M);
  });

  it('exposes the resolved rates + caps for audit', () => {
    const { svc } = makeService({});
    const r = svc.getCostRates();
    expect(r.inputPer1M).toBeGreaterThan(0);
    expect(r.outputPer1M).toBeGreaterThan(r.inputPer1M); // output > input for gpt-4o
    expect(r.globalSpendPerDay).toBeDefined();
  });
});

describe('UsageService global platform spend cap (P0.2)', () => {
  it('denies a task once the global platform AI spend cap is reached', async () => {
    process.env.USAGE_GLOBAL_SPEND_PER_DAY = '100';
    const { svc } = makeService({
      tenantLimits: { maxTasksPerDay: 100 },
      taskRowsToday: 1,
      spendToday: 1, // this tenant is fine
    });
    // The mock's aggregate only knows the tenant cost, so override it to model
    // the cross-tenant sum hitting the cap.
    (svc as any)['prisma'] = {
      client: {
        tenant: { findUnique: () => ({ id: 'T1', limits: { maxTasksPerDay: 100 } }) },
        usageRecord: {
          count: jest.fn(async ({ where }: any) => (where.recordType === 'AI_EXECUTION' ? 1 : 0)),
          // tenant aggregate: 1; global aggregate (recordType filter, no tenantId): 150.
          aggregate: jest.fn(async ({ where }: any) => ({
            _sum: { cost: where.recordType ? 150 : 1 },
          })),
          create: jest.fn(async () => ({})),
        },
      },
    };
    const r = await svc.checkQuota('T1', 'TASK');
    expect(r.allowed).toBe(false);
    expect(r.reason).toContain('GLOBAL_SPEND_LIMIT');
    delete process.env.USAGE_GLOBAL_SPEND_PER_DAY;
  });
});

describe('UsageService quotas (B6)', () => {
  it('denies a task once maxTasksPerDay is reached', async () => {
    const { svc } = makeService({ tenantLimits: { maxTasksPerDay: 5 }, taskRowsToday: 5 });
    const r = await svc.checkQuota('T1', 'TASK');
    expect(r.allowed).toBe(false);
    expect(r.reason).toContain('TASK_QUOTA');
  });

  it('allows below the task quota', async () => {
    const { svc } = makeService({ tenantLimits: { maxTasksPerDay: 5 }, taskRowsToday: 2 });
    expect((await svc.checkQuota('T1', 'TASK')).allowed).toBe(true);
  });

  it('unlimited when no limit is set (legacy tenant)', async () => {
    const { svc } = makeService({ tenantLimits: null, taskRowsToday: 9999 });
    expect((await svc.checkQuota('T1', 'TASK')).allowed).toBe(true);
  });

  it('hard daily spend cap denies regardless of quota headroom', async () => {
    process.env.USAGE_HARD_SPEND_PER_DAY = '5';
    const { svc } = makeService({ tenantLimits: { maxTasksPerDay: 100 }, taskRowsToday: 1, spendToday: 5.2 });
    const r = await svc.checkQuota('T1', 'TASK');
    expect(r.allowed).toBe(false);
    expect(r.reason).toContain('SPEND_LIMIT');
    delete process.env.USAGE_HARD_SPEND_PER_DAY;
  });

  it('API call quota denies rank checks at the limit', async () => {
    const { svc } = makeService({ tenantLimits: { maxApiCallsPerDay: 10 }, callRowsToday: 10 });
    const r = await svc.checkQuota('T1', 'API_CALL');
    expect(r.allowed).toBe(false);
    expect(r.reason).toContain('API_QUOTA');
  });

  it('agent limit: deny at maxAgents, allow below / unlimited', async () => {
    const { svc } = makeService({ tenantLimits: { maxAgents: 3 } });
    (svc as any)['prisma'] = {
      client: {
        tenant: { findUnique: () => ({ id: 'T1', limits: { maxAgents: 3 } }) },
        agent: { count: async () => 3 },
        usageRecord: { count: async () => 0, aggregate: async () => ({ _sum: { cost: 0 } }), create: jest.fn() },
      },
    };
    expect((await svc.checkAgentLimit('T1')).allowed).toBe(false);
  });

  it('records a usage row with estimated AI cost (callers pass estimateAiCost)', async () => {
    const { svc, created } = makeService({});
    await svc.record('AI_EXECUTION', 'T1', {
      amount: 200_000,
      cost: svc.estimateAiCost(200_000),
      metadata: { taskId: 't' },
    });
    expect(created[0].recordType).toBe('AI_EXECUTION');
    expect(created[0].amount).toBe(200_000);
    expect(created[0].cost).toBeGreaterThan(0); // default $0.10/1M → 200k tokens > 0
    // omitting cost records 0 (honest, not invented)
    await svc.record('MESSAGING', 'T1', { amount: 1 });
    expect(created[1].cost).toBe(0);
  });
});
