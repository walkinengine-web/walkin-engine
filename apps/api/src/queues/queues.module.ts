import { Module, OnModuleInit } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { TaskProcessor } from './processors/task.processor';
import { NotificationProcessor } from './processors/notification.processor';
import { WebhookProcessor } from './processors/webhook.processor';
import { DatabaseModule } from '../database/database.module';
import { ExecutorModule } from '../executor/executor.module';
import { ToolsModule } from '../tools/tools.module';
import { AutopilotModule } from '../autopilot/autopilot.module';
import { UsageModule } from '../usage/usage.module';

@Module({
  imports: [
    DatabaseModule,
    ExecutorModule,
    ToolsModule,
    AutopilotModule,
    UsageModule,
    BullModule.registerQueue({
      name: 'tasks',
    }),
    BullModule.registerQueue({
      name: 'notifications',
    }),
    BullModule.registerQueue({
      name: 'webhooks',
    }),
  ],
  providers: [
    TaskProcessor,
    NotificationProcessor,
    WebhookProcessor,
  ],
  exports: [BullModule],
})
export class QueueModule implements OnModuleInit {
  onModuleInit() {
    console.log('Queue module initialized');
  }
}
