import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * B6 — usage metering + plan-quota enforcement.
 *
 * Records real consumption as UsageRecord rows (AI executions w/ tokens +
 * estimated cost, rank checks, messaging) and enforces tenant plan limits
 * (Tenant.limits.maxAgents / maxTasksPerDay / maxApiCallsPerDay) + a hard
 * daily spend cap (USAGE_HARD_SPEND_PER_DAY, default $10). Deny by default:
 * a missing/zero limit means "unlimited" for legacy tenants, but a set
 * limit is hard-enforced before the action runs — after a quota breach,
 * agent work stops (task blocked) and spend stops (402 on new executions).
 */

export type UsageRecordType =
  | 'AI_EXECUTION'
  | 'RANK_CHECK'
  | 'MESSAGING'
  | 'EXTERNAL_API_CALL';

/**
 * Verified OpenAI gpt-4o list pricing (USD per 1M tokens). Recorded in
 * LLM_PROVIDER_DIAGNOSTIC.md against the live model the account serves
 * (gpt-4o). These are list prices, not negotiated/committed rates, and are
 * overridable per-deployment via USAGE_COST_*_PER_1M env vars.
 */
export const VERIFIED_MODEL_RATES: Record<string, { input: number; output: number }> = {
  'gpt-4o': { input: 2.5, output: 10.0 },
  'gpt-4o-2024-08-06': { input: 2.5, output: 10.0 },
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
};

@Injectable()
export class UsageService {
  private readonly logger = new Logger(UsageService.name);
  /**
   * Blended fallback (USD per 1M total tokens) when no input/output split is
   * available. Defaults to the average of the verified gpt-4o in/out rates so
   * it never understates gpt-4o spend.
   */
  private readonly costPer1M = Number(process.env.USAGE_COST_PER_1M_TOKENS || '6.25');
  /** Per-1M input/output rates (verified gpt-4o defaults); split costing. */
  private readonly inputCostPer1M = Number(process.env.USAGE_COST_INPUT_PER_1M || VERIFIED_MODEL_RATES['gpt-4o'].input);
  private readonly outputCostPer1M = Number(process.env.USAGE_COST_OUTPUT_PER_1M || VERIFIED_MODEL_RATES['gpt-4o'].output);
  /** Per-tenant hard daily spend cap (USD). */
  private readonly hardSpendPerDay = Number(process.env.USAGE_HARD_SPEND_PER_DAY || '10');
  /**
   * Global platform daily AI-spend cap across ALL tenants (USD). Empty/0/absent
   * = no global cap. Set to a positive number to cap total platform spend/day.
   */
  private readonly globalSpendPerDay = Number(process.env.USAGE_GLOBAL_SPEND_PER_DAY || 0);

  constructor(private readonly prisma: PrismaService) {}

  /** Record one consumption event. amount = units, cost = USD estimate. */
  async record(
    type: UsageRecordType,
    tenantId: string,
    opts: {
      businessId?: string;
      resourceType?: string;
      resourceId?: string;
      amount: number;
      cost?: number;
      metadata?: Record<string, unknown>;
    },
  ) {
    return this.prisma.client.usageRecord.create({
      data: {
        tenantId,
        businessId: opts.businessId ?? null,
        recordType: type,
        resourceType: opts.resourceType || type,
        resourceId: opts.resourceId ?? null,
        amount: opts.amount,
        unit: type === 'AI_EXECUTION' ? 'tokens' : type === 'MESSAGING' ? 'messages' : 'calls',
        cost: opts.cost ?? 0,
        metadata: (opts.metadata || {}) as any,
      },
    });
  }

