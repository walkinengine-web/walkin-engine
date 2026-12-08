import { OrchestratorService } from '../src/orchestrator/orchestrator.service';

// P1.5 — real three-level delegation: Chief (WALKIN_AI, depth 0) → Department
// Coordinator (a *_LEAD, depth 1) → Specialist (depth 2). Hand-built mocks —
// no @nestjs/testing. The service touches prisma.client.{task,agent} and
// autopilot + taskQueue.
function makeService() {
  const state = {
    originTask: null as any,
    originAgent: null as { id: string; code: string; department?: { code: string } | null } | null,
    alreadyDispatched: 0,
    agents: [] as Array<Record<string, unknown>>,
    children: [] as Array<any>,
    created: [] as Array<any>,
  };

  const prisma: any = {
    client: {
      task: {
        findFirst: jest.fn(async ({ where }: any) => {
          if (where.id === 'collect-origin') return state.originTask;
          return state.originTask;
        }),
        findMany: jest.fn(async ({ where }: any) =>
          where.parentTaskId ? state.children.filter((c: any) => c.parentTaskId === where.parentTaskId) : [],
        ),
        count: jest.fn(async () => state.alreadyDispatched),
        create: jest.fn(async (args: any) => {
          const row = { id: `worker-${state.created.length + 1}`, ...args.data };
          state.created.push(args.data);
          state.children.push(row);
          return row;
        }),
      },
      agent: {
        findMany: jest.fn(async () => state.agents),
        findFirst: jest.fn(async ({ where }: any) =>
          state.originAgent && where.id === state.originAgent.id
            ? { code: state.originAgent.code, department: state.originAgent.department ?? null }
            : null,
        ),
      },
    },
  };
  const autopilot: any = { isPlanActive: jest.fn(async () => true) };
  const taskQueue: any = { add: jest.fn(async () => {}) };

  const svc = new OrchestratorService(prisma, autopilot, taskQueue);
  return { svc, state, taskQueue, autopilot };
}

// A CHIEF context: origin task belongs to WALKIN_AI at depth 0.
function asChief(state: any, extraInput: Record<string, unknown> = {}) {
  state.originAgent = { id: 'chief', code: 'WALKIN_AI', department: null };
  state.originTask = { id: 'origin', agentId: 'chief', input: { orchestratorDepth: 0, ...extraInput } };
}
// A COORDINATOR context: origin task belongs to a *_LEAD at depth 1, in a dept.
function asCoordinator(state: any, leadCode: string, deptCode: string) {
  state.originAgent = { id: 'coord', code: leadCode, department: { code: deptCode } };
  state.originTask = { id: 'origin', agentId: 'coord', input: { orchestratorDepth: 1 } };
}
// A SPECIALIST context: origin task belongs to a non-lead agent at depth 2.
function asSpecialist(state: any, code: string) {
  state.originAgent = { id: 'spec', code, department: { code: 'SEO' } };
  state.originTask = { id: 'origin', agentId: 'spec', input: { orchestratorDepth: 2 } };
}

const SEO_SPECIALISTS = [
  { id: 's1', code: 'LOCAL_SEO', name: 'Local SEO', businessId: 'b1', departmentId: 'd1', isActive: true },
  { id: 's2', code: 'WEBSITE_SEO', name: 'Website SEO', businessId: 'b1', departmentId: 'd1', isActive: true },
  { id: 's3', code: 'REVIEW_MANAGEMENT', name: 'Reviews', businessId: 'b1', departmentId: 'd2', isActive: true },
];

