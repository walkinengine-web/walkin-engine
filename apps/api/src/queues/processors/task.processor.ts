import { Processor, Process } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AgentExecutorService } from '../../executor/agent-executor.service';
import { ToolRegistry } from '../../tools/tool-registry.service';
import { ToolExecutor } from '../../tools/tool-executor.service';
import { AutopilotService } from '../../autopilot/autopilot.service';
import { UsageService } from '../../usage/usage.service';
import { TaskResult } from '@walkin/shared';

export interface TaskJobData {
  taskId: string;
  tenantId: string;
  agentId: string;
  businessId?: string;
}

@Processor('tasks')
export class TaskProcessor {
  private readonly logger = new Logger(TaskProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly agentExecutor: AgentExecutorService,
    private readonly toolRegistry: ToolRegistry,
    private readonly toolExecutor: ToolExecutor,
    private readonly autopilot: AutopilotService,
    private readonly usage: UsageService,
  ) {}

  @Process('execute-task')
  async handleTask(job: Job<TaskJobData>) {
    const { taskId, tenantId, agentId, businessId } = job.data;

    this.logger.log(`Processing task ${taskId}`);

    try {
      const task = await this.prisma.client.task.findFirst({
        where: { id: taskId, tenantId },
        include: { agent: true, business: true },
      });

      if (!task) {
        throw new Error('Task not found');
      }

      // Plan gate: agents run only while the tenant's plan is active. When the
      // plan has lapsed, block the task (no retry) so AI stops working.
      if (!(await this.autopilot.isPlanActive(tenantId))) {
        this.logger.warn(`Task ${taskId} blocked: tenant ${tenantId} plan is not active.`);
        await this.prisma.client.task.update({
          where: { id: taskId },
          data: {
            status: 'CANCELLED',
            error: 'PLAN_NOT_ACTIVE: agents are paused because the plan has expired or been cancelled.',
            completedAt: new Date(),
          },
        });
        return { success: false, output: null, blocked: 'PLAN_NOT_ACTIVE' };
      }

      // B6 — quota + hard spend gate (deny before any AI spend happens).
      const quota = await this.usage.checkQuota(tenantId, 'TASK');
      if (!quota.allowed) {
        this.logger.warn(`Task ${taskId} blocked: ${quota.reason}`);
        await this.prisma.client.task.update({
          where: { id: taskId },
          data: {
            status: 'CANCELLED',
            error: quota.reason,
            completedAt: new Date(),
          },
        });
        return { success: false, output: null, blocked: 'QUOTA' };
      }

      await this.prisma.client.agentExecution.create({
        data: {
          taskId: task.id,
          agentId: task.agentId,
          input: task.input,
          status: 'RUNNING',
          startedAt: new Date(),
          ...this.agentExecutor.describeModel((task.agent as any).code),
        },
      });

      await this.prisma.client.task.update({
        where: { id: taskId },
        data: { status: 'RUNNING', startedAt: new Date() },
      });

      await this.prisma.client.agent.update({
        where: { id: task.agentId },
        data: { status: 'RUNNING', lastExecutedAt: new Date() },
      });

      const availableTools = await this.toolRegistry.getToolsForAgent(
        task.agentId,
        tenantId,
        businessId || undefined,
      );

      const integrations = await this.prisma.client.integration.findMany({
        where: { tenantId, businessId: businessId || null, status: 'CONNECTED' },
        select: { provider: true, credentials: true, config: true },
      });

      const integrationLookup = async () =>
        integrations.map(i => ({
          provider: i.provider,
          credentials: i.credentials as Record<string, unknown>,
          config: i.config as Record<string, unknown>,
        }));

      const result = await this.agentExecutor.executeAgent({
        agentId: task.agentId,
        agentCode: (task.agent as any).code,
        taskId: task.id,
        input: task.input as Record<string, unknown>,
        tenantId,
        businessId: businessId || undefined,
        conversationHistory: [],
        availableTools,
        availableIntegrations: [],
      });

      const taskResult: TaskResult = {
        success: result.success,
        data: result.output,
        message: result.error ? `Completed with errors: ${result.error}` : 'Task executed successfully',
      };

      if (result.error) {
        taskResult.error = {
          code: 'EXECUTION_ERROR',
          message: result.error,
        };
      }

      await this.prisma.client.agentExecution.updateMany({
        where: { taskId, status: 'RUNNING' },
        data: {
          status: result.success ? 'COMPLETED' : 'FAILED',
          output: result.output as unknown as Prisma.InputJsonValue,
          completedAt: new Date(),
          durationMs: result.durationMs,
          tokensUsed: result.tokensUsed,
          cost: this.usage.estimateAiCostFor({
            input: result.inputTokens,
            output: result.outputTokens,
            total: result.tokensUsed,
          }),
          error: result.error || null,
          metadata: {
            toolResults: result.toolResults,
            inputTokens: result.inputTokens,
            outputTokens: result.outputTokens,
          } as unknown as Prisma.InputJsonValue,
        },
      });

      // B6 — meter actual AI consumption (tokens + input/output-aware cost).
      if (result.tokensUsed > 0) {
        await this.usage
          .record('AI_EXECUTION', tenantId, {
            businessId,
            resourceId: task.id,
            amount: result.tokensUsed,
            cost: this.usage.estimateAiCostFor({
              input: result.inputTokens,
              output: result.outputTokens,
              total: result.tokensUsed,
            }),
            metadata: {
              taskId,
              agentId,
              status: result.success ? 'COMPLETED' : 'FAILED',
              inputTokens: result.inputTokens,
              outputTokens: result.outputTokens,
            },
          })
          .catch((e) => this.logger.warn(`Usage record failed: ${e.message}`));
      }

      await this.prisma.client.task.update({
        where: { id: taskId },
        data: {
          status: result.success ? 'COMPLETED' : 'FAILED',
          completedAt: new Date(),
          result: taskResult as unknown as Prisma.InputJsonValue,
          output: result.output as unknown as Prisma.InputJsonValue,
          error: result.error || null,
        },
      });

      await this.prisma.client.agent.update({
        where: { id: task.agentId },
        data: { status: result.success ? 'IDLE' : 'ERROR' },
      });

      this.logger.log(`Task ${taskId} completed successfully`);
      return { success: result.success, output: result.output };
    } catch (error: any) {
      this.logger.error(`Task ${taskId} failed: ${error.message}`);

      const task = await this.prisma.client.task.findFirst({
        where: { id: taskId, tenantId },
      });

      if (task) {
        const shouldRetry = task.retryCount < task.maxRetries;

        if (shouldRetry) {
          await this.prisma.client.task.update({
            where: { id: taskId },
            data: {
              status: 'QUEUED',
              retryCount: { increment: 1 },
              error: error.message,
            },
          });
        } else {
          await this.prisma.client.task.update({
            where: { id: taskId },
            data: {
              status: 'FAILED',
              error: error.message,
              completedAt: new Date(),
            },
          });
        }

        await this.prisma.client.agent.update({
          where: { id: agentId },
          data: { status: 'IDLE' },
        });
      }

      throw error;
    }
  }
}
