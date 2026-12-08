import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ApiResponseBuilder } from '../common/utils/api-response';

@Injectable()
export class ReputationService {
  constructor(private readonly prisma: PrismaService) {}

  async getReviews(tenantId: string, businessId?: string, locationId?: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const where: any = { tenantId };
    if (businessId) where.businessId = businessId;
    if (locationId) where.locationId = locationId;

    const [reviews, total] = await Promise.all([
      this.prisma.client.review.findMany({
        skip,
        take: limit,
        orderBy: { publishedAt: 'desc' },
        where,
      }),
      this.prisma.client.review.count({ where }),
    ]);

    return ApiResponseBuilder.paginated(reviews, page, limit, total);
  }

  async getReputationOverview(tenantId: string, businessId: string) {
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, tenantId },
    });

    if (!business) {
      throw new NotFoundException('Business not found');
    }

    const [
      totalReviews,
      avgRating,
      reviewsByRating,
      recentReviews,
      pendingResponses,
    ] = await Promise.all([
      this.prisma.client.review.count({ where: { tenantId, businessId } }),
      this.prisma.client.review.aggregate({
        where: { tenantId, businessId },
        _avg: { rating: true },
      }),
      this.prisma.client.review.groupBy({
        by: ['rating'],
        where: { tenantId, businessId },
        _count: { rating: true },
      }),
      this.prisma.client.review.findMany({
        where: { tenantId, businessId },
        orderBy: { publishedAt: 'desc' },
        take: 5,
      }),
      this.prisma.client.review.count({ where: { tenantId, businessId, response: null } }),
    ]);

    return ApiResponseBuilder.success({
      totalReviews,
      avgRating: avgRating._avg.rating || 0,
      ratingDistribution: reviewsByRating.reduce((acc, r) => { acc[r.rating] = r._count.rating; return acc; }, {} as Record<number, number>),
      recentReviews,
      pendingResponses,
    });
  }

  async createReviewReply(tenantId: string, reviewId: string, response: string, respondedBy: string) {
    const review = await this.prisma.client.review.findFirst({
      where: { id: reviewId, tenantId },
    });

    if (!review) {
      throw new NotFoundException('Review not found');
    }

    const updated = await this.prisma.client.review.update({
      where: { id: reviewId },
      data: {
        response,
        respondedAt: new Date(),
        respondedBy,
      },
    });

    return ApiResponseBuilder.success(updated, 'Reply posted successfully');
  }

  async getReviewStats(tenantId: string, businessId: string) {
    const [
      totalReviews,
      avgRating,
      rating5,
      rating4,
      rating3,
      rating2,
      rating1,
      responseRate,
    ] = await Promise.all([
      this.prisma.client.review.count({ where: { tenantId, businessId } }),
      this.prisma.client.review.aggregate({ where: { tenantId, businessId }, _avg: { rating: true } }),
      this.prisma.client.review.count({ where: { tenantId, businessId, rating: 5 } }),
      this.prisma.client.review.count({ where: { tenantId, businessId, rating: 4 } }),
      this.prisma.client.review.count({ where: { tenantId, businessId, rating: 3 } }),
      this.prisma.client.review.count({ where: { tenantId, businessId, rating: 2 } }),
      this.prisma.client.review.count({ where: { tenantId, businessId, rating: 1 } }),
      this.prisma.client.review.count({ where: { tenantId, businessId, response: { not: null } } }),
    ]);

    return ApiResponseBuilder.success({
      totalReviews,
      avgRating: avgRating._avg.rating || 0,
      distribution: { 5: rating5, 4: rating4, 3: rating3, 2: rating2, 1: rating1 },
      responseRate: totalReviews > 0 ? Math.round((responseRate / totalReviews) * 100) : 0,
    });
  }
}