describe('OrchestratorService.dispatch (role-gated, bounded)', () => {
  test('rejects the chief delegating to itself', async () => {
    const { svc, state } = makeService();
    asChief(state);
    const r = await svc.dispatch({ tenantId: 't1', taskId: 'origin', task: 'x', agentCodes: ['WALKIN_AI'] });
    expect(r.success).toBe(false);
    expect(r.note).toMatch(/cannot delegate to itself/i);
  });

  test('rejects more than the per-call cap (5 codes)', async () => {
    const { svc, state } = makeService();
    asChief(state);
    const codes = ['SEO_LEAD', 'KEYWORD_RESEARCH', 'LOCAL_SEO', 'BUSINESS_AUDIT', 'MARKET_RESEARCH', 'COMPETITOR_INTEL'];
    const r = await svc.dispatch({ tenantId: 't1', taskId: 'origin', task: 'x', agentCodes: codes });
    expect(r.success).toBe(false);
    expect(r.note).toMatch(/at most 5/i);
  });

  test('rejects unknown agent codes only', async () => {
    const { svc, state } = makeService();
    asChief(state);
    const r = await svc.dispatch({ tenantId: 't1', taskId: 'origin', task: 'x', agentCodes: ['NOT_A_REAL_AGENT'] });
    expect(r.success).toBe(false);
    expect(r.note).toMatch(/Unknown agent code/i);
  });

  test('a specialist (depth 2, non-lead) CANNOT delegate', async () => {
    const { svc, state } = makeService();
    asSpecialist(state, 'KEYWORD_RESEARCH');
    state.agents = SEO_SPECIALISTS;
    const r = await svc.dispatch({ tenantId: 't1', taskId: 'origin', task: 'x', agentCodes: ['LOCAL_SEO'] });
    expect(r.success).toBe(false);
    expect(r.note).toMatch(/depth limit reached/i);
  });

  test('a chief (depth 0) can delegate to coordinators AND specialists', async () => {
    const { svc, state, taskQueue } = makeService();
    asChief(state);
    state.agents = [
      { id: 'a1', code: 'SEO_LEAD', name: 'SEO Lead', businessId: 'b1', departmentId: 'd1', isActive: true },
      { id: 'a2', code: 'KEYWORD_RESEARCH', name: 'KW', businessId: 'b1', departmentId: 'd1', isActive: true },
    ];
    const r: any = await svc.dispatch({
      tenantId: 't1',
      businessId: 'b1',
      taskId: 'origin',
      task: 'research keywords',
      agentCodes: ['SEO_LEAD', 'KEYWORD_RESEARCH'],
    });
    expect(r.success).toBe(true);
    expect(r.delegatedBy).toBe('WALKIN_AI');
    expect(r.dispatched).toBe(2);
    expect(taskQueue.add).toHaveBeenCalledTimes(2);
    for (const created of state.created) {
      expect(created.input.orchestratorDepth).toBe(1); // chief → depth 1
      expect(created.parentTaskId).toBe('origin');
      expect(created.type).toBe('orchestrated');
      expect(created.input.delegatedBy).toBe('WALKIN_AI');
    }
  });

  test('a coordinator (depth 1) can delegate to its own department specialists at depth 2', async () => {
    const { svc, state, taskQueue } = makeService();
    asCoordinator(state, 'SEO_LEAD', 'SEO');
    state.agents = SEO_SPECIALISTS;
    const r: any = await svc.dispatch({
      tenantId: 't1',
      businessId: 'b1',
      taskId: 'origin',
      task: 'optimize local SEO',
      agentCodes: ['LOCAL_SEO', 'WEBSITE_SEO'],
    });
    expect(r.success).toBe(true);
    expect(r.delegatedBy).toBe('SEO_LEAD');
    expect(r.dispatched).toBe(2);
    for (const created of state.created) {
      expect(created.input.orchestratorDepth).toBe(2); // coordinator → depth 2
      expect(created.input.delegatedBy).toBe('SEO_LEAD');
      expect(created.parentTaskId).toBe('origin');
    }
    expect(taskQueue.add).toHaveBeenCalledTimes(2);
  });

  test('a coordinator CANNOT delegate outside its own department', async () => {
    const { svc, state } = makeService();
    asCoordinator(state, 'SEO_LEAD', 'SEO');
    // REVIEW_MANAGEMENT belongs to the REPUTATION dept, not SEO.
    state.agents = SEO_SPECIALISTS;
    const r: any = await svc.dispatch({
      tenantId: 't1',
      taskId: 'origin',
      task: 'x',
      agentCodes: ['REVIEW_MANAGEMENT'],
    });
    expect(r.success).toBe(false);
    expect(r.note).toMatch(/own department/i);
    expect(state.created).toHaveLength(0);
  });

  test('a coordinator skips out-of-department targets but dispatches in-department ones', async () => {
    const { svc, state } = makeService();
    asCoordinator(state, 'SEO_LEAD', 'SEO');
    state.agents = SEO_SPECIALISTS;
    const r: any = await svc.dispatch({
      tenantId: 't1',
      taskId: 'origin',
      task: 'x',
      agentCodes: ['LOCAL_SEO', 'REVIEW_MANAGEMENT'],
    });
    expect(r.success).toBe(true);
    expect(r.dispatched).toBe(1); // LOCAL_SEO in-dept
    const skipped = r.skipped.find((s: any) => s.agentCode === 'REVIEW_MANAGEMENT');
    expect(skipped).toBeDefined();
    expect(skipped.status).toBe('SKIPPED');
    expect(skipped.note).toMatch(/Outside coordinator/i);
  });

  test('enforces the per-run dispatch budget (crash-safe via alreadyDispatched count)', async () => {
    const { svc, state } = makeService();
    asChief(state, { orchestratorMaxDispatches: 1 });
    state.alreadyDispatched = 1;
    state.agents = [{ id: 'a1', code: 'SEO_LEAD', name: 'SEO Lead', businessId: 'b1', departmentId: 'd1', isActive: true }];
    const r = await svc.dispatch({ tenantId: 't1', taskId: 'origin', task: 'x', agentCodes: ['SEO_LEAD'] });
    expect(r.success).toBe(false);
    expect(r.note).toMatch(/budget exhausted/i);
  });

  test('blocks delegation when the plan is not active', async () => {
    const { svc, state, autopilot } = makeService();
    asChief(state);
    autopilot.isPlanActive.mockResolvedValue(false);
    state.agents = [{ id: 'a1', code: 'SEO_LEAD', name: 'SEO Lead', isActive: true }];
    const r = await svc.dispatch({ tenantId: 't1', taskId: 'origin', task: 'x', agentCodes: ['SEO_LEAD'] });
    expect(r.success).toBe(false);
    expect(r.note).toMatch(/plan is not active/i);
  });

  test('skips inactive agents instead of failing the whole call', async () => {
    const { svc, state } = makeService();
    asChief(state);
    state.agents = []; // nothing active → all requested codes skipped
    const r: any = await svc.dispatch({ tenantId: 't1', taskId: 'origin', task: 'x', agentCodes: ['SEO_LEAD'] });
    expect(r.success).toBe(true);
    expect(r.dispatched).toBe(0);
    expect(r.skipped[0].status).toBe('SKIPPED');
  });
});

