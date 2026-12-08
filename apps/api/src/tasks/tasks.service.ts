import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { PrismaService } from '../database/prisma.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { ApiResponseBuilder } from '../common/utils/api-response';

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue('tasks') private readonly taskQueue: Queue,
  ) {}


  async getTasks(tenantId: string, businessId?: string, agentId?: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const where: any = { tenantId };
    if (businessId) where.businessId = businessId;
    if (agentId) where.agentId = agentId;

    const [tasks, total] = await Promise.all([
      this.prisma.client.task.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        where,
        include: {
          agent: { select: { id: true, name: true, code: true, status: true } },
          business: { select: { id: true, name: true } },
        },
      }),
      this.prisma.client.task.count({ where }),
    ]);

    return ApiResponseBuilder.paginated(tasks, page, limit, total);
  }

  async getTaskById(tenantId: string, taskId: string) {
    const task = await this.prisma.client.task.findFirst({
      where: { id: taskId, tenantId },
      include: {
        agent: { select: { id: true, name: true, code: true, status: true } },
        business: { select: { id: true, name: true } },
        executions: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    return ApiResponseBuilder.success(task);
  }

  async createTask(tenantId: string, createTaskDto: CreateTaskDto) {
    if (!createTaskDto.agentId) {
      throw new BadRequestException('agentId is required to create a task');
    }
    const agent = await this.prisma.client.agent.findFirst({
      where: { id: createTaskDto.agentId, tenantId },
    });

    if (!agent) {
      throw new BadRequestException('Agent not found');
    }

    const task = await this.prisma.client.task.create({
      data: {
        tenantId,
        businessId: createTaskDto.businessId,
        agentId: createTaskDto.agentId,
        departmentId: createTaskDto.departmentId,
        type: createTaskDto.type,
        title: createTaskDto.title,
        description: createTaskDto.description,
        input: createTaskDto.input || {},
        priority: createTaskDto.priority || 'MEDIUM',
        timeoutMs: createTaskDto.timeoutMs || 120000,
        maxRetries: createTaskDto.maxRetries ?? 3,
        executionBudget: createTaskDto.executionBudget || 10,
        parentTaskId: createTaskDto.parentTaskId,
        status: 'QUEUED',
      },
      include: {
        agent: { select: { id: true, name: true, code: true } },
      },
    });

    await this.taskQueue.add(
      'execute-task',
      {
        taskId: task.id,
        tenantId,
        agentId: task.agentId,
        businessId: createTaskDto.businessId || undefined,
      },
      {
        attempts: createTaskDto.maxRetries ?? 3,
        removeOnComplete: 100,
        removeOnFail: 200,
        backoff: { type: 'exponential', delay: 1000 },
      },
    );

    this.logger.log(`Task ${task.id} queued for execution`);

    return ApiResponseBuilder.success(task, 'Task created successfully');
  }

  /**
   * Runs a task through the same BullMQ TaskProcessor as createTask/retry, so
   * the plan gate, quota + spend cap and usage metering always apply (the old
   * inline path skipped all three).
   */
  async executeTask(tenantId: string, taskId: string) {
    const task = await this.prisma.client.task.findFirst({
      where: { id: taskId, tenantId },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    if (task.status === 'RUNNING' || task.status === 'QUEUED') {
      throw new BadRequestException(`Task is already ${task.status.toLowerCase()}`);
    }

    const updatedTask = await this.prisma.client.task.update({
      where: { id: taskId },
      data: { status: 'QUEUED', error: null },
    });

    await this.taskQueue.add(
      'execute-task',
      { taskId, tenantId, agentId: task.agentId, businessId: task.businessId || undefined },
      { attempts: 1, removeOnComplete: 100, removeOnFail: 200 },
    );

    return ApiResponseBuilder.success(updatedTask, 'Task execution started');
  }

  async retryTask(tenantId: string, taskId: string) {
    const task = await this.prisma.client.task.findFirst({
      where: { id: taskId, tenantId },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    if (task.retryCount >= task.maxRetries) {
      throw new BadRequestException('Maximum retry attempts reached');
    }

    const updatedTask = await this.prisma.client.task.update({
      where: { id: taskId },
      data: {
        status: 'QUEUED',
        retryCount: { increment: 1 },
        error: null,
      },
    });

    await this.taskQueue.add(
      'execute-task',
      {
        taskId: updatedTask.id,
        tenantId,
        agentId: updatedTask.agentId,
        businessId: updatedTask.businessId || undefined,
      },
      {
        attempts: 1,
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    );

    this.logger.log(`Task ${updatedTask.id} re-queued for execution`);

    return ApiResponseBuilder.success(updatedTask, 'Task retried successfully');
  }

  async cancelTask(tenantId: string, taskId: string) {
    const task = await this.prisma.client.task.findFirst({
      where: { id: taskId, tenantId },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    if (task.status === 'COMPLETED' || task.status === 'CANCELLED') {
      throw new BadRequestException(`Cannot cancel task with status: ${task.status}`);
    }

    const updatedTask = await this.prisma.client.task.update({
      where: { id: taskId },
      data: {
        status: 'CANCELLED',
        completedAt: new Date(),
      },
    });

    return ApiResponseBuilder.success(updatedTask, 'Task cancelled successfully');
  }

  async getTaskResults(tenantId: string, taskId: string) {
    const task = await this.prisma.client.task.findFirst({
      where: { id: taskId, tenantId },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    const executions = await this.prisma.client.agentExecution.findMany({
      where: { taskId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    return ApiResponseBuilder.success({
      task: {
        id: task.id,
        title: task.title,
        status: task.status,
        result: task.result,
        output: task.output,
        error: task.error,
        completedAt: task.completedAt,
      },
      executions,
    });
  }

  async cancelRunningTasks(tenantId: string) {
    const runningTasks = await this.prisma.client.task.findMany({
      where: { tenantId, status: 'RUNNING' },
    });

    await this.prisma.client.task.updateMany({
      where: { tenantId, status: 'RUNNING' },
      data: { status: 'CANCELLED', completedAt: new Date() },
    });

    return ApiResponseBuilder.success({ cancelledCount: runningTasks.length });
  }
}
