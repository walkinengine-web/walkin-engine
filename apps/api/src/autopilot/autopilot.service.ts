import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { PrismaService } from '../database/prisma.service';
import { TaskStatus } from '@walkin/shared';

export interface KickoffResult {
  started: boolean;
  enqueued: number;
  reason?: string;
}

@Injectable()
export class AutopilotService {
  private readonly logger = new Logger(AutopilotService.name);
  // How recent an AUTOPILOT kickoff can be before we consider the business "already kicked off".
  private static readonly KICKOFF_DEDUPE_WINDOW_MS = 24 * 60 * 60 * 1000;

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue('tasks') private readonly taskQueue: Queue,
  ) {}

  /**
   * The source of truth for "is this tenant allowed to have AI agents running right now?".
   *
   * Rules (aligned with the subscription model):
   * - No subscription row yet: allow only while the tenant itself is in TRIAL / ACTIVE.
   * - CANCELLED immediately (not at period end): no work.
   * - CANCELLED at period end / EXPIRED / PAST_DUE: work only until the period end passes.
   * - ACTIVE / TRIALING: work while currentPeriodEnd (or trialEnd) is in the future.
   * So: "jab tak plan active hai, kaam hoga; plan expire toh kaam nahi karega."
   */
  async isPlanActive(tenantId: string): Promise<boolean> {
    const sub = await this.prisma.client.subscription.findUnique({ where: { tenantId } });
    if (!sub) {
      const tenant = await this.prisma.client.tenant.findUnique({ where: { id: tenantId } });
      return !!tenant && (tenant.status === 'ACTIVE' || tenant.status === 'TRIAL');
    }

    const now = new Date();

    if (sub.status === 'PENDING') {
      // P0.1 — a created-but-unpaid order grants nothing. No agents run until
      // a verified payment webhook moves it to ACTIVE.
      return false;
    }

    if (sub.status === 'CANCELLED') {
      // Cancel-at-period-end still has access until the period ends; immediate cancel does not.
      if (!sub.cancelAtPeriodEnd) return false;
      return sub.currentPeriodEnd ? sub.currentPeriodEnd >= now : false;
    }

    const end = sub.currentPeriodEnd ?? sub.trialEnd;
    if (sub.status === 'ACTIVE' || sub.status === 'TRIALING') {
      return end ? end >= now : true; // no end = unlimited
    }

    // EXPIRED / PAST_DUE: only useful if the period somehow hasn't passed yet.
    return end ? end >= now : false;
  }

  /**
   * Kickoff that fires the moment a client connects their GBP (and the plan is active):
   * "client apni GBP connect kare, aur pehla kaam turant start ho jaye."
   *
   * Enqueues an AUTOPILOT agent run for every active agent of this business, so the
   * whole suite of agents does its first pass on its own without a human triggering it.
   */
  async startForBusiness(tenantId: string, businessId: string | null, reason: string): Promise<KickoffResult> {
    if (!(await this.isPlanActive(tenantId))) {
      this.logger.log(`Autopilot skipped for business ${businessId} (${reason}): plan not active.`);
      return { started: false, enqueued: 0, reason: 'PLAN_NOT_ACTIVE' };
    }

    // Idempotency: don't spam a fresh AUTOPILOT pass if one was just enqueued.
    const windowStart = new Date(Date.now() - AutopilotService.KICKOFF_DEDUPE_WINDOW_MS);
    const recent = await this.prisma.client.task.findFirst({
      where: {
        tenantId,
        businessId,
        type: 'autopilot_run',
        status: { in: [TaskStatus.QUEUED, TaskStatus.RUNNING, TaskStatus.PENDING] },
        createdAt: { gt: windowStart },
      },
      select: { id: true },
    });
    if (recent) {
      this.logger.log(`Autopilot kickoff already in flight for business ${businessId}; skipping (${reason}).`);
      return { started: true, enqueued: 0, reason: 'ALREADY_STARTED' };
    }

    const agents = await this.prisma.client.agent.findMany({
      where: {
        tenantId,
        isActive: true,
        OR: [{ businessId: null }, { businessId }],
      },
    });

    for (const agent of agents) {
      const task = await this.prisma.client.task.create({
        data: {
          tenantId,
          agentId: agent.id,
          businessId,
          departmentId: agent.departmentId,
          type: 'autopilot_run',
          title: `Autopilot ${agent.name} run`,
          description: `Automatic first-pass run triggered when the business connected its Google Business Profile (${reason}).`,
          input: {
            autopilot: true,
            reason,
            instruction: 'Run your standard first pass on the connected business: pull the latest Google Business Profile analytics, note gaps in reviews / SEO / content, and produce actionable recommendations.',
          },
          status: TaskStatus.QUEUED,
        },
      });
      await this.taskQueue.add('execute-task', { taskId: task.id, tenantId, agentId: agent.id, businessId }, {
        attempts: 3,
        removeOnComplete: 100,
        removeOnFail: 200,
        backoff: { type: 'exponential', delay: 1000 },
      });
    }

    this.logger.log(`Autopilot kickoff: enqueued ${agents.length} agent run(s) for business ${businessId} (${reason}).`);
    return { started: true, enqueued: agents.length };
  }

  /** Whether a CONNECTED Google Business Profile integration exists for this tenant/business. */
  async hasGbpConnected(tenantId: string, businessId: string | null): Promise<boolean> {
    const integration = await this.prisma.client.integration.findFirst({
      where: {
        tenantId,
        provider: 'GOOGLE_BUSINESS_PROFILE',
        status: 'CONNECTED',
        OR: [{ businessId: null }, ...(businessId ? [{ businessId }] : [])],
      },
      select: { id: true },
    });
    return !!integration;
  }
}
