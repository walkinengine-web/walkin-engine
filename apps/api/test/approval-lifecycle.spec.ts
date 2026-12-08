import { ApprovalService } from '../src/approvals/approval.service';

// B5 — ActionApproval lifecycle: PENDING → APPROVED|REJECTED → EXECUTED →
// VERIFIED, with tenant ownership, expiry, idempotency, and no re-use.
// Mock prisma; no DB, no Nest harness (repo convention).

function makeService(rows: any[] = []) {
  const calls: Record<string, unknown[]> = {};
  const state = { approvals: [...rows] };
  const prisma = {
    client: {
      agent: {
        findFirst: async ({ where }: any) =>
          ({ id: where.id, code: 'LOCAL_SEO', businessId: 'B1' }) as any,
      },
      actionApproval: {
        findFirst: async (q: any) => {
          const { where } = q;
          if (where.id) return state.approvals.find((r) => r.id === where.id) || null;
          return state.approvals.find((r) => matchPending(r, where)) || null;
        },
        findMany: async (q: any) => state.approvals.filter((r) => r.tenantId === q.where?.tenantId),
        create: async (q: any) => {
          const row = { ...q.data, id: 'appr_' + state.approvals.length, createdAt: new Date(), status: 'PENDING' };
          state.approvals.push(row);
          return row;
        },
        update: async (q: any) => {
          const row = state.approvals.find((r) => r.id === q.where.id)!;
          Object.assign(row, q.data);
          return row;
        },
      },
      actionLog: { create: async () => ({}) },
    },
  };
  return { svc: new ApprovalService(prisma as any), state, calls };
}

function matchPending(r: any, where: any) {
  return (
    r.tenantId === where.tenantId &&
    r.agentId === where.agentId &&
    r.businessId === where.businessId &&
    r.actionType === where.actionType &&
    r.status === where.status
  );
}

const row = (over: Partial<any> = {}) => ({
  id: 'appr_1',
  tenantId: 'T1',
  businessId: 'B1',
  actionType: 'publish_post',
  actionData: {},
  agentId: 'a1',
  agentName: 'LOCAL_SEO',
  reason: 'r',
  riskLevel: 'MEDIUM',
  status: 'PENDING',
  approvedBy: null,
  approvedAt: null,
  rejectedReason: null,
  executedAt: null,
  createdAt: new Date(),
  ...over,
});

describe('ActionApproval lifecycle (B5)', () => {
  it('happy path: PENDING → APPROVED → EXECUTED → VERIFIED with history trail', async () => {
    const { svc, state } = makeService([row()]);
    const approved = await svc.approve('appr_1', 'admin1', 'T1', false);
    expect(approved.status).toBe('APPROVED');
    expect(approved.approvedBy).toBe('admin1');
    const executed = await svc.execute('appr_1', 'T1', false);
    expect(executed.status).toBe('EXECUTED');
    expect(executed.executedAt).toBeInstanceOf(Date);
    const verified = await svc.verify('appr_1', 'T1', false, { publishedUrl: 'g.co/x' });
    expect(verified.status).toBe('VERIFIED');
    expect(state.approvals[0].actionData.history).toHaveLength(3); // 3 transitions
  });

  it('no bypass: once EXECUTED the approval is consumed — re-execution/approve rejected', async () => {
    const { svc } = makeService([row({ status: 'APPROVED' })]);
    await svc.execute('appr_1', 'T1', false);
    await expect(svc.execute('appr_1', 'T1', false)).rejects.toThrow('Invalid approval transition');
    await expect(svc.approve('appr_1', 'a', 'T1', false)).rejects.toThrow('Invalid approval transition');
  });

  it('reject path: PENDING → REJECTED, then terminal', async () => {
    const { svc } = makeService([row()]);
    const r = await svc.reject('appr_1', 'T1', false, 'not safe');
    expect(r.status).toBe('REJECTED');
    expect(r.rejectedReason).toBe('not safe');
    await expect(svc.execute('appr_1', 'T1', false)).rejects.toThrow('Invalid approval transition');
  });

  it('cross-tenant: another tenant sees 404', async () => {
    const { svc } = makeService([row()]);
    await expect(svc.approve('appr_1', 'admin', 'T2', false)).rejects.toThrow('Approval not found');
  });

  it('expiry: an old APPROVED row cannot be executed past the TTL', async () => {
    const old = row({ status: 'APPROVED', createdAt: new Date(Date.now() - 80 * 3600 * 1000) }); // 80h > default 72h
    const { svc } = makeService([old]);
    await expect(svc.execute('appr_1', 'T1', false)).rejects.toThrow('APPROVAL_EXPIRED');
  });

  it('idempotent create: duplicate PENDING returns the existing row', async () => {
    const { svc } = makeService([row()]);
    const out = await svc.create('T1', { agentId: 'a1', agentName: 'LOCAL_SEO', businessId: 'B1', actionType: 'publish_post', reason: 'r' });
    expect(out.id).toBe('appr_1');
    expect((out as any).duplicate).toBe(true);
  });
});
