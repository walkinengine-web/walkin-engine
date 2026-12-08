import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { HealthScoreController } from './healthscore.controller';
import { HealthScoreService } from './healthscore.service';

@Module({
  imports: [DatabaseModule],
  controllers: [HealthScoreController],
  providers: [HealthScoreService],
  exports: [HealthScoreService],
})
export class HealthScoreModule {}
