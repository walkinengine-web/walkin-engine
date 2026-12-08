import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { OnboardingService } from './onboarding.service';
import { OnboardingController } from './onboarding.controller';
import { DatabaseModule } from '../database/database.module';
import { AutopilotModule } from '../autopilot/autopilot.module';
import { ConsentModule } from '../consent/consent.module';

@Module({
  imports: [DatabaseModule, AutopilotModule, ConsentModule, BullModule.registerQueue({ name: 'tasks' })],
  controllers: [OnboardingController],
  providers: [OnboardingService],
  exports: [OnboardingService],
})
export class OnboardingModule {}
