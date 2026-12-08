import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AgentExecutorService } from '../executor/agent-executor.service';
import { ToolRegistry } from '../tools/tool-registry.service';
import { AutopilotService } from '../autopilot/autopilot.service';
import { IntegrationStatus, AgentStatus, AgentType } from '@walkin/shared';

@Injectable()
export class AgentSchedulerService {
  private readonly logger = new Logger(AgentSchedulerService.name);
  private readonly isRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly agentExecutor: AgentExecutorService,
    private readonly toolRegistry: ToolRegistry,
    @InjectQueue('tasks') private readonly taskQueue: Queue,
    private readonly autopilot: AutopilotService,
  ) {}

  @Cron('0 8 * * *', { name: 'daily-agent-run' })
  async runDailyAgents() {
    this.logger.log('Starting daily agent run...');
    await this.runScheduledAgents('daily');
  }

  @Cron('0 */3 * * *', { name: 'frequent-agent-run' })
  async runFrequentAgents() {
    this.logger.log('Starting frequent agent run (every 3 hours)...');
    await this.runScheduledAgents('frequent');
  }

  @Cron('0 0 * * 0', { name: 'weekly-agent-run' })
  async runWeeklyAgents() {
    this.logger.log('Starting weekly agent run...');
    await this.runScheduledAgents('weekly');
  }

  /**
   * Recovery: a task row whose Bull job was lost (process killed mid-run,
   * Redis restart) stays QUEUED/RUNNING forever. Mark such rows FAILED with an
   * explicit STALE reason — never silently re-run them (no surprise AI spend);
   * POST /tasks/:id/retry re-queues one on demand.
   */
  @Cron('*/15 * * * *', { name: 'stale-task-reaper' })
  async reapStaleTasks(now = Date.now()) {
    const queuedCutoff = new Date(now - 6 * 3600_000);
    const running = await this.prisma.client.task.findMany({
      where: { status: 'RUNNING', updatedAt: { lt: new Date(now - 30 * 60_000) } },
      select: { id: true, timeoutMs: true, updatedAt: true },
    });
    // RUNNING is stale past 3× its own timeout (min 30 min).
    const staleRunning = running
      .filter((t) => now - t.updatedAt.getTime() > Math.max(3 * (t.timeoutMs || 120_000), 30 * 60_000))
      .map((t) => t.id);
    const data = { status: 'FAILED', completedAt: new Date(now) };
    const q = await this.prisma.client.task.updateMany({
      where: { status: 'QUEUED', createdAt: { lt: queuedCutoff } },
      data: { ...data, error: 'STALE: no worker picked this task up within 6h (job lost). Retry to run it again.' },
    });
    const r = staleRunning.length
      ? await this.prisma.client.task.updateMany({
          where: { id: { in: staleRunning }, status: 'RUNNING' },
          data: { ...data, error: 'STALE: worker stopped mid-run (no completion within 3x timeout). Retry to run it again.' },
        })
      : { count: 0 };
    if (q.count || r.count) this.logger.warn(`Stale-task reaper: ${q.count} queued + ${r.count} running task(s) marked FAILED`);
    return { queued: q.count, running: r.count };
  }

  private async runScheduledAgents(frequency: string) {
    const tenants = await this.prisma.client.tenant.findMany({
      where: { status: 'ACTIVE' },
      include: {
        businesses: { where: { status: 'ACTIVE', gbpSyncEnabled: true } },
        integrations: { where: { provider: 'GOOGLE_BUSINESS_PROFILE', status: 'CONNECTED' } },
      },
    });

    for (const tenant of tenants) {
      if (!tenant.integrations.length) continue;

      // Plan gate: cron agents only run for tenants whose plan is still active.
      if (!(await this.autopilot.isPlanActive(tenant.id))) {
        this.logger.log(`Skipping tenant ${tenant.id} for ${frequency}: plan not active.`);
        continue;
      }

      for (const business of tenant.businesses) {
        await this.runBusinessAgents(tenant.id, business.id, frequency);
      }
    }

    this.logger.log(`Scheduled run complete for ${frequency}`);
  }

  private async runBusinessAgents(tenantId: string, businessId: string, frequency: string) {
    const agentSchedule: Record<string, string[]> = {
      daily: ['REVIEW_MANAGEMENT', 'CUSTOMER_QA', 'RANK_TRACKING', 'GBP_POSTS', 'ANALYTICS', 'REPORTING', 'KEYWORD_RESEARCH'],
      frequent: ['REVIEW_MANAGEMENT', 'CUSTOMER_QA', 'LOCAL_SEO', 'GBP_OPERATIONS', 'REPUTATION_LEAD', 'SEO_LEAD'],
      weekly: ['BUSINESS_AUDIT', 'MARKET_RESEARCH', 'COMPETITOR_INTEL', 'WEBSITE_SEO', 'GROWTH_STRATEGY', 'CONVERSION_OPTIMIZATION'],
    };

    const agentCodes = agentSchedule[frequency] || [];
    if (!agentCodes.length) return;

    const agents = await this.prisma.client.agent.findMany({
      where: { tenantId, businessId, code: { in: agentCodes }, isActive: true, status: AgentStatus.IDLE },
    });

    this.logger.log(`Running ${frequency} agents for tenant ${tenantId}, business ${businessId}: ${agents.map(a => a.code).join(', ')}`);

    for (const agent of agents) {
      try {
        const task = await this.prisma.client.task.create({
          data: {
            tenantId,
            businessId,
            agentId: agent.id,
            departmentId: agent.departmentId,
            type: `${frequency}_scheduled_run`,
            title: `${frequency.charAt(0).toUpperCase() + frequency.slice(1)} ${agent.name} run`,
            description: `Scheduled ${frequency} run for ${agent.name}`,
            input: { frequency, scheduledAt: new Date().toISOString() },
            priority: 'MEDIUM',
            status: 'QUEUED',
          },
        });

        // Enqueue so the BullMQ processor actually runs it — a DB row alone
        // never executes.
        await this.taskQueue.add(
          'execute-task',
          {
            taskId: task.id,
            tenantId,
            agentId: agent.id,
            businessId: businessId,
          },
          {
            attempts: 3,
            removeOnComplete: 100,
            removeOnFail: 200,
            backoff: { type: 'exponential', delay: 1000 },
          },
        );

        this.logger.log(`Created + queued scheduled task ${task.id} for agent ${agent.code}`);
      } catch (error: any) {
        this.logger.error(`Failed to schedule task for agent ${agent.code}: ${error.message}`);
      }
    }
  }

  async triggerAgentRun(tenantId: string, agentCode: string, input?: Record<string, unknown>) {
    const agent = await this.prisma.client.agent.findFirst({
      where: { tenantId, code: agentCode as any, isActive: true },
    });

    if (!agent) {
      this.logger.warn(`Agent ${agentCode} not found for tenant ${tenantId}`);
      return null;
    }

    // Plan gate: no manual agent run once the plan has lapsed.
    if (!(await this.autopilot.isPlanActive(tenantId))) {
      this.logger.warn(`Manual trigger blocked for agent ${agentCode}: tenant ${tenantId} plan not active.`);
      return null;
    }

    const task = await this.prisma.client.task.create({
      data: {
        tenantId,
        businessId: agent.businessId,
        agentId: agent.id,
        departmentId: agent.departmentId,
        type: 'manual_trigger',
        title: `Manual trigger: ${agent.name}`,
        description: `Manually triggered run for ${agent.name}`,
        input: (input || {}) as Prisma.InputJsonValue,
        priority: 'HIGH',
        status: 'QUEUED',
      },
    });

    // Enqueue so the task processor actually executes it
    await this.taskQueue.add(
      'execute-task',
      {
        taskId: task.id,
        tenantId,
        agentId: agent.id,
        businessId: agent.businessId || undefined,
      },
      {
        attempts: 1,
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    );

    this.logger.log(`Created manual task ${task.id} for agent ${agent.code}`);
    return task;
  }

  async getAgentRunStatus(tenantId: string) {
    const [agents, recentTasks] = await Promise.all([
      this.prisma.client.agent.findMany({
        where: { tenantId, isActive: true },
        select: { id: true, code: true, name: true, status: true, lastExecutedAt: true },
      }),
      this.prisma.client.task.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: { agent: { select: { code: true, name: true } } },
      }),
    ]);

    return {
      agents: agents.map(a => ({
        code: a.code,
        name: a.name,
        status: a.status,
        lastExecutedAt: a.lastExecutedAt,
      })),
      recentTasks: recentTasks.map(t => ({
        id: t.id,
        agentCode: t.agent.code,
        agentName: t.agent.name,
        type: t.type,
        status: t.status,
        createdAt: t.createdAt,
      })),
    };
  }
}
