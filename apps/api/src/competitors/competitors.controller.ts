import { Controller, Get, Post, Param, Query, Body, UseGuards, Request, BadRequestException, NotFoundException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiParam, ApiBody } from '@nestjs/swagger';
import { CompetitorWatchService } from './competitor-watch.service';
import { PrismaService } from '../database/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';

@ApiTags('Competitors')
@Controller('competitors')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CompetitorsController {
  constructor(
    private readonly watchService: CompetitorWatchService,
    private readonly prisma: PrismaService,
  ) {}

  @Get(':businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'List tracked competitors for a business (honest list — only seeded/observed competitors are returned)' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'Competitors list' })
  listCompetitors(@Request() req: any, @Param('businessId') businessId: string) {
    return this.watchService.listCompetitors(req.tenantId, businessId);
  }

  @Post('discover/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Discover competitors from SERP results for tracked keywords (observed-only — no assumed businesses)' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiQuery({ name: 'keywordId', required: false })
  @ApiQuery({ name: 'maxPerKeyword', required: false })
  @ApiBody({ required: false, schema: { type: 'object', properties: { country: { type: 'string' }, device: { type: 'string' } } } })
  @ApiResponse({ status: 201, description: 'Discovered competitors stored (source=SERP_RESULT)' })
  async discoverCompetitors(
    @Request() req: any,
    @Param('businessId') businessId: string,
    @Query('keywordId') keywordId?: string,
    @Query('maxPerKeyword') maxPerKeyword?: string,
    @Body() body?: { country?: string; device?: string },
  ) {
    const tenantId = req.tenantId;
    const bid = businessId || req.business?.id;
    if (!bid) throw new BadRequestException('Business ID is required');

    // Delegate to the watch service, which already knows how to diff — but
    // this endpoint adds SERP-derived competitors to the watch database.
    const max = maxPerKeyword ? parseInt(maxPerKeyword) : 5;
    const result = await this.watchService.discoverCompetitors(tenantId, bid, {
      keywordId,
      maxPerKeyword: max,
      country: body?.country || 'IN',
      device: body?.device || 'desktop',
    });
    return result;
  }

  @Post(':businessId/analyze')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Run a full competitive analysis (watch diff + ranking comparison + recommendations)' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiQuery({ name: 'persist', required: false, description: 'Persist recommendations + memory (default true)' })
  @ApiResponse({ status: 200, description: 'Full competitive analysis report' })
  analyzeCompetitors(@Request() req: any, @Param('businessId') businessId: string, @Query('persist') persist?: string) {
    const tenantId = req.tenantId;
    const bid = businessId || req.business?.id;
    if (!bid) throw new BadRequestException('Business ID is required');
    return this.watchService.runWatch(tenantId, bid, { persist: persist !== 'false' });
  }

  @Get(':businessId/report')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Generate a comparison report (read-only — no side effects)' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'Competitive comparison report' })
  competitorReport(@Request() req: any, @Param('businessId') businessId: string) {
    const tenantId = req.tenantId;
    const bid = businessId || req.business?.id;
    if (!bid) throw new BadRequestException('Business ID is required');
    return this.watchService.runWatch(tenantId, bid, { persist: false });
  }
}
