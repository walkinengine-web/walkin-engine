import { Controller, Get, Post, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiParam } from '@nestjs/swagger';
import { ReputationService } from './reputation.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';

@ApiTags('Reputation')
@Controller('reputation')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReputationController {
  constructor(private readonly reputationService: ReputationService) {}

  @Get('reviews')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get reviews' })
  @ApiQuery({ name: 'businessId', required: false })
  @ApiQuery({ name: 'locationId', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Reviews retrieved successfully' })
  getReviews(@Request() req: any, @Query('businessId') businessId?: string, @Query('locationId') locationId?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.reputationService.getReviews(req.tenantId, businessId, locationId, page ? parseInt(page) : 1, limit ? parseInt(limit) : 20);
  }

  @Get('overview/:businessId')
  @ApiOperation({ summary: 'Get reputation overview' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'Reputation overview retrieved successfully' })
  getReputationOverview(@Request() req: any, @Param('businessId') businessId: string) {
    return this.reputationService.getReputationOverview(req.tenantId, businessId);
  }

  @Get('stats/:businessId')
  @ApiOperation({ summary: 'Get review statistics' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'Review stats retrieved successfully' })
  getReviewStats(@Request() req: any, @Param('businessId') businessId: string) {
    return this.reputationService.getReviewStats(req.tenantId, businessId);
  }

  @Post('reviews/:reviewId/reply')
  @ApiOperation({ summary: 'Reply to a review' })
  @ApiParam({ name: 'reviewId', description: 'Review ID' })
  @ApiResponse({ status: 200, description: 'Reply posted successfully' })
  replyToReview(@Request() req: any, @Param('reviewId') reviewId: string, @Body() body: { response: string }) {
    return this.reputationService.createReviewReply(req.tenantId, reviewId, body.response, req.user?.userId || req.user?.sub);
  }
}
