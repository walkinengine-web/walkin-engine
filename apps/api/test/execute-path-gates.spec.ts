import { TasksService } from '../src/tasks/tasks.service';
import { AgentExecutorService } from '../src/executor/agent-executor.service';

// Regression for the validation sprint (FD-02/FD-03): POST /tasks/:id/execute
// used to run the LLM inline, skipping the plan gate, quota/spend cap and usage
// metering, and with an empty tool list. It must now go through the queue.
describe('POST /tasks/:id/execute goes through the gated queue processor', () => {
  const make = (task: Record<string, unknown> | null) => {
    const prisma: any = {
      client: {
        task: { findFirst: jest.fn(async () => task), update: jest.fn(async ({ data }) => ({ ...task, ...data })) },
        agentExecution: { create: jest.fn() },
      },
    };
    const queue: any = { add: jest.fn(async () => ({})) };
    return { svc: new TasksService(prisma, queue), prisma, queue };
  };

  test('enqueues execute-task (processor gates apply) and never executes inline', async () => {
    const { svc, prisma, queue } = make({ id: 't1', tenantId: 'ten', agentId: 'a1', businessId: 'b1', status: 'FAILED' });
    const res: any = await svc.executeTask('ten', 't1');
    expect(queue.add).toHaveBeenCalledWith('execute-task', { taskId: 't1', tenantId: 'ten', agentId: 'a1', businessId: 'b1' }, expect.any(Object));
    expect(prisma.client.agentExecution.create).not.toHaveBeenCalled();
    expect(res.data.status).toBe('QUEUED');
  });

  test('rejects a task that is already queued or running (no double run)', async () => {
    for (const status of ['QUEUED', 'RUNNING']) {
      const { svc, queue } = make({ id: 't1', tenantId: 'ten', agentId: 'a1', status });
      await expect(svc.executeTask('ten', 't1')).rejects.toThrow(/already/);
      expect(queue.add).not.toHaveBeenCalled();
    }
  });

  test('another tenant\'s task is not found', async () => {
    const { svc } = make(null);
    await expect(svc.executeTask('other', 't1')).rejects.toThrow('Task not found');
  });
});

describe('AgentExecutorService passes registry tools to the LLM', () => {
  test('caller-supplied empty tool list is replaced by the registry grants', async () => {
    const tools = [{ name: 'web_search', description: 'd', parameters: {} }];
    const prisma: any = {
      client: {
        agent: { findFirst: jest.fn(async () => ({ id: 'a1', isActive: true })), update: jest.fn() },
        integration: { findMany: jest.fn(async () => []) },
      },
    };
    const llm: any = {
      executeAgentRun: jest.fn(async () => ({ success: true, output: 'x', toolResults: [], tokensUsed: 1, durationMs: 1 })),
      getProviderKind: () => 'openai',
      selectModel: () => 'gpt-4o',
    };
    const registry: any = { getToolsForAgent: jest.fn(async () => tools) };
    const memory: any = { retrieveForAgent: jest.fn(async () => ({ block: '', facts: [], count: 0 })) };
    const audit: any = { record: jest.fn(async () => undefined) };
    const ex = new AgentExecutorService(prisma, llm, registry, {} as any, memory, audit);
    await ex.executeAgent({ agentId: 'a1', agentCode: 'ANALYTICS', taskId: 't', input: {}, tenantId: 'ten', conversationHistory: [], availableTools: [], availableIntegrations: [] } as any);
    expect(llm.executeAgentRun.mock.calls[0][0].availableTools).toEqual(tools);
    expect(ex.describeModel('ANALYTICS')).toEqual({ provider: 'OPENAI', model: 'gpt-4o' });
  });
});

