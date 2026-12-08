import { AgentSchedulerService } from '../src/scheduler/agent-scheduler.service';

// Recovery (sprint FD-14): orphaned QUEUED/RUNNING rows are failed honestly, never re-run.
describe('AgentSchedulerService.reapStaleTasks', () => {
  const now = Date.parse('2026-11-18T12:00:00Z');
  const make = (running: any[]) => {
    const updates: any[] = [];
    const prisma: any = {
      client: {
        task: {
          findMany: jest.fn(async () => running),
          updateMany: jest.fn(async (q: any) => { updates.push(q); return { count: q.where.id ? q.where.id.in.length : 2 }; }),
        },
      },
    };
    return { svc: new AgentSchedulerService(prisma, {} as any, {} as any, { add: jest.fn() } as any, {} as any), updates, prisma };
  };

  test('QUEUED older than 6h → FAILED with STALE reason; nothing re-enqueued', async () => {
    const { svc, updates } = make([]);
    const res = await svc.reapStaleTasks(now);
    expect(res.queued).toBe(2);
    expect(updates[0].where).toEqual({ status: 'QUEUED', createdAt: { lt: new Date(now - 6 * 3600_000) } });
    expect(updates[0].data.status).toBe('FAILED');
    expect(updates[0].data.error).toMatch(/^STALE/);
  });

  test('RUNNING is only reaped past 3x its own timeout (min 30 min)', async () => {
    const { svc, updates } = make([
      { id: 'old', timeoutMs: 120_000, updatedAt: new Date(now - 31 * 60_000) }, // > 30 min floor → stale
      { id: 'long', timeoutMs: 3_600_000, updatedAt: new Date(now - 2 * 3600_000) }, // 2h < 3h (3x timeout) → keep
    ]);
    const res = await svc.reapStaleTasks(now);
    expect(res.running).toBe(1);
    expect(updates[1].where).toEqual({ id: { in: ['old'] }, status: 'RUNNING' });
  });
});
