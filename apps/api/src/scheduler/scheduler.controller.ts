import { Controller, Get, Post, Body, UseGuards, Request, Query, Param } from '@nestjs/common';
import { AgentSchedulerService } from './agent-scheduler.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';

@ApiTags('scheduler')
@Controller('scheduler')
export class SchedulerController {
  constructor(private readonly schedulerService: AgentSchedulerService) {}

  @Get('agents/status')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get all agent statuses' })
  async getAgentStatuses(@Request() req: any) {
    return this.schedulerService.getAgentRunStatus(req.user.tenantId);
  }

  @Post('agents/run')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Manually trigger an agent run' })
  async triggerAgentRun(@Request() req: any, @Body() body: { agentCode: string; input?: Record<string, unknown> }) {
    const task = await this.schedulerService.triggerAgentRun(req.user.tenantId, body.agentCode, body.input);
    return { success: true, data: task };
  }

  @Get('tasks/recent')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get recent scheduled tasks' })
  async getRecentTasks(@Request() req: any, @Query('limit') limit?: number) {
    return this.schedulerService.getAgentRunStatus(req.user.tenantId);
  }
}