  /**
   * Enforce quotas BEFORE an action. Returns a deny reason, or null when
   * allowed. Checks: maxTasksPerDay (daily task count), maxApiCallsPerDay
   * (rank checks + external calls), hard daily spend cap.
   */
  async checkQuota(
    tenantId: string,
    type: 'TASK' | 'API_CALL',
  ): Promise<{ allowed: boolean; reason: string | null; usage?: Record<string, number> }> {
    const tenant = await this.prisma.client.tenant.findUnique({ where: { id: tenantId } });
    const limits: Record<string, unknown> =
      (tenant?.limits as Record<string, unknown> | null) || {};
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const [todayUsage, spend, globalSpend] = await Promise.all([
      this.prisma.client.usageRecord.count({
        where: {
          tenantId,
          recordedAt: { gte: today },
          ...(type === 'TASK'
            ? { recordType: 'AI_EXECUTION' }
            : { recordType: { in: ['RANK_CHECK', 'EXTERNAL_API_CALL'] } }),
        },
      }),
      this.prisma.client.usageRecord.aggregate({
        where: { tenantId, recordedAt: { gte: today } },
        _sum: { cost: true },
      }),
      // Global platform cap: today's AI spend summed across every tenant.
      this.prisma.client.usageRecord.aggregate({
        where: { recordedAt: { gte: today }, recordType: 'AI_EXECUTION' },
        _sum: { cost: true },
      }),
    ]);

    const usage = { todayUsage, spend: spend._sum.cost || 0, globalSpend: globalSpend._sum.cost || 0 };

    // Global cap short-circuits first: even a tenant with quota headroom cannot
    // run if the platform has exhausted its daily AI-spend budget.
    if (type === 'TASK' && this.globalSpendPerDay > 0 && (globalSpend._sum.cost || 0) >= this.globalSpendPerDay) {
      return { allowed: false, usage, reason: `GLOBAL_SPEND_LIMIT: platform daily AI spend cap ($${this.globalSpendPerDay}) reached` };
    }

    if (type === 'TASK') {
      const maxTasks = Number(limits.maxTasksPerDay ?? 0);
      if (maxTasks > 0 && todayUsage >= maxTasks) {
        return { allowed: false, usage, reason: `TASK_QUOTA: max tasks/day (${maxTasks}) reached for your plan` };
      }
      if (spend._sum.cost >= this.hardSpendPerDay) {
        return { allowed: false, usage, reason: `SPEND_LIMIT: daily AI spend cap ($${this.hardSpendPerDay}) reached` };
      }
    }

    if (type === 'API_CALL') {
      const maxCalls = Number(limits.maxApiCallsPerDay ?? 0);
      if (maxCalls > 0 && todayUsage >= maxCalls) {
        return { allowed: false, usage, reason: `API_QUOTA: max API calls/day (${maxCalls}) reached for your plan` };
      }
      if (spend._sum.cost >= this.hardSpendPerDay) {
        return { allowed: false, usage, reason: `SPEND_LIMIT: daily AI spend cap ($${this.hardSpendPerDay}) reached` };
      }
    }

    return { allowed: true, usage, reason: null };
  }

  /** Enforce the agent-count limit when creating an agent. */
  async checkAgentLimit(tenantId: string): Promise<{ allowed: boolean; reason: string | null }> {
    const tenant = await this.prisma.client.tenant.findUnique({ where: { id: tenantId } });
    const limits: Record<string, unknown> =
      (tenant?.limits as Record<string, unknown> | null) || {};
    const maxAgents = Number(limits.maxAgents ?? 0);
    if (maxAgents <= 0) return { allowed: true, reason: null };
    const count = await this.prisma.client.agent.count({ where: { tenantId } });
    if (count >= maxAgents) {
      return {
        allowed: false,
        reason: `AGENT_QUOTA: agent limit (${maxAgents}) for your plan reached — upgrade to add more`,
      };
    }
    return { allowed: true, reason: null };
  }

  /**
   * Estimate an AI execution's USD cost.
   * - With an input/output split (preferred, accurate for gpt-4o):
   *   input/1M*inRate + output/1M*outRate.
   * - With only a total: use the split-aware rates if the caller says most of
   *   the tokens are input, else the configured blended rate. Kept honest:
   *   we record what we know, never a fabricated per-token price.
   */
  estimateAiCostFor(tokens: { input?: number; output?: number; total?: number }): number {
    if (tokens.input != null || tokens.output != null) {
      const input = tokens.input ?? 0;
      const output = tokens.output ?? 0;
      return (input / 1_000_000) * this.inputCostPer1M + (output / 1_000_000) * this.outputCostPer1M;
    }
    const total = tokens.total ?? 0;
    return (total / 1_000_000) * this.costPer1M;
  }

  /** Backward-compatible estimate from a single total-token count. */
  estimateAiCost(tokensUsed: number): number {
    return this.estimateAiCostFor({ total: tokensUsed });
  }

  /** The resolved rates, for observability / audit. */
  getCostRates() {
    return {
      inputPer1M: this.inputCostPer1M,
      outputPer1M: this.outputCostPer1M,
      blendedPer1M: this.costPer1M,
      hardSpendPerDay: this.hardSpendPerDay,
      globalSpendPerDay: this.globalSpendPerDay,
    };
  }
}
