import { Controller, Get, UseGuards, Request, Query } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ApiQuery } from '@nestjs/swagger';

@ApiTags('dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('overview')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get dashboard overview' })
  @ApiQuery({ name: 'businessId', required: false })
  @ApiResponse({ status: 200, description: 'Dashboard overview retrieved' })
  async getOverview(@Request() req: any, @Query('businessId') businessId?: string) {
    return this.dashboardService.getOverview(req.user.tenantId, businessId);
  }

  @Get('activity')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get recent activity' })
  @ApiResponse({ status: 200, description: 'Recent activity retrieved' })
  async getActivity(@Request() req: any) {
    return this.dashboardService.getRecentActivity(req.user.tenantId);
  }
}
