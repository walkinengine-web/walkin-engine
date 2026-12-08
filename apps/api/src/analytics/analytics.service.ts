import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ApiResponseBuilder } from '../common/utils/api-response';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getAnalyticsOverview(tenantId: string, businessId: string) {
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, tenantId },
    });

    if (!business) {
      throw new NotFoundException('Business not found');
    }

    const [
      taskCount,
      completedTasks,
      failedTasks,
      reviewCount,
      agentCount,
      integrationCount,
    ] = await Promise.all([
      this.prisma.client.task.count({ where: { tenantId, businessId } }),
      this.prisma.client.task.count({ where: { tenantId, businessId, status: 'COMPLETED' } }),
      this.prisma.client.task.count({ where: { tenantId, businessId, status: 'FAILED' } }),
      this.prisma.client.review.count({ where: { tenantId, businessId } }),
      this.prisma.client.agent.count({ where: { tenantId, businessId } }),
      this.prisma.client.integration.count({ where: { tenantId, businessId, status: 'CONNECTED' } }),
    ]);

    return ApiResponseBuilder.success({
      business: { id: business.id, name: business.name },
      tasks: { total: taskCount, completed: completedTasks, failed: failedTasks },
      reviews: { total: reviewCount },
      agents: { total: agentCount },
      integrations: { connected: integrationCount },
    });
  }

  async getTaskAnalytics(tenantId: string, businessId: string) {
    const [statusCounts, priorityCounts] = await Promise.all([
      this.prisma.client.task.groupBy({
        by: ['status'],
        where: { tenantId, businessId },
        _count: { status: true },
      }),
      this.prisma.client.task.groupBy({
        by: ['priority'],
        where: { tenantId, businessId },
        _count: { priority: true },
      }),
    ]);

    return ApiResponseBuilder.success({
      byStatus: statusCounts.reduce((acc, r) => { acc[r.status] = r._count.status; return acc; }, {} as Record<string, number>),
      byPriority: priorityCounts.reduce((acc, r) => { acc[r.priority] = r._count.priority; return acc; }, {} as Record<string, number>),
    });
  }

  async getAgentPerformance(tenantId: string, businessId: string) {
    const agents = await this.prisma.client.agent.findMany({
      where: { tenantId, businessId },
      include: {
        _count: {
          select: {
            tasks: true,
            executions: true,
          },
        },
      },
    });

    const performance = agents.map(agent => {
      const completedTasks = 0;
      const totalTasks = agent._count.tasks;
      return {
        id: agent.id,
        name: agent.name,
        code: agent.code,
        status: agent.status,
        totalTasks,
        successRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
        lastExecutedAt: agent.lastExecutedAt,
      };
    });

    return ApiResponseBuilder.success(performance);
  }
}
