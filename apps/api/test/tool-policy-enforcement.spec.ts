import { ToolPolicyService, PolicySnapshot } from '../src/tools/tool-policy.service';

// Runtime permission enforcement for agent tool execution. `evaluate` is pure
// (snapshot in → decision out) and `buildSnapshot` is the only I/O path, so we
// lock the deny-by-default invariants with hand-built snapshots + a mocked prisma,
// no DB, no Nest test harness.
//
// Levels: L0_READ < L1_GENERATE < L2_EXECUTE < L3_RESTRICTED.
// Risk classes: READ(0) GENERATE(1) EXTERNAL_WRITE(2) RESTRICTED(3).

function snap(over: Partial<PolicySnapshot> = {}): PolicySnapshot {
  return {
    agentId: 'agent-1',
    agentCode: 'SEO_LEAD',
    tenantId: 'T1',
    businessId: 'B1',
    active: true,
    permissionLevel: 'L1_GENERATE',
    grantedToolNames: ['web_search', 'create_lead', 'publish_post', 'reply_to_review', 'get_reviews'],
    approvedExternalActions: [],
    automatedActionsConsent: false,
    ...over,
  };
}

function makePolicy(mockAgent?: (where: any) => any) {
  const prisma = {
    client: {
      agent: { findFirst: mockAgent ? mockAgent : () => null },
      agentTool: { findMany: () => [] },
      actionApproval: { findMany: () => [] },
      event: { findFirst: () => null }, // no consent on record
    },
  };
  return new ToolPolicyService(prisma as any);
}

describe('tool permission policy (deny by default)', () => {
  let policy: ToolPolicyService;
  beforeEach(() => {
    policy = makePolicy();
  });

  it('allows a granted read tool at or above its level', () => {
    const d = policy.evaluate(snap({ permissionLevel: 'L0_READ', grantedToolNames: ['web_search'] }), 'web_search');
    expect(d.allowed).toBe(true);
  });

  it('denies an L0_READ agent an unauthorized (generate) write', () => {
    const d = policy.evaluate(
      snap({ permissionLevel: 'L0_READ', grantedToolNames: ['create_lead'] }),
      'create_lead', // GENERATE, needs L1
    );
    expect(d.allowed).toBe(false);
    expect(d.reason).toContain('LEVEL_INSUFFICIENT');
  });

  it('denies external writes below L2 even if granted (permission escalation blocked)', () => {
    // L1 agent was granted the external-write tool, but its level is below the L2 floor.
    const d = policy.evaluate(
      snap({ permissionLevel: 'L1_GENERATE', grantedToolNames: ['publish_post'] }),
      'publish_post',
    );
    expect(d.allowed).toBe(false);
    expect(d.reason).toContain('LEVEL_INSUFFICIENT'); // blocked on level, not approval
  });

  it('blocks approval bypass: L2 + granted + consent, but no approved row', () => {
    const d = policy.evaluate(
      snap({ permissionLevel: 'L2_EXECUTE', grantedToolNames: ['publish_post'], automatedActionsConsent: true }),
      'publish_post',
    );
    expect(d.allowed).toBe(false);
    expect(d.reason).toContain('APPROVAL_REQUIRED');
  });

  it('B10: denies external writes without the customer express consent', () => {
    const d = policy.evaluate(
      snap({ permissionLevel: 'L2_EXECUTE', grantedToolNames: ['publish_post'], approvedExternalActions: ['publish_post'] }),
      'publish_post',
    );
    expect(d.allowed).toBe(false);
    expect(d.reason).toContain('CONSENT_REQUIRED');
  });

  it('allows an external write only when consented + approved', () => {
    const d = policy.evaluate(
      snap({ permissionLevel: 'L2_EXECUTE', grantedToolNames: ['publish_post'], automatedActionsConsent: true, approvedExternalActions: ['publish_post'] }),
      'publish_post',
    );
    expect(d.allowed).toBe(true);
  });

  it('denies a tool the agent was not granted (hallucinated / un-granted)', () => {
    const d = policy.evaluate(
      snap({ permissionLevel: 'L2_EXECUTE', grantedToolNames: ['web_search'] }),
      'publish_post',
    );
    expect(d.allowed).toBe(false);
    expect(d.reason).toContain('NOT_GRANTED');
  });

  it('denies an unknown tool by default', () => {
    const d = policy.evaluate(
      snap({ permissionLevel: 'L3_RESTRICTED', grantedToolNames: ['totally_new_tool'] }),
      'totally_new_tool',
    );
    expect(d.allowed).toBe(false);
    expect(d.reason).toContain('UNKNOWN_TOOL');
  });

  it('denies when no executing agent is bound', () => {
    const d = policy.evaluate(snap({ agentId: null }), 'web_search');
    expect(d.allowed).toBe(false);
    expect(d.reason).toContain('NO_AGENT');
  });

  it('denies an inactive agent', () => {
    const d = policy.evaluate(snap({ active: false }), 'web_search');
    expect(d.allowed).toBe(false);
    expect(d.reason).toContain('INACTIVE_AGENT');
  });
});

describe('cross-tenant ownership (buildSnapshot scoping)', () => {
  it('neutralizes a foreign-tenant agent → NO_AGENT deny', async () => {
    // The agent row belongs to tenant T2. The caller (T1) asks for it. The
    // tenant-scoped load returns null, so the snapshot carries no agent and
    // every tool is denied.
    const agentRow = { id: 'agent-9', code: 'SEO_LEAD', businessId: null, isActive: true, permissionLevel: 'L2_EXECUTE' };
    const policy = makePolicy((where) =>
      where.tenantId === 'T2' ? agentRow : null,
    );
    const snapshot = await policy.buildSnapshot('T1', 'agent-9', 'B1'); // caller T1, agent is T2's
    const d = policy.evaluate(snapshot, 'publish_post');
    expect(snapshot.agentId).toBeNull();
    expect(d.allowed).toBe(false);
    expect(d.reason).toContain('NO_AGENT');
  });

  it('loads the agent when tenant matches, and surfaces approvals', async () => {
    const agentRow = { id: 'agent-1', code: 'SEO_LEAD', businessId: 'B1', isActive: true, permissionLevel: 'L2_EXECUTE' };
    const policy = new ToolPolicyService({
      client: {
        agent: { findFirst: () => agentRow },
        agentTool: { findMany: () => [{ name: 'publish_post' }] },
        event: { findFirst: () => ({ payload: { automatedActionsConsent: true } }) },
        actionApproval: {
          findMany: () => [{ actionType: 'publish_post', executedAt: null }],
        },
      },
    } as any);
    const snapshot = await policy.buildSnapshot('T1', 'agent-1', 'B1');
    expect(snapshot.agentId).toBe('agent-1');
    expect(snapshot.grantedToolNames).toEqual(['publish_post']);
    expect(snapshot.approvedExternalActions).toEqual(['publish_post']);
    expect(policy.evaluate(snapshot, 'publish_post').allowed).toBe(true);
  });
});
