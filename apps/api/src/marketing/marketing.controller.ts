import { Controller, Get, Post, Put, Body, Param, Query, UseGuards, Request, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiParam } from '@nestjs/swagger';
import { MarketingService } from './marketing.service';
import { PostSchedulerService } from '../autopilot/post-scheduler.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';

@ApiTags('Marketing')
@Controller('marketing')
@UseGuards(JwtAuthGuard, RolesGuard)
export class MarketingController {
  constructor(
    private readonly marketingService: MarketingService,
    private readonly postScheduler: PostSchedulerService,
  ) {}

  @Get('posts')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get marketing posts' })
  @ApiQuery({ name: 'businessId', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Posts retrieved successfully' })
  getPosts(@Request() req: any, @Query('businessId') businessId?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.marketingService.getPosts(req.tenantId, businessId, page ? parseInt(page) : 1, limit ? parseInt(limit) : 20);
  }

  @Post('posts')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Create a post' })
  @ApiResponse({ status: 201, description: 'Post created successfully' })
  createPost(@Request() req: any, @Body() data: any) {
    const businessId = req.business?.id || data.businessId;
    if (!businessId) throw new BadRequestException('Business ID is required');
    return this.marketingService.createPost(req.tenantId, businessId, data);
  }

  @Post('posts/:postId/publish')
  @ApiOperation({ summary: 'Publish a post (GBP posts go through the real v4 publisher)' })
  @ApiParam({ name: 'postId', description: 'Post ID' })
  @ApiResponse({ status: 200, description: 'Post published successfully' })
  async publishPost(@Request() req: any, @Param('postId') postId: string) {
    const post = await this.marketingService.getPostForPublish(req.tenantId, postId);
    // GBP/GOOGLE posts are a real external write: the honest v4 publisher
    // (plan gate + connection + approval), never a local status flip.
    if (post && ['GBP', 'GOOGLE'].includes(post.platform)) {
      const res = await this.postScheduler.publishOne(req.tenantId, postId);
      return { published: res.published, status: res.status, note: res.note, post };
    }
    // Non-GBP posts (in-app marketing posts) keep the local-only publish.
    const updated = await this.marketingService.publishPost(req.tenantId, postId);
    return { published: true, status: 'PUBLISHED', note: 'Local post published.', post: updated };
  }

  @Get('overview/:businessId')
  @ApiOperation({ summary: 'Get marketing overview' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'Marketing overview retrieved successfully' })
  getMarketingOverview(@Request() req: any, @Param('businessId') businessId: string) {
    return this.marketingService.getMarketingOverview(req.tenantId, businessId);
  }

  @Get('leads')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get CRM leads' })
  @ApiQuery({ name: 'businessId', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'CRM leads retrieved successfully' })
  getCrmLeads(@Request() req: any, @Query('businessId') businessId?: string, @Query('status') status?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.marketingService.getCrmLeads(req.tenantId, businessId, status, page ? parseInt(page) : 1, limit ? parseInt(limit) : 20);
  }

  @Post('leads')
  @ApiOperation({ summary: 'Create a CRM lead' })
  @ApiResponse({ status: 201, description: 'CRM lead created successfully' })
  createCrmLead(@Request() req: any, @Body() data: any) {
    const businessId = req.business?.id || data.businessId;
    if (!businessId) throw new BadRequestException('Business ID is required');
    return this.marketingService.createCrmLead(req.tenantId, businessId, data);
  }

  @Put('leads/:leadId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Update a CRM lead (status pipeline move, notes, tags)' })
  updateCrmLead(@Request() req: any, @Param('leadId') leadId: string, @Body() data: any) {
    return this.marketingService.updateCrmLead(req.tenantId, leadId, data);
  }
}
