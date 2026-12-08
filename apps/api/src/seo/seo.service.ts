import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ApiResponseBuilder } from '../common/utils/api-response';

@Injectable()
export class SeoService {
  constructor(private readonly prisma: PrismaService) {}

  async getKeywords(tenantId: string, businessId?: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const where: any = { tenantId };
    if (businessId) where.businessId = businessId;

    const [keywords, total] = await Promise.all([
      this.prisma.client.keyword.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        where,
      }),
      this.prisma.client.keyword.count({ where }),
    ]);

    return ApiResponseBuilder.paginated(keywords, page, limit, total);
  }

  async createKeyword(tenantId: string, businessId: string, data: any) {
    const keyword = await this.prisma.client.keyword.create({
      data: {
        tenantId,
        businessId,
        term: data.term,
        category: data.category,
        searchVolume: data.searchVolume,
        difficulty: data.difficulty,
        cpc: data.cpc,
        intent: data.intent,
        targetPosition: data.targetPosition,
        isTracked: data.isTracked ?? true,
      },
    });

    return ApiResponseBuilder.success(keyword, 'Keyword created successfully');
  }

  async getRankingSnapshots(tenantId: string, businessId?: string, keywordId?: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const where: any = { tenantId };
    if (businessId) where.businessId = businessId;
    if (keywordId) where.keywordId = keywordId;

    const [snapshots, total] = await Promise.all([
      this.prisma.client.rankingSnapshot.findMany({
        skip,
        take: limit,
        orderBy: { checkedAt: 'desc' },
        where,
      }),
      this.prisma.client.rankingSnapshot.count({ where }),
    ]);

    return ApiResponseBuilder.paginated(snapshots, page, limit, total);
  }

  async getSeoOverview(tenantId: string, businessId: string) {
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, tenantId },
    });

    if (!business) {
      throw new NotFoundException('Business not found');
    }

    const [keywordCount, avgDifficulty, trackedKeywords, rankingCount, competitorCount] = await Promise.all([
      this.prisma.client.keyword.count({ where: { tenantId, businessId } }),
      this.prisma.client.keyword.aggregate({
        where: { tenantId, businessId },
        _avg: { difficulty: true },
      }),
      this.prisma.client.keyword.count({ where: { tenantId, businessId, isTracked: true } }),
      this.prisma.client.rankingSnapshot.count({ where: { tenantId, businessId } }),
      this.prisma.client.competitor.count({ where: { tenantId, businessId } }),
    ]);

    return ApiResponseBuilder.success({
      keywordCount,
      avgDifficulty: avgDifficulty._avg.difficulty || 0,
      trackedKeywords,
      rankingCount,
      competitorCount,
    });
  }

  async getCompetitors(tenantId: string, businessId: string) {
    const competitors = await this.prisma.client.competitor.findMany({
      where: { tenantId, businessId },
      orderBy: { createdAt: 'desc' },
    });

    return ApiResponseBuilder.success(competitors);
  }
}
