import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { ScheduleModule } from '@nestjs/schedule';
import { AgentSchedulerService } from './agent-scheduler.service';
import { BackupScheduler } from './backup-scheduler';
import { SchedulerController } from './scheduler.controller';
import { DatabaseModule } from '../database/database.module';
import { ExecutorModule } from '../executor/executor.module';
import { ToolsModule } from '../tools/tools.module';
import { AutopilotModule } from '../autopilot/autopilot.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    DatabaseModule,
    ExecutorModule,
    ToolsModule,
    AutopilotModule,
    BullModule.registerQueue({
      name: 'tasks',
    }),
  ],
  controllers: [SchedulerController],
  providers: [AgentSchedulerService, BackupScheduler],
  exports: [AgentSchedulerService],
})
export class SchedulerModule {}
