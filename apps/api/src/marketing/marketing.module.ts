import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AutopilotModule } from '../autopilot/autopilot.module';
import { MarketingController } from './marketing.controller';
import { MarketingService } from './marketing.service';

@Module({
  imports: [DatabaseModule, AutopilotModule],
  controllers: [MarketingController],
  providers: [MarketingService],
  exports: [MarketingService],
})
export class MarketingModule {}
