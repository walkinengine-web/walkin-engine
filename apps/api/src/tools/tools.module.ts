import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ToolRegistry } from './tool-registry.service';
import { ToolExecutor } from './tool-executor.service';
import { ToolPolicyService } from './tool-policy.service';
import { GbpReportModule } from '../gbpreport/gbp-report.module';
import { SeoModule } from '../seo/seo.module';
import { OrchestratorModule } from '../orchestrator/orchestrator.module';
import { ApprovalsModule } from '../approvals/approvals.module';
import { UsageModule } from '../usage/usage.module';
import { LLMModule } from '../llm/llm.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { CitationsModule } from '../citations/citations.module';
import { ReviewGrowthModule } from '../review-growth/review-growth.module';
import { MockCrmProvider, MockNotificationProvider } from '../integrations/crm-notification-providers';

@Module({
  imports: [DatabaseModule, GbpReportModule, SeoModule, OrchestratorModule, ApprovalsModule, UsageModule, LLMModule, IntegrationsModule, CitationsModule, ReviewGrowthModule],
  providers: [ToolRegistry, ToolExecutor, ToolPolicyService, MockCrmProvider, MockNotificationProvider],
  exports: [ToolRegistry, ToolExecutor, ToolPolicyService],
})
export class ToolsModule {}