describe('ToolExecutor: a granted tool with no handler fails honestly (FD-05)', () => {
  test('update_business_info returns success:false when GBP is not connected and does NOT consume the approval', async () => {
    const { ToolExecutor } = await import('../src/tools/tool-executor.service');
    const policy: any = { buildSnapshot: jest.fn(async () => ({})), evaluate: jest.fn(() => ({ allowed: true, riskClass: 2 })) };
    const approvals: any = { consume: jest.fn(async () => undefined) };
    const cfg: any = { get: () => '' };
    const { CredentialCipher } = await import('../src/common/crypto/credential-cipher.service');
    const memory: any = { record: jest.fn(async () => undefined) };
    const webSearch: any = { search: jest.fn(async () => ({ query: 'x', provider: 'none', configured: false, status: 'GATED', results: [], notes: [], fetchedAt: new Date().toISOString() })) };
    const audit: any = { record: jest.fn(async () => undefined) };
    const ex = new ToolExecutor(cfg, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, policy, approvals, {} as any, {} as any, {} as any, new CredentialCipher(), memory, webSearch, audit, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any);
    const r = await ex.execute('update_business_info', { title: 'x' }, { tenantId: 't', agentId: 'a', businessId: 'b', integrations: [] });
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/google business profile not connected/i);
    expect(approvals.consume).not.toHaveBeenCalled();
  });
});

// §3 — the two new executor handlers that expose already-built capability:
// sync_reviews (REVIEW_SYNC) and citation_audit (CITATION_BUILDER).
describe('§3 agent tool handlers: sync_reviews + citation_audit', () => {
  // 22-arg positional ToolExecutor ctor (see tool-executor.service.ts):
  // [cfg, gbpReport, websiteAudit, localRank, orchestrator, crm, notif,
  //  policy, approvals, usage, llm, gbpReviews, cipher, memory, webSearch,
  //  audit, prisma, citations, reviewCampaigns, reviewInsights, reviewKeywords, reviewWriting]
  const makeExecutor = (over: { gbpReviews?: any; prisma?: any; citations?: any; reviewCampaigns?: any; reviewInsights?: any; reviewKeywords?: any; reviewWriting?: any }) => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { ToolExecutor } = require('../src/tools/tool-executor.service');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { CredentialCipher } = require('../src/common/crypto/credential-cipher.service');
    const policy: any = { buildSnapshot: jest.fn(async () => ({})), evaluate: jest.fn(() => ({ allowed: true, riskClass: 1 })) };
    const approvals: any = { consume: jest.fn(async () => undefined) };
    const memory: any = { record: jest.fn(async () => undefined) };
    const webSearch: any = { search: jest.fn(async () => ({ status: 'GATED', results: [] })) };
    const audit: any = { record: jest.fn(async () => undefined) };
    return new ToolExecutor(
      { get: () => '' }, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any,
      policy, approvals, {} as any, {} as any,
      over.gbpReviews ?? ({} as any),
      new CredentialCipher(), memory, webSearch, audit,
      over.prisma ?? ({} as any), over.citations ?? ({} as any),
      // Review Growth Engine ctor args (inert in these suites):
      over.reviewCampaigns ?? ({} as any), over.reviewInsights ?? ({} as any),
      over.reviewKeywords ?? ({} as any), over.reviewWriting ?? ({} as any),
    );
  };

  test('sync_reviews persists live reviews via the built service (local write, honest status)', async () => {
    const synced = { synced: 3, total: 3, note: 'Live reviews synced into the local review store.' };
    const gbpReviews: any = { syncReviews: jest.fn(async () => synced) };
    const ex = makeExecutor({ gbpReviews });
    const r: any = await ex.execute('sync_reviews', {}, { tenantId: 't', agentId: 'a', businessId: 'b', integrations: [] });
    expect(r.success).toBe(true);
    expect(r.output).toBe(synced);
    expect(gbpReviews.syncReviews).toHaveBeenCalledWith('t', 'b', {});
  });

  test('sync_reviews with no business context fails honestly (no fabricated sync)', async () => {
    const gbpReviews: any = { syncReviews: jest.fn() };
    const ex = makeExecutor({ gbpReviews });
    const r: any = await ex.execute('sync_reviews', {}, { tenantId: 't', agentId: 'a', integrations: [] });
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/business context/);
    expect(gbpReviews.syncReviews).not.toHaveBeenCalled();
  });

  test('citation_audit runs the built CitationsService for the tenant-scoped business', async () => {
    const biz = { id: 'b', name: 'Probe Bakery', phone: '+1', address: '1 Main', city: 'Austin', state: 'TX', country: 'US', businessType: 'HYPER_LOCAL' };
    const prisma: any = { client: { business: { findFirst: jest.fn(async () => biz) } } };
    const gated = { businessId: 'b', gated: true, consistencyScore: null, targets: 4, observed: 0, listed: 0, mismatch: 0, notListed: 0, rows: [] };
    const citations: any = { audit: jest.fn(async () => gated) };
    const ex = makeExecutor({ prisma, citations });
    const r: any = await ex.execute('citation_audit', {}, { tenantId: 't', agentId: 'a', businessId: 'b', integrations: [] });
    expect(r.success).toBe(true);
    expect(r.output).toBe(gated);
    expect(prisma.client.business.findFirst.mock.calls[0][0].where).toEqual({ tenantId: 't', id: 'b' });
    expect(citations.audit).toHaveBeenCalledWith('t', biz);
  });

  test('citation_audit: a foreign / missing business is not found (tenant isolation)', async () => {
    const prisma: any = { client: { business: { findFirst: jest.fn(async () => null) } } };
    const citations: any = { audit: jest.fn() };
    const ex = makeExecutor({ prisma, citations });
    const r: any = await ex.execute('citation_audit', {}, { tenantId: 't', agentId: 'a', businessId: 'b', integrations: [] });
    expect(r.success).toBe(false);
    expect(citations.audit).not.toHaveBeenCalled();
  });
});

