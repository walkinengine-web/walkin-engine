import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { BullModule } from '@nestjs/bull';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { BusinessScopeInterceptor } from './common/interceptors/business-scope.interceptor';
import { TerminusModule } from '@nestjs/terminus';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';

import { DatabaseModule } from './database/database.module';
import { CredentialCipherModule } from './common/crypto/credential-cipher.module';
import { AuthModule } from './auth/auth.module';
import { TenantsModule } from './tenants/tenants.module';
import { UsersModule } from './users/users.module';
import { BusinessesModule } from './businesses/businesses.module';
import { LocationsModule } from './locations/locations.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { AgentsModule } from './agents/agents.module';
import { TasksModule } from './tasks/tasks.module';
import { QueueModule } from './queues/queues.module';
import { WorkflowsModule } from './workflows/workflows.module';
import { SeoModule } from './seo/seo.module';
import { ReputationModule } from './reputation/reputation.module';
import { MarketingModule } from './marketing/marketing.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { BillingModule } from './billing/billing.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ReportingModule } from './reporting/reporting.module';
import { AdminModule } from './admin/admin.module';
import { HealthModule } from './health/health.module';
import { ExecutorModule } from './executor/executor.module';
import { ToolsModule } from './tools/tools.module';
import { LLMModule } from './llm/llm.module';
import { HealthScoreModule } from './healthscore/healthscore.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { AutopilotModule } from './autopilot/autopilot.module';
import { OrchestratorModule } from './orchestrator/orchestrator.module';
import { GbpAuditModule } from './gbpaudit/gbp-audit.module';
import { ApprovalsModule } from './approvals/approvals.module';
import { ConsentModule } from './consent/consent.module';
import { GbpIntelligenceModule } from './gbp-intelligence/gbp-intelligence.module';
import { MemoryModule } from './memory/memory.module';
import { WebSearchModule } from './websearch/web-search.module';
import { CitationsModule } from './citations/citations.module';
import { CompetitorsModule } from './competitors/competitors.module';
import { ContentModule } from './content/content.module';
import { AuditModule } from './audit/audit.module';
import { ReviewGrowthModule } from './review-growth/review-growth.module';
import { BootstrapModule } from './bootstrap/bootstrap.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '.env.local', `.env.${process.env.NODE_ENV || 'development'}`] }),
    ScheduleModule.forRoot(),
    BullModule.forRoot({
      redis: { host: process.env.REDIS_HOST || 'localhost', port: parseInt(process.env.REDIS_PORT || '6379'), password: process.env.REDIS_PASSWORD || undefined },
    }),
    TerminusModule,
    // Abuse protection: 60 req/min/IP on every route (was unthrottled).
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
    DatabaseModule,
    CredentialCipherModule,
    AuthModule,
    TenantsModule,
    UsersModule,
    BusinessesModule,
    LocationsModule,
    IntegrationsModule,
    AgentsModule,
    TasksModule,
    QueueModule,
    WorkflowsModule,
    SeoModule,
    ReputationModule,
    MarketingModule,
    AnalyticsModule,
    BillingModule,
    NotificationsModule,
    ReportingModule,
    AdminModule,
    HealthModule,
    ExecutorModule,
    ToolsModule,
    LLMModule,
    OnboardingModule,
    SchedulerModule,
    AutopilotModule,
    OrchestratorModule,
    HealthScoreModule,
    DashboardModule,
    GbpAuditModule,
    ApprovalsModule,
    ConsentModule,
    MemoryModule,
    WebSearchModule,
    CitationsModule,
    CompetitorsModule,
    ContentModule,
    AuditModule,
    ReviewGrowthModule,
    BootstrapModule,
  ],
  providers: [
    // Global rate limit: applies to every route including unauthenticated ones.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Cross-tenant businessId writes/reads → 404 (see interceptor doc).
    { provide: APP_INTERCEPTOR, useClass: BusinessScopeInterceptor },
  ],
})
export class AppModule {}