describe('OrchestratorService.collectResults (honest result gathering)', () => {
  test('no dispatched workers → says so explicitly', async () => {
    const { svc, state } = makeService();
    asChief(state);
    state.originTask = { id: 'collect-origin', agentId: 'chief', input: { orchestratorDepth: 0 } };
    state.children = [];
    const r: any = await svc.collectResults({ tenantId: 't1', taskId: 'collect-origin' });
    expect(r.success).toBe(true);
    expect(r.total).toBe(0);
    expect(r.note).toMatch(/No orchestrated workers/i);
  });

  test('reports running work as running and failures with their real errors (no fabricated completion)', async () => {
    const { svc, state } = makeService();
    state.originTask = { id: 'collect-origin', agentId: 'chief', input: { orchestratorDepth: 0 } };
    state.children = [
      {
        parentTaskId: 'collect-origin',
        id: 'w1',
        status: 'COMPLETED',
        result: { success: true, data: 'did the SEO audit' },
        agent: { code: 'LOCAL_SEO', name: 'Local SEO' },
      },
      {
        parentTaskId: 'collect-origin',
        id: 'w2',
        status: 'FAILED',
        error: 'EXECUTION_ERROR: LLM rate limited',
        agent: { code: 'WEBSITE_SEO', name: 'Website SEO' },
      },
      {
        parentTaskId: 'collect-origin',
        id: 'w3',
        status: 'RUNNING',
        agent: { code: 'KEYWORD_RESEARCH', name: 'Keyword' },
      },
    ];
    const r: any = await svc.collectResults({ tenantId: 't1', taskId: 'collect-origin' });
    expect(r.total).toBe(3);
    expect(r.byStatus).toEqual({ COMPLETED: 1, FAILED: 1, RUNNING: 1 });
    expect(r.completed[0].agent).toBe('LOCAL_SEO');
    expect(JSON.stringify(r.completed[0].result)).toMatch(/did the SEO audit/);
    expect(r.failed[0]).toMatchObject({ task: 'w2', agent: 'WEBSITE_SEO', status: 'FAILED', error: expect.stringMatching(/rate limited/i) });
    expect(r.notFinished.map((n: any) => n.task)).toEqual(['w3']);
    expect(r.allFinished).toBe(false);
    expect(r.note).toMatch(/Do NOT claim/i);
  });

  test('allFinished true when nothing is still queued/running', async () => {
    const { svc, state } = makeService();
    state.originTask = { id: 'collect-origin', agentId: 'chief', input: { orchestratorDepth: 0 } };
    state.children = [
      { parentTaskId: 'collect-origin', id: 'w1', status: 'COMPLETED', result: 'done', agent: { code: 'LOCAL_SEO' } },
      { parentTaskId: 'collect-origin', id: 'w2', status: 'FAILED', error: 'boom', agent: { code: 'WEBSITE_SEO' } },
    ];
    const r: any = await svc.collectResults({ tenantId: 't1', taskId: 'collect-origin' });
    expect(r.allFinished).toBe(true);
    expect(r.note).toMatch(/All orchestrated workers have finished/i);
  });
});
