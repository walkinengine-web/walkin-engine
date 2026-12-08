import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LLMProviderService } from './llm-provider.service';
import { LlmChatController } from './llm-chat.controller';
import { LlmChatService } from './llm-chat.service';
import { DatabaseModule } from '../database/database.module';

/**
 * Guards (Jwt → Tenant → Roles) are applied globally in main.ts, so this
 * module only provides the Prisma access the chat service needs.
 */
@Module({
  imports: [ConfigModule, DatabaseModule],
  providers: [LLMProviderService, LlmChatService],
  controllers: [LlmChatController],
  exports: [LLMProviderService],
})
export class LLMModule {}