describe('AgentExecutorService grounds the agent in the tenant-scoped business record', () => {
  test('business facts are injected and the lookup is tenant-scoped', async () => {
    const prisma: any = {
      client: {
        agent: { findFirst: jest.fn(async () => ({ id: 'a1', isActive: true })), update: jest.fn() },
        integration: { findMany: jest.fn(async () => []) },
        business: { findFirst: jest.fn(async () => ({ name: 'Probe Bakery', city: 'Austin', businessHours: null })) },
      },
    };
    const llm: any = { executeAgentRun: jest.fn(async () => ({ success: true, output: 'x', toolResults: [], tokensUsed: 1, durationMs: 1 })) };
    const memory: any = { retrieveForAgent: jest.fn(async () => ({ block: '', facts: [], count: 0 })) };
    const ex = new AgentExecutorService(prisma, llm, { getToolsForAgent: async () => [] } as any, {} as any, memory, {} as any);
    await ex.executeAgent({ agentId: 'a1', agentCode: 'CUSTOMER_QA', taskId: 't', input: {}, tenantId: 'ten', businessId: 'b1', conversationHistory: [], availableTools: [], availableIntegrations: [] } as any);
    expect(prisma.client.business.findFirst.mock.calls[0][0].where).toEqual({ id: 'b1', tenantId: 'ten' });
    const hist = llm.executeAgentRun.mock.calls[0][0].conversationHistory;
    expect(hist[0].role).toBe('system');
    expect(hist[0].content).toContain('Probe Bakery');
    expect(hist[0].content).toContain('UNKNOWN');
  });

  test('P1.6: the agent\'s skill instructions are loaded and injected into the LLM context', async () => {
    const prisma: any = {
      client: {
        agent: { findFirst: jest.fn(async () => ({ id: 'a1', code: 'LOCAL_SEO', isActive: true, skills: ['local-seo'] })), update: jest.fn() },
        integration: { findMany: jest.fn(async () => []) },
      },
    };
    const llm: any = { executeAgentRun: jest.fn(async () => ({ success: true, output: 'x', toolResults: [], tokensUsed: 1, durationMs: 1 })) };
    const memory: any = { retrieveForAgent: jest.fn(async () => ({ block: '', facts: [], count: 0 })) };
    const ex = new AgentExecutorService(prisma, llm, { getToolsForAgent: async () => [] } as any, {} as any, memory, {} as any);
    await ex.executeAgent({ agentId: 'a1', agentCode: 'LOCAL_SEO', taskId: 't', input: {}, tenantId: 'ten', conversationHistory: [], availableTools: [], availableIntegrations: [] } as any);
    const ctx = llm.executeAgentRun.mock.calls[0][0];
    // The LOCAL_SEO skill loaded and its instructions are in the prompt block.
    expect(ctx.skillBlock).toMatch(/Local SEO/);
    expect(ctx.skillBlock).toMatch(/track_rankings/);
  });

  test('P1.6: an unknown/missing skill is not fabricated — reported and empty block', async () => {
    const prisma: any = {
      client: {
        agent: { findFirst: jest.fn(async () => ({ id: 'a1', code: 'CUSTOMER_QA', isActive: true, skills: ['totally-not-a-skill'] })), update: jest.fn() },
        integration: { findMany: jest.fn(async () => []) },
      },
    };
    const llm: any = { executeAgentRun: jest.fn(async () => ({ success: true, output: 'x', toolResults: [], tokensUsed: 1, durationMs: 1 })) };
    const memory: any = { retrieveForAgent: jest.fn(async () => ({ block: '', facts: [], count: 0 })) };
    const ex = new AgentExecutorService(prisma, llm, { getToolsForAgent: async () => [] } as any, {} as any, memory, {} as any);
    await ex.executeAgent({ agentId: 'a1', agentCode: 'CUSTOMER_QA', taskId: 't', input: {}, tenantId: 'ten', conversationHistory: [], availableTools: [], availableIntegrations: [] } as any);
    const ctx = llm.executeAgentRun.mock.calls[0][0];
    expect(ctx.skillBlock).toBe(''); // missing skill → no fabricated instructions
  });

  test('P1.7: tenant-scoped business memory is loaded and injected; cross-tenant yields nothing', async () => {
    const prisma: any = {
      client: {
        agent: { findFirst: jest.fn(async () => ({ id: 'a1', code: 'ANALYTICS', isActive: true, skills: ['analytics'] })), update: jest.fn() },
        integration: { findMany: jest.fn(async () => []) },
        business: { findFirst: jest.fn(async () => ({ name: 'Probe', city: 'Austin' })) },
      },
    };
    const llm: any = { executeAgentRun: jest.fn(async () => ({ success: true, output: 'x', toolResults: [], tokensUsed: 1, durationMs: 1 })) };
    const memory: any = {
      retrieveForAgent: jest.fn(async (tenantId: string, businessId: string) => {
        // Simulate ownership: tenant 'ten' owns 'b1'; a foreign business resolves to nothing.
        if (tenantId === 'ten' && businessId === 'b1') {
          return { block: '[VERIFIED (LIVE SOURCE)]\n- perf.impressions30d = 1200 (confidence 99%)', facts: [{ category: 'perf', key: 'impressions30d', value: 1200, source: 'VERIFIED_API', confidence: 0.99, updatedAt: new Date() }], count: 1 };
        }
        return { block: '', facts: [], count: 0 };
      }),
    };
    const ex = new AgentExecutorService(prisma, llm, { getToolsForAgent: async () => [] } as any, {} as any, memory, {} as any);

    // Own business → memory injected.
    await ex.executeAgent({ agentId: 'a1', agentCode: 'ANALYTICS', taskId: 't', input: {}, tenantId: 'ten', businessId: 'b1', conversationHistory: [], availableTools: [], availableIntegrations: [] } as any);
    expect(llm.executeAgentRun.mock.calls[0][0].memoryBlock).toMatch(/impressions30d/);
    expect(memory.retrieveForAgent).toHaveBeenCalledWith('ten', 'b1');

    // Foreign business (tenantId mismatch) → nothing leaks.
    const prisma2: any = {
      client: {
        agent: { findFirst: jest.fn(async () => ({ id: 'a1', code: 'ANALYTICS', isActive: true, skills: ['analytics'] })), update: jest.fn() },
        integration: { findMany: jest.fn(async () => []) },
        business: { findFirst: jest.fn(async () => null) }, // tenant 'other' does not own b1
      },
    };
    const llm2: any = { executeAgentRun: jest.fn(async () => ({ success: true, output: 'x', toolResults: [], tokensUsed: 1, durationMs: 1 })) };
    const memory2: any = { retrieveForAgent: jest.fn(async () => ({ block: '', facts: [], count: 0 })) };
    const ex2 = new AgentExecutorService(prisma2, llm2, { getToolsForAgent: async () => [] } as any, {} as any, memory2, {} as any);
    await ex2.executeAgent({ agentId: 'a1', agentCode: 'ANALYTICS', taskId: 't', input: {}, tenantId: 'other', businessId: 'b1', conversationHistory: [], availableTools: [], availableIntegrations: [] } as any);
    expect(llm2.executeAgentRun.mock.calls[0][0].memoryBlock).toBe(''); // no cross-tenant leak
  });
});
