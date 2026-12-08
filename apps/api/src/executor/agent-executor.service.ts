import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { LLMProviderService } from '../llm/llm-provider.service';
import { ToolRegistry } from '../tools/tool-registry.service';
import { ToolExecutor } from '../tools/tool-executor.service';
import { BusinessMemoryService } from '../memory/business-memory.service';
import { AuditService } from '../audit/audit.service';
import { loadSkills } from '../agents/skills/skill-loader.service';
import { skillSlugForAgentCode } from '../agents/skills/skill-library';
import { AgentExecutionContext, ExecutionResult, ToolResult, Integration } from '@walkin/shared';

@Injectable()
export class AgentExecutorService {
  private readonly logger = new Logger(AgentExecutorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LLMProviderService,
    private readonly toolRegistry: ToolRegistry,
    private readonly toolExecutor: ToolExecutor,
    private readonly memory: BusinessMemoryService,
    private readonly audit: AuditService,
  ) {}

  /** Provider + model that will actually serve this agent (for execution rows). */
  describeModel(agentCode: string): { provider: string; model: string } {
    return { provider: this.llm.getProviderKind().toUpperCase(), model: this.llm.selectModel(agentCode) };
  }

  async executeAgent(context: AgentExecutionContext): Promise<ExecutionResult> {
    this.logger.log(
      `Executing agent ${context.agentCode} for task ${context.taskId}`,
    );

    const agent = await this.prisma.client.agent.findFirst({
      where: { id: context.agentId, tenantId: context.tenantId },
    });

    if (!agent) {
      throw new NotFoundException(`Agent ${context.agentId} not found`);
    }

    if (!agent.isActive) {
      throw new BadRequestException(`Agent ${context.agentCode} is not active`);
    }

    // A connected integration can be tenant-level (businessId null, shared
    // across every business of the tenant) or scoped to this specific
    // business. Agents run in a business context, so they must see both —
    // otherwise a tenant-level GBP link is invisible to their tools.
    const integrations = await this.prisma.client.integration.findMany({
      where: {
        tenantId: context.tenantId,
        status: 'CONNECTED',
        OR: [
          { businessId: null },
          ...(context.businessId ? [{ businessId: context.businessId }] : []),
        ],
      },
      select: {
        id: true,
        provider: true,
        status: true,
        credentials: true,
        config: true,
      },
    });

    const availableTools = await this.toolRegistry.getToolsForAgent(
      context.agentId,
      context.tenantId,
      context.businessId,
    );

    this.logger.log(
      `Agent ${context.agentCode}: ${availableTools.length} tools available, ${integrations.length} integrations connected`,
    );

    const integrationLookup = async () =>
      integrations.map(i => ({
        provider: i.provider,
        credentials: i.credentials as Record<string, unknown>,
        config: i.config as Record<string, unknown>,
      }));

    // Ground the agent in the business's own record (tenant-scoped) so it does
    // not invent facts like opening hours; unknown fields are stated as unknown.
    const business = context.businessId
      ? await this.prisma.client.business.findFirst({
          where: { id: context.businessId, tenantId: context.tenantId },
          select: { name: true, industry: true, category: true, description: true, phone: true, website: true, address: true, city: true, state: true, country: true, businessHours: true, services: true, businessType: true, strategy: true, brandVoice: true },
        })
      : null;
    const conversationHistory = business
      ? [
          {
            role: 'system' as const,
            content:
              `Business facts from WalkIn records (the only facts you may state about this business; anything not listed — e.g. hours, prices, offerings — is UNKNOWN and must be presented as a placeholder, never invented):\n` +
              JSON.stringify(business),
          },
          ...context.conversationHistory,
        ]
      : context.conversationHistory;

    // P1.6 — load this agent's skills at execution time. The agent's `skills`
    // field (or its code as the fallback) resolves to real instructions; unknown
    // slugs are reported, not silently dropped, so a mis-configured skill is visible.
    const skillSlugs: string[] =
      (Array.isArray(agent.skills) && agent.skills.length ? agent.skills : [skillSlugForAgentCode(agent.code)]).map(
        (s) => String(s),
      );
    const skillLoad = loadSkills(skillSlugs);
    const missingSkills = skillLoad.missing;
    if (missingSkills.length) {
      this.logger.warn(`Agent ${agent.code}: skill(s) not in library — ${missingSkills.join(', ')} (reported, not substituted)`);
    }

    // P1.7 — retrieve tenant-scoped business memory for this business (cross-
    // tenant access is impossible by construction; a foreign businessId → empty).
    let memoryBlock = '';
    if (context.businessId) {
      try {
        const mem = await this.memory.retrieveForAgent(context.tenantId, context.businessId);
        memoryBlock = mem.block;
        if (mem.count) this.logger.log(`Agent ${agent.code}: ${mem.count} business-memory fact(s) loaded (tiers labelled)`);
      } catch (e: any) {
        // Memory is an enhancement, not a gate: a read failure must not kill the run,
        // and the agent must not be given partial/foreign facts — degrade to none.
        this.logger.warn(`Business memory load failed for ${agent.code}: ${e.message}`);
        memoryBlock = '';
      }
    }

    // The registry is the source of truth for granted tools: callers that pass
    // an empty list (POST /tasks/:id/execute) must not silently run tool-less.
    const result = await this.llm.executeAgentRun(
      {
        ...context,
        availableTools,
        conversationHistory,
        skillBlock: skillLoad.promptBlock,
        memoryBlock,
      },
      {
        execute: (name, args, ctx) => this.toolExecutor.execute(name, args, ctx),
      },
      integrationLookup,
    );

    await this.prisma.client.agent.update({
      where: { id: context.agentId },
      data: {
        status: result.success ? 'IDLE' : 'ERROR',
        lastExecutedAt: new Date(),
      },
    });

    // P1.10 — audit the execution (tenant-scoped, redacted). Best-effort: a
    // failed audit write (or a missing optional dependency in tests) must not
    // break the agent run. Model/provider are recorded on the AgentExecution
    // row by the task processor, so they are not duplicated here.
    try {
      this.audit
        .record({
          tenantId: context.tenantId,
          type: 'AUDIT:AGENT_EXECUTION',
          source: 'agent-executor',
          businessId: context.businessId ?? null,
          payload: {
            agentId: context.agentId,
            agentCode: agent.code,
            taskId: context.taskId,
            status: result.success ? 'COMPLETED' : 'FAILED',
            tokensUsed: result.tokensUsed,
            inputTokens: result.inputTokens,
            outputTokens: result.outputTokens,
            durationMs: result.durationMs,
            toolResults: result.toolResults.map((t) => ({ name: t.name, success: t.success, error: t.error ?? null })),
            error: result.error ?? null,
            skillsLoaded: skillLoad.loaded.map((s) => s.slug),
            skillsMissing: missingSkills,
            memoryFacts: memoryBlock ? 'injected' : 0,
          },
        })
        .catch(() => undefined);
    } catch {
      // audit is not a gate; a construction-time miss is not fatal.
    }

    // Post-execution: record the outcome as a business-memory fact so future
    // agent runs can learn from history. Best-effort — never blocks the return.
    if (context.businessId) {
      try {
        const toolCounts = result.toolResults.reduce(
          (acc, t) => {
            acc.total++;
            if (t.success) acc.success++;
            else acc.failed++;
            acc.names.push(t.name);
            return acc;
          },
          { total: 0, success: 0, failed: 0, names: [] as string[] },
        );
        await this.memory.record({
          tenantId: context.tenantId,
          businessId: context.businessId,
          category: 'history',
          key: `agent_run_${agent.code}_${new Date().toISOString().slice(0, 10)}`,
          value: {
            agentCode: agent.code,
            success: result.success,
            durationMs: result.durationMs,
            tokensUsed: result.tokensUsed,
            toolResults: toolCounts,
            error: result.error ?? null,
          },
          source: 'AI_DERIVED',
          confidence: 0.7,
          ttlDays: 60,
        });

        // Record non-trivial tool outcomes individually for better injection.
        const notable = result.toolResults.filter((t) => t.success && t.name !== 'dispatch_agent' && t.name !== 'collect_results');
        if (notable.length > 0) {
          await this.memory.record({
            tenantId: context.tenantId,
            businessId: context.businessId,
            category: 'learnings',
            key: `tools_${agent.code}_${new Date().toISOString().slice(0, 10)}`,
            value: {
              tools: notable.map((t) => ({ name: t.name, success: t.success })),
            },
            source: 'AI_DERIVED',
            confidence: 0.6,
            ttlDays: 60,
          });
        }
      } catch (e: any) {
        this.logger.warn(`Post-execution memory write failed for ${agent.code}: ${e?.message}`);
      }
    }

    return result;
  }
}
