import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { PrismaService } from '../database/prisma.service';
import { AutopilotService } from '../autopilot/autopilot.service';
import { AGENT_DEFINITIONS, DEPARTMENTS } from '@walkin/shared';

const VALID_AGENT_CODES = Object.keys(AGENT_DEFINITIONS);
const MAX_AGENT_CODES_PER_CALL = 5;
const DEFAULT_MAX_DISPATCHES_PER_RUN = 10;

// Department coordinators (leads). A lead at depth 1 may delegate ONLY to its
// own department's specialists (depth 2). Specialists may not delegate.
const COORDINATOR_CODES: string[] = Object.values(DEPARTMENTS).map((d) => d.coordinator);
const SPECIALISTS_BY_DEPT: Record<string, string[]> = Object.fromEntries(
  Object.entries(DEPARTMENTS).map(([code, d]) => [code, [...d.agents]]),
);

/**
 * Real three-level delegation:
 *   Chief (WALKIN_AI, depth 0) → Department Coordinator (a *_LEAD, depth 1)
 *   → Specialist (depth 2).
 *
 * Every level enqueues GENUINE task rows that the BullMQ TaskProcessor runs
 * through the full AgentExecutor → LLM → tools path. Bounded so it can never
 * recurse or fabricate completion:
 * - the dispatch tool is seeded only on the chief + coordinators;
 * - a coordinator may target only its own department's specialists;
 * - depth-2 specialists cannot delegate;
 * - per-call and per-run caps on how many workers may be spawned;
 * - collect_results reports ONLY the live DB state of child tasks — running
 *   work is reported as running, never as done.
 */
@Injectable()
export class OrchestratorService {
  private readonly logger = new Logger(OrchestratorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly autopilot: AutopilotService,
    @InjectQueue('tasks') private readonly taskQueue: Queue,
  ) {}

