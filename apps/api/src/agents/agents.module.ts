import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AgentsController } from './agents.controller';
import { AgentsService } from './agents.service';
import { UsageModule } from '../usage/usage.module';

@Module({
  imports: [DatabaseModule, UsageModule],
  controllers: [AgentsController],
  providers: [AgentsService],
  exports: [AgentsService],
})
export class AgentsModule {}
