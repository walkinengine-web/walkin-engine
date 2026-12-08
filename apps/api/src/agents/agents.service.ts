import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreateAgentDto, UpdateAgentDto } from './dto/create-agent.dto';
import { ApiResponseBuilder } from '../common/utils/api-response';
import { UsageService } from '../usage/usage.service';

@Injectable()
export class AgentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usage: UsageService,
  ) {}

  async getAgents(tenantId: string, businessId?: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const where: any = { tenantId };
    if (businessId) {
      where.businessId = businessId;
    }

    const [agents, total] = await Promise.all([
      this.prisma.client.agent.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        where,
        include: {
          business: { select: { id: true, name: true } },
          department: { select: { id: true, name: true, code: true } },
        },
      }),
      this.prisma.client.agent.count({ where }),
    ]);

    return ApiResponseBuilder.paginated(agents, page, limit, total);
  }

  async getAgentById(tenantId: string, agentId: string) {
    const agent = await this.prisma.client.agent.findFirst({
      where: { id: agentId, tenantId },
      include: {
        business: { select: { id: true, name: true } },
        department: { select: { id: true, name: true, code: true } },
        tasks: { take: 10, orderBy: { createdAt: 'desc' } },
      },
    });

    if (!agent) {
      throw new NotFoundException('Agent not found');
    }

    return ApiResponseBuilder.success(agent);
  }

  async createAgent(tenantId: string, createAgentDto: CreateAgentDto) {
    // B6 — plan agent limit (deny before create; unlimited when no limit set).
    const cap = await this.usage.checkAgentLimit(tenantId);
    if (!cap.allowed) {
      throw new BadRequestException(cap.reason);
    }

    if (createAgentDto.businessId) {
      const business = await this.prisma.client.business.findFirst({
        where: { id: createAgentDto.businessId, tenantId },
      });
      if (!business) {
        throw new BadRequestException('Business not found');
      }
    }

    if (createAgentDto.departmentId) {
      const department = await this.prisma.client.department.findFirst({
        where: { id: createAgentDto.departmentId, tenantId },
      });
      if (!department) {
        throw new BadRequestException('Department not found');
      }
    }

    const agent = await this.prisma.client.agent.create({
      data: {
        tenantId,
        businessId: createAgentDto.businessId,
        departmentId: createAgentDto.departmentId,
        name: createAgentDto.name,
        code: createAgentDto.code,
        description: createAgentDto.description,
        systemPrompt: createAgentDto.systemPrompt,
        role: createAgentDto.role,
        responsibilities: createAgentDto.responsibilities,
        skills: createAgentDto.skills,
        tools: createAgentDto.tools,
        inputSchema: createAgentDto.inputSchema,
        outputSchema: createAgentDto.outputSchema,
        permissionLevel: createAgentDto.permissionLevel || 'L0_READ',
        isActive: createAgentDto.isActive ?? true,
        config: createAgentDto.config || {},
      },
      include: {
        business: { select: { id: true, name: true } },
        department: { select: { id: true, name: true, code: true } },
      },
    });

    return ApiResponseBuilder.success(agent, 'Agent created successfully');
  }

  async updateAgent(tenantId: string, agentId: string, updateAgentDto: UpdateAgentDto) {
    await this.ensureAgentExists(tenantId, agentId);

    const agent = await this.prisma.client.agent.update({
      where: { id: agentId },
      data: {
        ...(updateAgentDto.name && { name: updateAgentDto.name }),
        ...(updateAgentDto.code && { code: updateAgentDto.code }),
        ...(updateAgentDto.description !== undefined && { description: updateAgentDto.description }),
        ...(updateAgentDto.systemPrompt && { systemPrompt: updateAgentDto.systemPrompt }),
        ...(updateAgentDto.role && { role: updateAgentDto.role }),
        ...(updateAgentDto.responsibilities !== undefined && { responsibilities: updateAgentDto.responsibilities }),
        ...(updateAgentDto.skills !== undefined && { skills: updateAgentDto.skills }),
        ...(updateAgentDto.tools !== undefined && { tools: updateAgentDto.tools }),
        ...(updateAgentDto.inputSchema !== undefined && { inputSchema: updateAgentDto.inputSchema }),
        ...(updateAgentDto.outputSchema !== undefined && { outputSchema: updateAgentDto.outputSchema }),
        ...(updateAgentDto.permissionLevel && { permissionLevel: updateAgentDto.permissionLevel }),
        ...(updateAgentDto.status && { status: updateAgentDto.status }),
        ...(updateAgentDto.isActive !== undefined && { isActive: updateAgentDto.isActive }),
        ...(updateAgentDto.config !== undefined && { config: updateAgentDto.config }),
      },
      include: {
        business: { select: { id: true, name: true } },
        department: { select: { id: true, name: true, code: true } },
      },
    });

    return ApiResponseBuilder.success(agent, 'Agent updated successfully');
  }

  async deleteAgent(tenantId: string, agentId: string) {
    await this.ensureAgentExists(tenantId, agentId);

    await this.prisma.client.agent.delete({
      where: { id: agentId },
    });

    return ApiResponseBuilder.success(null, 'Agent deleted successfully');
  }

  async activateAgent(tenantId: string, agentId: string) {
    await this.ensureAgentExists(tenantId, agentId);

    const agent = await this.prisma.client.agent.update({
      where: { id: agentId },
      data: { isActive: true, status: 'IDLE' },
      include: {
        business: { select: { id: true, name: true } },
        department: { select: { id: true, name: true, code: true } },
      },
    });

    return ApiResponseBuilder.success(agent, 'Agent activated successfully');
  }

  async deactivateAgent(tenantId: string, agentId: string) {
    await this.ensureAgentExists(tenantId, agentId);

    const agent = await this.prisma.client.agent.update({
      where: { id: agentId },
      data: { isActive: false, status: 'DISABLED' },
      include: {
        business: { select: { id: true, name: true } },
        department: { select: { id: true, name: true, code: true } },
      },
    });

    return ApiResponseBuilder.success(agent, 'Agent deactivated successfully');
  }

  async getAgentStats(tenantId: string, agentId: string) {
    await this.ensureAgentExists(tenantId, agentId);

    const [taskCount, completedTasks, failedTasks, executions] = await Promise.all([
      this.prisma.client.task.count({ where: { agentId } }),
      this.prisma.client.task.count({ where: { agentId, status: 'COMPLETED' } }),
      this.prisma.client.task.count({ where: { agentId, status: 'FAILED' } }),
      this.prisma.client.agentExecution.count({ where: { agentId } }),
    ]);

    return ApiResponseBuilder.success({
      taskCount,
      completedTasks,
      failedTasks,
      executions,
      successRate: taskCount > 0 ? Math.round((completedTasks / taskCount) * 100) : 0,
    });
  }

  async initializeAgents(tenantId: string, businessId?: string) {
    const agents = await this.prisma.client.agent.findMany({
      where: {
        tenantId,
        businessId: businessId || null,
        isActive: true,
      },
    });

    const initialized = [];
    for (const agent of agents) {
      await this.prisma.client.agent.update({
        where: { id: agent.id },
        data: { status: 'IDLE' },
      });
      initialized.push(agent);
    }

    return ApiResponseBuilder.success(initialized, 'Agents initialized successfully');
  }

  private async ensureAgentExists(tenantId: string, agentId: string) {
    const agent = await this.prisma.client.agent.findFirst({
      where: { id: agentId, tenantId },
    });
    if (!agent) {
      throw new NotFoundException('Agent not found');
    }
    return agent;
  }
}
