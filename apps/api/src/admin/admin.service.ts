import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ApiResponseBuilder } from '../common/utils/api-response';
import { UserRole } from '@walkin/shared';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboardStats() {
    const [
      totalTenants,
      totalUsers,
      totalBusinesses,
      totalAgents,
      totalTasks,
      totalIntegrations,
      totalSubscriptions,
    ] = await Promise.all([
      this.prisma.client.tenant.count(),
      this.prisma.client.user.count(),
      this.prisma.client.business.count(),
      this.prisma.client.agent.count(),
      this.prisma.client.task.count(),
      this.prisma.client.integration.count(),
      this.prisma.client.subscription.count(),
    ]);

    const activeSubscriptions = await this.prisma.client.subscription.count({
      where: { status: 'ACTIVE' },
    });

    return ApiResponseBuilder.success({
      tenants: totalTenants,
      users: totalUsers,
      businesses: totalBusinesses,
      agents: totalAgents,
      tasks: totalTasks,
      integrations: totalIntegrations,
      subscriptions: {
        total: totalSubscriptions,
        active: activeSubscriptions,
      },
    });
  }

  async getAllTenants(page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const [tenants, total] = await Promise.all([
      this.prisma.client.tenant.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: {
            select: {
              businesses: true,
              users: true,
              tasks: true,
            },
          },
        },
      }),
      this.prisma.client.tenant.count(),
    ]);

    return ApiResponseBuilder.paginated(tenants, page, limit, total);
  }

  async getAllUsers(page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const [users, total] = await Promise.all([
      this.prisma.client.user.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          status: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.prisma.client.user.count(),
    ]);

    return ApiResponseBuilder.paginated(users, page, limit, total);
  }

  async updateUserRole(userId: string, role: string) {
    const user = await this.prisma.client.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const updated = await this.prisma.client.user.update({
      where: { id: userId },
      data: { role },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return ApiResponseBuilder.success(updated, 'User role updated successfully');
  }

  async suspendUser(userId: string) {
    const user = await this.prisma.client.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const updated = await this.prisma.client.user.update({
      where: { id: userId },
      data: { status: 'SUSPENDED' },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return ApiResponseBuilder.success(updated, 'User suspended successfully');
  }

  /**
   * SaaS-level "clients & work" overview: every client business with what the
   * autonomous system has done for it — latest real rank observations,
   * profile completion, health score, open recommendations, leads, agent tasks.
   * All numbers come from persisted observed data (never fabricated).
   */
  async getSaaSOverview() {
    const businesses = await this.prisma.client.business.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { updatedAt: 'desc' },
      take: 200,
    });

    // Batch-load the real work artifacts for all businesses at once.
    const ids = businesses.map((b) => b.id);
    const [ranks, audits, health, recs, leads, tasks] = await Promise.all([
      this.prisma.client.rankingSnapshot.findMany({
        where: { businessId: { in: ids }, provider: 'google_maps_browser' },
        orderBy: { checkedAt: 'desc' },
        take: 500,
        select: { businessId: true, keywordId: true, status: true, position: true, checkedAt: true, metadata: true },
      }),
      this.prisma.client.profileAudit.findMany({
        where: { businessId: { in: ids } },
        orderBy: { createdAt: 'desc' },
        select: { businessId: true, status: true, completionScore: true, createdAt: true },
      }),
      this.prisma.client.healthScore.findMany({
        where: { businessId: { in: ids } },
        orderBy: { createdAt: 'desc' },
        select: { businessId: true, status: true, overallScore: true, createdAt: true },
      }),
      this.prisma.client.recommendation.groupBy({
        by: ['businessId', 'status'],
        where: { businessId: { in: ids } },
        _count: true,
      }),
      this.prisma.client.crmLead.groupBy({
        by: ['businessId', 'status'],
        where: { businessId: { in: ids } },
        _count: true,
      }),
      this.prisma.client.task.groupBy({
        by: ['businessId', 'status'],
        where: { businessId: { in: ids } },
        _count: true,
      }),
    ]);

    const latestByBiz = <T extends { businessId: string }>(rows: T[]) => {
      const m = new Map<string, T>();
      for (const r of rows) if (!m.has(r.businessId)) m.set(r.businessId, r);
      return m;
    };
    const ranksByBiz = new Map<string, ReturnType<typeof latestByBiz>>();
    for (const s of ranks) {
      if (!ranksByBiz.has(s.businessId)) ranksByBiz.set(s.businessId, new Map());
      const m = ranksByBiz.get(s.businessId)!;
      if (!m.has(s.keywordId)) m.set(s.keywordId, s);
    }
    const latestRank = latestByBiz(ranks);
    const latestAudit = latestByBiz(audits);
    const latestHealth = latestByBiz(health);
    const countBy = (rows: Array<{ businessId: string; status: string }>) => {
      const m = new Map<string, Record<string, number>>();
      for (const r of rows) {
        if (!m.has(r.businessId)) m.set(r.businessId, {});
        m.get(r.businessId)![r.status] = (m.get(r.businessId)![r.status] || 0) + 1;
      }
      return m;
    };
    const recsByBiz = countBy(recs);
    const leadsByBiz = countBy(leads);
    const tasksByBiz = countBy(tasks);

    const clients = businesses.map((b) => {
      const rankRows = Array.from(ranksByBiz.get(b.id) ?? new Map().values());
      const observed = rankRows.filter((r) => r.status === 'OBSERVED').length;
      const openRecs = recsByBiz.get(b.id)?.PENDING ?? 0;
      const totalLeads = Object.values(leadsByBiz.get(b.id) ?? {}).reduce((s, n) => s + n, 0);
      const totalTasks = Object.values(tasksByBiz.get(b.id) ?? {}).reduce((s, n) => s + n, 0);
      return {
        businessId: b.id,
        name: b.name,
        tenantId: b.tenantId,
        city: b.city,
        website: b.website,
        // Real rank data (browser-observed Google Maps results, newest per keyword)
        ranks: rankRows.map((r) => ({
          term: (r.metadata as any)?.searchQuery ?? null,
          status: r.status,
          position: r.position,
          at: r.checkedAt,
        })),
        ranksObserved: observed,
        lastRankCheck: latestRank.get(b.id)?.checkedAt ?? null,
        profile: latestAudit.get(b.id) ? { status: latestAudit.get(b.id)!.status, completionScore: latestAudit.get(b.id)!.completionScore } : null,
        health: latestHealth.get(b.id) ? { status: latestHealth.get(b.id)!.status, overallScore: latestHealth.get(b.id)!.overallScore } : null,
        openRecommendations: openRecs,
        leads: { total: totalLeads, byStatus: leadsByBiz.get(b.id) ?? {} },
        agentTasks: { total: totalTasks, byStatus: tasksByBiz.get(b.id) ?? {} },
      };
    });

    return ApiResponseBuilder.success({
      totals: {
        activeBusinesses: businesses.length,
        businessesWithRealRankData: clients.filter((c) => c.ranks.length > 0).length,
        businessesWithObservedRank: clients.filter((c) => c.ranksObserved > 0).length,
        openRecommendations: clients.reduce((s, c) => s + c.openRecommendations, 0),
        totalLeads: clients.reduce((s, c) => s + c.leads.total, 0),
        totalAgentTasks: clients.reduce((s, c) => s + c.agentTasks.total, 0),
      },
      clients,
    });
  }

  async getAuditLogs(tenantId?: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const where: any = {};
    if (tenantId) where.tenantId = tenantId;

    const [logs, total] = await Promise.all([
      this.prisma.client.actionLog.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        where,
      }),
      this.prisma.client.actionLog.count({ where }),
    ]);

    return ApiResponseBuilder.paginated(logs, page, limit, total);
  }
}
