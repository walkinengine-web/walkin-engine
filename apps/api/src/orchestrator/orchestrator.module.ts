import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { DatabaseModule } from '../database/database.module';
import { AutopilotModule } from '../autopilot/autopilot.module';
import { OrchestratorService } from './orchestrator.service';

@Module({
  imports: [DatabaseModule, AutopilotModule, BullModule.registerQueue({ name: 'tasks' })],
  providers: [OrchestratorService],
  exports: [OrchestratorService],
})
export class OrchestratorModule {}
