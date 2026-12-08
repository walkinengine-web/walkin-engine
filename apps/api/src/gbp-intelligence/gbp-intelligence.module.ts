import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { GbpAuditModule } from '../gbpaudit/gbp-audit.module';
import { GbpReportModule } from '../gbpreport/gbp-report.module';
import { GeoGridService } from '../gbpaudit/geo-grid.service';
import { GbpIntelligenceService } from './gbp-intelligence.service';
import { GbpIntelligenceController } from './gbp-intelligence.controller';

/**
 * Orchestrates the full intelligence pipeline (profile audit → website audit
 * → health score → recommendations) on top of the GbpAudit / GbpReport
 * service layers. Reuses their exported providers — no duplicated wiring.
 * DatabaseModule provides PrismaService directly to the orchestrator.
 */
@Module({
  imports: [DatabaseModule, GbpAuditModule, GbpReportModule],
  controllers: [GbpIntelligenceController],
  providers: [GbpIntelligenceService, GeoGridService],
  exports: [GbpIntelligenceService],
})
export class GbpIntelligenceModule {}
