import { Module } from '@nestjs/common';
import { GbpReportService } from './gbp-report.service';
import { WebsiteAuditService } from './website-audit.service';

@Module({
  providers: [GbpReportService, WebsiteAuditService],
  exports: [GbpReportService, WebsiteAuditService],
})
export class GbpReportModule {}
