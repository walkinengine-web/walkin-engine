import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../database/prisma.service';
import { ReviewInsightsService } from './review-insights.service';

/**
 * Weekly review-intelligence sweep (spec Phase 12). Every Sunday 04:00
 * (staggered away from the 02:30 GBP cycle and the 05:15 competitor watch),
 * run the idempotent weekly insight for every tenant that has at least one
 * synced Google review. Per-tenant failures are logged, never fatal — a
 * tenant with no data upserts an honest "0 reviews" insight, not a fake one.
 */
@Injectable()
export class ReviewGrowthScheduler {
  private readonly logger = new Logger(ReviewGrowthScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly insights: ReviewInsightsService,
  ) {}

  @Cron('0 4 * * 0', { name: 'weekly-review-insight' })
  async runWeeklyReviewInsights() {
    this.logger.log('Weekly review-insight sweep starting');
    const tenants = await this.prisma.client.review.findMany({
      distinct: ['tenantId'],
      where: { platform: 'GOOGLE' },
      select: { tenantId: true, businessId: true },
    });
    // Group by tenant (one insight per business).
    const byTenant = new Map<string, Set<string>>();
    for (const r of tenants) {
      const set = byTenant.get(r.tenantId) ?? new Set<string>();
      set.add(r.businessId);
      byTenant.set(r.tenantId, set);
    }
    let businesses = 0;
    let summaries = 0;
    for (const [tenantId, businessIds] of byTenant.entries()) {
      for (const businessId of businessIds) {
        try {
          const res = await this.insights.runForBusiness(tenantId, businessId);
          businesses++;
          if (res.summaryGenerated) summaries++;
        } catch (e: any) {
          this.logger.error(`Review-insight sweep failed for ${businessId}: ${e?.message}`);
        }
      }
    }
    this.logger.log(`Weekly review-insight complete: ${businesses} business(es), ${summaries} LLM summaries`);
  }
}
