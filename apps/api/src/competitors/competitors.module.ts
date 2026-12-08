import { Global, Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { GbpAuditModule } from '../gbpaudit/gbp-audit.module';
import { CompetitorWatchService } from './competitor-watch.service';
import { CompetitorsController } from './competitors.controller';

/**
 * §5.6 — competitor watch. Global so the autopilot scheduler and the
 * gbp-cycle controller can inject the service without re-importing the
 * module from everywhere (same wiring as the web-search / memory modules).
 * Audit + Memory are global too; only RecommendationService needs the
 * GbpAuditModule import.
 */
@Global()
@Module({
  imports: [DatabaseModule, GbpAuditModule],
  controllers: [CompetitorsController],
  providers: [CompetitorWatchService],
  exports: [CompetitorWatchService],
})
export class CompetitorsModule {}
