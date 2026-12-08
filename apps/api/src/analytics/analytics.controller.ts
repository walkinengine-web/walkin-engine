import { Controller, Get, UseGuards, Request, Param } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam } from '@nestjs/swagger';
import { AnalyticsService } from './analytics.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';

@ApiTags('Analytics')
@Controller('analytics')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('overview/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get analytics overview' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'Analytics overview retrieved successfully' })
  getOverview(@Request() req: any, @Param('businessId') businessId: string) {
    return this.analyticsService.getAnalyticsOverview(req.tenantId, businessId);
  }

  @Get('tasks/:businessId')
  @ApiOperation({ summary: 'Get task analytics' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'Task analytics retrieved successfully' })
  getTaskAnalytics(@Request() req: any, @Param('businessId') businessId: string) {
    return this.analyticsService.getTaskAnalytics(req.tenantId, businessId);
  }

  @Get('agents/:businessId')
  @ApiOperation({ summary: 'Get agent performance' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'Agent performance retrieved successfully' })
  getAgentPerformance(@Request() req: any, @Param('businessId') businessId: string) {
    return this.analyticsService.getAgentPerformance(req.tenantId, businessId);
  }
}
