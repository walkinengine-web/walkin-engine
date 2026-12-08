import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '../database/database.module';
import { SeoController } from './seo.controller';
import { SeoService } from './seo.service';
import { DataForSeoProvider } from './rank/dataforseo.provider';
import { SerperProvider } from './rank/serper.provider';
import { SerperLocalProvider } from './rank/serper-local.provider';
import { RankCheckService } from './rank/rank-check.service';
import { BrowserPool } from './rank/browser-pool';
import { GoogleMapsBrowserProvider } from './rank/google-maps-browser.provider';
import { DataForSeoLocalProvider } from './rank/dataforseo-local.provider';
import { LocalRankService } from './rank/local-rank.service';
import { GeoGridService } from '../gbpaudit/geo-grid.service';
import { UsageModule } from '../usage/usage.module';
import { PublicRankController } from './public-rank.controller';
import { PublicRankCheckerService } from './rank/public-rank-checker.service';

@Module({
  imports: [ConfigModule, DatabaseModule, UsageModule],
  controllers: [SeoController, PublicRankController],
  providers: [SeoService, DataForSeoProvider, SerperProvider, SerperLocalProvider, RankCheckService, BrowserPool, GoogleMapsBrowserProvider, DataForSeoLocalProvider, LocalRankService, GeoGridService, PublicRankCheckerService],
  exports: [SeoService, RankCheckService, DataForSeoProvider, SerperProvider, SerperLocalProvider, BrowserPool, GoogleMapsBrowserProvider, DataForSeoLocalProvider, LocalRankService, GeoGridService, PublicRankCheckerService],
})
export class SeoModule {}
