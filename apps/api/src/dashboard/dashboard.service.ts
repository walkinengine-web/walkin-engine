import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ApiResponseBuilder } from '../common/utils/api-response';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(tenantId: string, businessId?: string) {
    const where: any = { tenantId };
    if (businessId) where.businessId = businessId;

    const [
      totalAgents,
      activeAgents,
      idleAgents,
      totalTasks,
      completedTasks,
      failedTasks,
      runningTasks,
      totalReviews,
      recentReviews,
      totalPosts,
      publishedPosts,
      totalKeywords,
      totalLeads,
    ] = await Promise.all([
      this.prisma.client.agent.count({ where }),
      this.prisma.client.agent.count({ where: { ...where, status: 'RUNNING', isActive: true } }),
      this.prisma.client.agent.count({ where: { ...where, status: 'IDLE', isActive: true } }),
      this.prisma.client.task.count({ where }),
      this.prisma.client.task.count({ where: { ...where, status: 'COMPLETED' } }),
      this.prisma.client.task.count({ where: { ...where, status: 'FAILED' } }),
      this.prisma.client.task.count({ where: { ...where, status: 'RUNNING' } }),
      this.prisma.client.review.count({ where }),
      this.prisma.client.review.findMany({ where, orderBy: { publishedAt: 'desc' }, take: 5 }),
      this.prisma.client.post.count({ where }),
      this.prisma.client.post.count({ where: { ...where, status: 'PUBLISHED' } }),
      this.prisma.client.keyword.count({ where }),
      this.prisma.client.crmLead.count({ where }),
    ]);

    const successRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    return ApiResponseBuilder.success({
      stats: {
        agents: { total: totalAgents, active: activeAgents, idle: idleAgents },
        tasks: { total: totalTasks, completed: completedTasks, failed: failedTasks, running: runningTasks, successRate },
        reviews: { total: totalReviews, recent: recentReviews },
        posts: { total: totalPosts, published: publishedPosts },
        keywords: totalKeywords,
        leads: totalLeads,
      },
    });
  }

  async getRecentActivity(tenantId: string, limit: number = 20) {
    const [tasks, logs] = await Promise.all([
      this.prisma.client.task.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        take: limit,
        include: { agent: { select: { name: true, code: true } } },
      }),
      this.prisma.client.actionLog.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        take: limit,
      }),
    ]);

    const activities = [
      ...tasks.map(t => ({
        id: t.id,
        type: 'task',
        action: `${t.status}: ${t.title}`,
        agent: t.agent,
        createdAt: t.createdAt,
      })),
      ...logs.map(l => ({
        id: l.id,
        type: 'action',
        action: `${l.actionType} by ${l.agentName}`,
        status: l.status,
        createdAt: l.createdAt,
      })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, limit);

    return ApiResponseBuilder.success(activities);
  }
}
