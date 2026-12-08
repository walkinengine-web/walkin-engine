import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { BullModule } from '@nestjs/bull';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';
import { ExecutorModule } from '../executor/executor.module';

@Module({
  imports: [
    DatabaseModule,
    ExecutorModule,
    BullModule.registerQueue({
      name: 'tasks',
    }),
  ],
  controllers: [TasksController],
  providers: [TasksService],
  exports: [TasksService],
})
export class TasksModule {}