  async dispatch(params: {
    tenantId: string;
    businessId?: string;
    taskId: string;
    agentCodes: string[];
    task: string;
  }): Promise<Record<string, unknown>> {
    const { tenantId, businessId, taskId, task } = params;
    const codes = [...new Set((params.agentCodes || []).map((c) => String(c || '').trim().toUpperCase()))].filter(Boolean);

    if (!task || !task.trim()) {
      return { success: false, note: 'dispatch_agent requires a non-empty task instruction for the worker(s).' };
    }
    if (codes.length === 0) {
      return { success: false, note: 'dispatch_agent requires at least one agentCode.' };
    }
    if (codes.length > MAX_AGENT_CODES_PER_CALL) {
      return { success: false, note: `dispatch_agent accepts at most ${MAX_AGENT_CODES_PER_CALL} agent codes per call.` };
    }
    if (codes.includes('WALKIN_AI')) {
      return { success: false, note: 'The chief cannot delegate to itself — pick department leads or specialist agents.' };
    }

    const known = codes.filter((c) => VALID_AGENT_CODES.includes(c));
    const unknown = codes.filter((c) => !VALID_AGENT_CODES.includes(c));
    if (known.length === 0) {
      return {
        success: false,
        note: `Unknown agent code(s): ${unknown.join(', ')}. Valid codes: ${VALID_AGENT_CODES.join(', ')}.`,
      };
    }

    // Resolve the originating task to read its orchestration bounds (depth,
    // max dispatches, already-dispatched count) and its agent (role gate).
    const originTask = await this.prisma.client.task.findFirst({
      where: { id: taskId, tenantId },
    });
    const depth = Number((originTask?.input as Record<string, unknown> | null)?.orchestratorDepth ?? 0);
    const originAgent = originTask?.agentId
      ? await this.prisma.client.agent.findFirst({
          where: { id: originTask.agentId, tenantId },
          select: { code: true, department: { select: { code: true } } },
        })
      : null;

    // Role gate: who may delegate, and to whom.
    const isChief = originAgent?.code === 'WALKIN_AI' && depth === 0;
    const isCoordinator = !!originAgent && COORDINATOR_CODES.includes(originAgent.code) && depth === 1;
    if (!isChief && !isCoordinator) {
      return {
        success: false,
        note: 'Orchestration depth limit reached — only the chief agent (depth 0) and department coordinators (depth 1) may delegate; specialists cannot.',
      };
    }

    // A coordinator is restricted to its OWN department's specialists.
    let restricted: string[] | null = null;
    if (isCoordinator) {
      const deptCode = originAgent?.department?.code || null;
      restricted = deptCode ? SPECIALISTS_BY_DEPT[deptCode] || [] : [];
      const outOfDept = known.filter((c) => !restricted.includes(c));
      if (outOfDept.length === known.length) {
        return {
          success: false,
          note: `Coordinator ${originAgent!.code} may only delegate to specialists in its own department${deptCode ? ` (${deptCode})` : ''}: ${(restricted.join(', ') || 'none seeded')}. Requested: ${outOfDept.join(', ')}.`,
        };
      }
    }

    if (!(await this.autopilot.isPlanActive(tenantId))) {
      return {
        success: false,
        note: 'Plan is not active — agents are paused, so no work can be delegated.',
      };
    }

    const maxPerRun = Number((originTask?.input as Record<string, unknown> | null)?.orchestratorMaxDispatches) || DEFAULT_MAX_DISPATCHES_PER_RUN;
    // Already-dispatched is derived from real child tasks so it's crash-safe
    // and can't be silently inflated: count prior orchestrated workers.
    const alreadyDispatched = await this.prisma.client.task.count({
      where: { parentTaskId: taskId, tenantId, type: 'orchestrated' },
    });
    const remaining = maxPerRun - alreadyDispatched;
    if (remaining <= 0) {
      return {
        success: false,
        note: `Per-run dispatch budget exhausted (${maxPerRun}). Wait for the next scheduled run.`,
      };
    }

    const agents = await this.prisma.client.agent.findMany({
      where: { tenantId, code: { in: known }, isActive: true },
      select: { id: true, code: true, name: true, businessId: true, status: true, departmentId: true },
    });
    const byCode = new Map(agents.map((a) => [a.code, a]));

    const childDepth = isChief ? 1 : 2;
    const delegator = isChief ? 'WALKIN_AI' : originAgent!.code;

    const dispatched: Array<Record<string, unknown>> = [];
    const batch: Array<{ code: string; taskId: string; agentId: string }> = [];

    for (const code of known) {
      // Coordinator restriction: drop out-of-department targets with an honest note.
      if (restricted && !restricted.includes(code)) {
        dispatched.push({ agentCode: code, status: 'SKIPPED', note: `Outside coordinator ${delegator}'s department — not delegated.` });
        continue;
      }
      const agent = byCode.get(code);
      if (!agent) {
        dispatched.push({ agentCode: code, status: 'SKIPPED', note: 'Agent not active for this account.' });
        continue;
      }
      if (batch.length >= remaining) {
        dispatched.push({ agentCode: code, status: 'SKIPPED', note: `Per-run dispatch budget (${maxPerRun}) reached.` });
        continue;
      }
      const targetBusinessId = businessId || agent.businessId || undefined;
      const workerTask = await this.prisma.client.task.create({
        data: {
          tenantId,
          businessId: targetBusinessId,
          agentId: agent.id,
          departmentId: agent.departmentId ?? null,
          type: 'orchestrated',
          title: `Orchestrated: ${agent.name}`,
          description: `Delegated by ${delegator}: ${task.slice(0, 200)}`,
          parentTaskId: taskId || null,
          input: {
            task,
            delegatedBy: delegator,
            orchestratorDepth: childDepth,
            orchestratorMaxDispatches: maxPerRun,
          },
          priority: 'MEDIUM',
          status: 'QUEUED',
        },
      });

      await this.taskQueue.add(
        'execute-task',
        { taskId: workerTask.id, tenantId, agentId: agent.id, businessId: targetBusinessId },
        { attempts: 2, removeOnComplete: 100, removeOnFail: 200, backoff: { type: 'exponential', delay: 1000 } },
      );

      batch.push({ code, taskId: workerTask.id, agentId: agent.id });
      dispatched.push({
        agentCode: code,
        agentName: agent.name,
        taskId: workerTask.id,
        status: 'QUEUED',
        note: isCoordinator
          ? 'Specialist task enqueued — it will run on its own. Use collect_results to read its live status.'
          : 'Task enqueued — the worker will execute it and report results via collect_results.',
      });
    }

    this.logger.log(`Orchestrator ${delegator} (${tenantId}) dispatched ${batch.length} worker task(s) from ${taskId}: ${batch.map((b) => b.code).join(', ')}`);

    return {
      success: true,
      delegatedBy: delegator,
      dispatched: batch.length,
      skipped: dispatched.filter((d) => d.status === 'SKIPPED'),
      tasks: dispatched,
      note:
        batch.length > 0
          ? 'Delegation is asynchronous — each worker runs on its own. Call collect_results on this task to read live statuses; do not assume completion.'
          : 'No worker could be dispatched for this call.',
    };
  }

