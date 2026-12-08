import { Global, Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { BusinessMemoryService } from './business-memory.service';
import { MemoryController } from './memory.controller';

@Global()
@Module({
  imports: [DatabaseModule],
  controllers: [MemoryController],
  providers: [BusinessMemoryService],
  exports: [BusinessMemoryService],
})
export class MemoryModule {}
