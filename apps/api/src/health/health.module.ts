import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { RedisHealthService } from './redis-health.service';
import { DatabaseModule } from '../database/database.module';
import { QueueModule } from '../queues/queues.module';

@Module({
  imports: [TerminusModule, DatabaseModule, QueueModule],
  controllers: [HealthController],
  providers: [HealthService, RedisHealthService],
  exports: [HealthService, RedisHealthService],
})
export class HealthModule {}