  /**
   * P1.5 — honest result collection. Reads ONLY the live DB state of the
   * origin task's orchestrated children (and, for coordinator children, their
   * own specialists). Running/queued work is reported as such — never as
   * complete, and failures carry their real error text.
   */
  async collectResults(params: {
    tenantId: string;
    businessId?: string;
    taskId: string;
  }): Promise<Record<string, unknown>> {
    const { tenantId, taskId } = params;
    const origin = await this.prisma.client.task.findFirst({ where: { id: taskId, tenantId } });
    if (!origin) {
      return { success: false, note: 'Origin task not found for this tenant — nothing to collect.' };
    }

    const children = await this.prisma.client.task.findMany({
      where: { parentTaskId: taskId, tenantId, type: 'orchestrated' },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        title: true,
        status: true,
        error: true,
        result: true,
        output: true,
        agent: { select: { code: true, name: true } },
      },
    });

    // For coordinator children, look one level deeper: their specialists.
    for (const child of children) {
      const grandchildren = await this.prisma.client.task.findMany({
        where: { parentTaskId: child.id, tenantId, type: 'orchestrated' },
        select: { id: true, status: true, error: true, agent: { select: { code: true } } },
      });
      if (grandchildren.length) {
        (child as any).specialists = grandchildren.map((g) => ({
          code: g.agent?.code,
          status: g.status,
          error: g.error,
        }));
      }
    }

    const byStatus: Record<string, number> = {};
    for (const c of children) byStatus[c.status] = (byStatus[c.status] || 0) + 1;
    const failed = children
      .filter((c) => c.status === 'FAILED' || c.status === 'CANCELLED')
      .map((c) => ({ task: c.id, agent: c.agent?.code, status: c.status, error: c.error }));
    const completed = children
      .filter((c) => c.status === 'COMPLETED')
      .map((c) => ({
        task: c.id,
        agent: c.agent?.code,
        agentName: c.agent?.name,
        result: this.compact(c.result ?? c.output),
        ...( (c as any).specialists ? { specialists: (c as any).specialists } : {}),
      }));
    const notFinished = children.filter((c) => ['QUEUED', 'RUNNING', 'PENDING'].includes(c.status));

    if (children.length === 0) {
      return {
        success: true,
        total: 0,
        note: 'No orchestrated workers were dispatched for this task — nothing to collect.',
      };
    }

    return {
      success: true,
      total: children.length,
      byStatus,
      completed,
      failed,
      notFinished: notFinished.map((c) => ({ task: c.id, agent: c.agent?.code, status: c.status })),
      allFinished: notFinished.length === 0,
      note:
        notFinished.length > 0
          ? `${notFinished.length} of ${children.length} worker(s) not finished yet (live status: ${notFinished.map((c) => c.status).join(', ')}). Do NOT claim their work is complete.`
          : 'All orchestrated workers have finished. Evaluate the results above; failures carry their real error text.',
    };
  }

  /** Compact a task result for collection output — real data, capped size. */
  private compact(v: unknown): unknown {
    if (v == null) return null;
    const s = typeof v === 'string' ? v : JSON.stringify(v);
    return s.length > 2000 ? s.slice(0, 2000) + '…(truncated)' : v;
  }
}
