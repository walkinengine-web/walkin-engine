import { Body, Controller, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { LlmChatService } from './llm-chat.service';
import { UserRole } from '@walkin/shared';
import { Roles } from '../auth/decorators/roles.decorator';

@ApiTags('LLM')
@Controller('llm')
export class LlmChatController {
  constructor(private readonly chat: LlmChatService) {}

  @Post('chat')
  @Roles(UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({
    summary:
      'WALKIN AI assistant — grounded growth chat. The reply is generated from the caller’s real workspace data; when the provider is not configured it returns ok:false with a truthful reason.',
  })
  handleChat(@Req() req: any, @Body() body: { message: string; history?: Array<{ role: string; content: string }>; businessId?: string }) {
    return this.chat.chat(req.tenantId, body);
  }
}
