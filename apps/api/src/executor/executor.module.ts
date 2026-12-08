import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { LLMModule } from '../llm/llm.module';
import { ToolsModule } from '../tools/tools.module';
import { AgentExecutorService } from './agent-executor.service';

@Module({
  imports: [DatabaseModule, LLMModule, ToolsModule],
  providers: [AgentExecutorService],
  exports: [AgentExecutorService],
})
export class ExecutorModule {}
