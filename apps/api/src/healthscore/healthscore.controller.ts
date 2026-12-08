import { Controller, Get, Post, UseGuards, Request, Param, Query, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiParam } from '@nestjs/swagger';
import { HealthScoreService } from './healthscore.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';

@ApiTags('HealthScore')
@Controller('healthscore')
@UseGuards(JwtAuthGuard, RolesGuard)
export class HealthScoreController {
  constructor(private readonly healthScoreService: HealthScoreService) {}

  @Post(':businessId/compute')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Compute + persist the business health score (honest INSUFFICIENT_DATA handling)' })
  @ApiParam({ name: 'businessId' })
  @ApiQuery({ name: 'profileWeight', required: false })
  @ApiQuery({ name: 'reviewsWeight', required: false })
  @ApiQuery({ name: 'websiteWeight', required: false })
  @ApiQuery({ name: 'seoWeight', required: false })
  @ApiResponse({ status: 200, description: 'Health score or INSUFFICIENT_DATA' })
  compute(
    @Request() req: any,
    @Param('businessId') businessId: string,
    @Query('profileWeight') profileWeight?: string,
    @Query('reviewsWeight') reviewsWeight?: string,
    @Query('websiteWeight') websiteWeight?: string,
    @Query('seoWeight') seoWeight?: string,
  ) {
    const weights: Record<string, number> = {};
    if (profileWeight) weights.profile = parseFloat(profileWeight);
    if (reviewsWeight) weights.reviews = parseFloat(reviewsWeight);
    if (websiteWeight) weights.website = parseFloat(websiteWeight);
    if (seoWeight) weights.seo = parseFloat(seoWeight);
    const total = Object.values(weights).reduce((s, v) => s + v, 0);
    if (total > 0 && Math.abs(total - 1) > 0.001) {
      throw new BadRequestException('Custom weights must sum to 1.0');
    }
    return this.healthScoreService.compute(req.tenantId, businessId, weights);
  }

  @Get(':businessId/latest')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Latest persisted health score for a business' })
  @ApiParam({ name: 'businessId' })
  @ApiResponse({ status: 200, description: 'Latest health score record' })
  latest(@Request() req: any, @Param('businessId') businessId: string) {
    return this.healthScoreService.latest(req.tenantId, businessId);
  }
}
