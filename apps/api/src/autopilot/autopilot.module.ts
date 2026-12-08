import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { ScheduleModule } from '@nestjs/schedule';
import { DatabaseModule } from '../database/database.module';
import { GbpAuditModule } from '../gbpaudit/gbp-audit.module';
import { GbpIntelligenceModule } from '../gbp-intelligence/gbp-intelligence.module';
import { SeoModule } from '../seo/seo.module';
import { GbpReviewsPostsModule } from '../integrations/gbp-reviews-posts.module';
import { ConsentModule } from '../consent/consent.module';
import { ApprovalsModule } from '../approvals/approvals.module';
import { LLMModule } from '../llm/llm.module';
import { UsageModule } from '../usage/usage.module';
import { CitationsModule } from '../citations/citations.module';
import { AutopilotService } from './autopilot.service';
import { GbpCycleService } from './gbp-cycle.service';
import { GbpPlanService } from './gbp-plan.service';
import { GbpLoopService } from './gbp-loop.service';
import { GbpCycleController } from './gbp-cycle.controller';
import { GbpCycleScheduler } from './gbp-cycle.scheduler';
import { CompetitorWatchScheduler } from '../competitors/competitor-watch.scheduler';
import { PostSchedulerService } from './post-scheduler.service';
import { PostSchedulerCron } from './post-scheduler.cron';

@Module({
  imports: [
    DatabaseModule,
    GbpAuditModule,
    GbpIntelligenceModule,
    SeoModule,
    GbpReviewsPostsModule,
    ConsentModule,
    ApprovalsModule,
    LLMModule,
    UsageModule,
    CitationsModule,
    ScheduleModule.forRoot(),
    BullModule.registerQueue({ name: 'tasks' }),
  ],
  controllers: [GbpCycleController],
  providers: [
    AutopilotService,
    GbpPlanService,
    GbpCycleService,
    GbpLoopService,
    GbpCycleScheduler,
    CompetitorWatchScheduler,
    PostSchedulerService,
    PostSchedulerCron,
  ],
  exports: [AutopilotService, GbpCycleService, GbpPlanService, GbpLoopService, PostSchedulerService],
})
export class AutopilotModule {}
