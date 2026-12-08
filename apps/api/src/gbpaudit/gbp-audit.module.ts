import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '../database/database.module';
import { GbpReportModule } from '../gbpreport/gbp-report.module';
import { SeoModule } from '../seo/seo.module';
import { GbpAuditController } from './gbp-audit.controller';
import { ProfileAuditService } from './profile-audit.service';
import { HealthScoreService } from './health-score.service';
import { GeoGridService } from './geo-grid.service';
import { SyncJobService } from './sync-job.service';
import { RecommendationService } from './recommendation.service';
import { GbpLocationService } from './gbp-location.service';
import { WebsiteAuditStoreService } from './website-audit-store.service';
import { GeoGridProviderWiring } from './geo-grid-provider-wiring';

@Module({
  imports: [ConfigModule, DatabaseModule, GbpReportModule, SeoModule],
  controllers: [GbpAuditController],
  providers: [
    ProfileAuditService,
    HealthScoreService,
    GeoGridService,
    SyncJobService,
    RecommendationService,
    GbpLocationService,
    WebsiteAuditStoreService,
    GeoGridProviderWiring,
  ],
  exports: [
    ProfileAuditService,
    HealthScoreService,
    GeoGridService,
    SyncJobService,
    RecommendationService,
    GbpLocationService,
    WebsiteAuditStoreService,
  ],
})
export class GbpAuditModule {}
