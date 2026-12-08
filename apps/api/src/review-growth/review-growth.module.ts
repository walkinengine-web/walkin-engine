import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '../database/database.module';
import { LLMModule } from '../llm/llm.module';
import { UsageModule } from '../usage/usage.module';
import { ReviewUrlService } from './review-url.service';
import { ReviewCampaignService } from './review-campaign.service';
import { ReviewPublicService } from './review-public.service';
import { ReviewWritingService } from './review-writing.service';
import { ReviewKeywordsService } from './review-keywords.service';
import { ReviewInsightsService } from './review-insights.service';
import { ReviewCampaignController } from './review-campaign.controller';
import { ReviewPublicController } from './review-public.controller';
import { ReviewGrowthScheduler } from './review-growth.scheduler';

/**
 * GBP Review Growth Engine (Phases 2–12). Reuses the existing GBP OAuth
 * (IntegrationsModule creds), review store (Review model), LLM (LLMModule)
 * and usage/entitlement (UsageModule). Adds: QR campaigns + public customer
 * surface + AI writing/keyword/insight + a weekly idempotent sweep.
 *
 * Honesty: no fabricated placeId/review URL; a Google redirect is never a
 * "published review"; anonymous event tracking; AI metered + tenant-capped.
 */
@Module({
  imports: [DatabaseModule, LLMModule, UsageModule, ConfigModule, ScheduleModule.forRoot()],
  controllers: [ReviewCampaignController, ReviewPublicController],
  providers: [
    ReviewUrlService,
    ReviewCampaignService,
    ReviewPublicService,
    ReviewWritingService,
    ReviewKeywordsService,
    ReviewInsightsService,
    ReviewGrowthScheduler,
  ],
  exports: [ReviewCampaignService, ReviewKeywordsService, ReviewInsightsService, ReviewWritingService],
})
export class ReviewGrowthModule {}
