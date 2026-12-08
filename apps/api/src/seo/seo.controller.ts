import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Request, BadRequestException, NotFoundException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiParam } from '@nestjs/swagger';
import { SeoService } from './seo.service';
import { RankCheckService } from './rank/rank-check.service';
import { LocalRankService } from './rank/local-rank.service';
import { GeoGridService } from '../gbpaudit/geo-grid.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';
import type { GridSize } from '../gbpaudit/geo-grid.service';

@ApiTags('SEO')
@Controller('seo')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SeoController {
  constructor(
    private readonly seoService: SeoService,
    private readonly rankCheckService: RankCheckService,
    private readonly localRankService: LocalRankService,
    private readonly geoGridService: GeoGridService,
  ) {}

  @Get('keywords')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get keywords' })
  @ApiQuery({ name: 'businessId', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Keywords retrieved successfully' })
  getKeywords(@Request() req: any, @Query('businessId') businessId?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.seoService.getKeywords(req.tenantId, businessId, page ? parseInt(page) : 1, limit ? parseInt(limit) : 20);
  }

  @Post('keywords')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Create keyword' })
  @ApiResponse({ status: 201, description: 'Keyword created successfully' })
  createKeyword(@Request() req: any, @Body() data: any) {
    const businessId = req.business?.id || data.businessId;
    if (!businessId) throw new BadRequestException('Business ID is required');
    if (typeof data?.term !== 'string' || !data.term.trim()) throw new BadRequestException('term is required');
    return this.seoService.createKeyword(req.tenantId, businessId, data);
  }

  @Get('rankings')
  @ApiOperation({ summary: 'Get ranking snapshots' })
  @ApiQuery({ name: 'businessId', required: false })
  @ApiQuery({ name: 'keywordId', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Rankings retrieved successfully' })
  getRankings(@Request() req: any, @Query('businessId') businessId?: string, @Query('keywordId') keywordId?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.seoService.getRankingSnapshots(req.tenantId, businessId, keywordId, page ? parseInt(page) : 1, limit ? parseInt(limit) : 20);
  }

  @Get('overview/:businessId')
  @ApiOperation({ summary: 'Get SEO overview for a business' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'SEO overview retrieved successfully' })
  getSeoOverview(@Request() req: any, @Param('businessId') businessId: string) {
    return this.seoService.getSeoOverview(req.tenantId, businessId);
  }

  @Get('competitors/:businessId')
  @ApiOperation({ summary: 'Get competitors for a business' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'Competitors retrieved successfully' })
  getCompetitors(@Request() req: any, @Param('businessId') businessId: string) {
    return this.seoService.getCompetitors(req.tenantId, businessId);
  }

  @Get('rank/provider-status')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Honest rank-provider configuration/entitlement status' })
  @ApiResponse({ status: 200, description: 'Provider status (configured ≠ authorized)' })
  getRankProviderStatus() {
    return this.rankCheckService.getProviderStatus();
  }

  @Post('rank/check-gbp/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Customer pastes their Google Maps/GBP link (or just a search term) and gets a live local-rank observation, persisted to their business' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiResponse({ status: 200, description: 'Honest local-rank observation (OBSERVED / NOT_FOUND / named unavailable) + the persisted snapshot id' })
  checkGbpRank(
    @Request() req: any,
    @Param('businessId') businessId: string,
    @Body() body: { url?: string; name?: string; term?: string; area?: string; depth?: number },
  ) {
    const bid = businessId || req.business?.id;
    if (!bid) throw new BadRequestException('Business ID is required');
    return this.rankCheckService.checkGbpRank(req.tenantId, bid, {
      url: body?.url,
      name: body?.name,
      term: body?.term,
      area: body?.area,
      depth: typeof body?.depth === 'number' ? body.depth : undefined,
    });
  }

  @Post('rank/check/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Run real rank checks for all tracked keywords of a business (independent, partial failures allowed)' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiQuery({ name: 'country', required: false })
  @ApiQuery({ name: 'device', required: false })
  @ApiQuery({ name: 'maxKeywords', required: false })
  @ApiResponse({ status: 200, description: 'Per-keyword honest statuses + counts' })
  checkRankByBusiness(
    @Request() req: any,
    @Param('businessId') businessId: string,
    @Query('country') country?: string,
    @Query('device') device?: string,
    @Query('maxKeywords') maxKeywords?: string,
  ) {
    return this.rankCheckService.checkAllTracked(req.tenantId, businessId, {
      country,
      device,
      maxKeywords: maxKeywords ? parseInt(maxKeywords) : undefined,
    });
  }

  @Post('rank/check-all/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Force recheck all tracked keywords for a business (alias for /check/:businessId with fresh pull)' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiQuery({ name: 'country', required: false })
  @ApiQuery({ name: 'device', required: false })
  @ApiQuery({ name: 'maxKeywords', required: false })
  @ApiResponse({ status: 200, description: 'Per-keyword honest statuses + counts' })
  forceRecheckAll(
    @Request() req: any,
    @Param('businessId') businessId: string,
    @Query('country') country?: string,
    @Query('device') device?: string,
    @Query('maxKeywords') maxKeywords?: string,
  ) {
    // Identical behaviour to /check/:businessId — the route alias makes the
    // public surface match the task spec exactly.
    return this.rankCheckService.checkAllTracked(req.tenantId, businessId, {
      country,
      device,
      maxKeywords: maxKeywords ? parseInt(maxKeywords) : undefined,
    });
  }

  @Get('rankings/:businessId')
  @ApiOperation({ summary: 'Get ranking history for a business' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiQuery({ name: 'keywordId', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Ranking history retrieved successfully' })
  getRankingsByBusiness(@Request() req: any, @Param('businessId') businessId: string, @Query('keywordId') keywordId?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.seoService.getRankingSnapshots(req.tenantId, businessId, keywordId, page ? parseInt(page) : 1, limit ? parseInt(limit) : 50);
  }

  // ── Local (Google Maps) rank — REAL browser-observed positions ─────────
  // These use a live Google Maps search (headless Chrome/Edge), not the
  // DataForSEO website SERP path, so they answer "where does my GBP actually
  // land when someone searches locally." Positions are observed, never made up.

  @Get('local-rank/provider-status')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Whether the local-rank browser source (Google Maps) is available' })
  @ApiResponse({ status: 200, description: 'Browser local-rank availability (configured ≠ guaranteed; Google may block)' })
  getLocalRankProviderStatus() {
    return this.localRankService.getProviderStatus();
  }

  @Post('local-rank/check/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Run a real Google Maps local rank check for a business and persist the observation' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  async checkLocalRank(
    @Request() req: any,
    @Param('businessId') businessId: string,
    @Body() body: { term?: string; depth?: number; center?: { latitude: number; longitude: number }; targetNames?: string[] } = {},
  ) {
    const bid = businessId || req.business?.id;
    if (!bid) throw new BadRequestException('Business ID is required');
    return this.localRankService.checkLocalRank(req.tenantId, bid, {
      term: body.term,
      depth: body.depth,
      center: body.center,
      targetNames: body.targetNames,
    });
  }

  @Post('local-rank/check-all/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Run Google Maps local rank checks for all tracked keywords (independent, partial failures allowed)' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiQuery({ name: 'depth', required: false })
  @ApiQuery({ name: 'maxKeywords', required: false })
  checkAllLocalTracked(
    @Request() req: any,
    @Param('businessId') businessId: string,
    @Query('depth') depth?: string,
    @Query('maxKeywords') maxKeywords?: string,
  ) {
    const bid = businessId || req.business?.id;
    if (!bid) throw new BadRequestException('Business ID is required');
    return this.localRankService.checkAllTracked(req.tenantId, bid, {
      depth: depth ? parseInt(depth, 10) : undefined,
      maxKeywords: maxKeywords ? parseInt(maxKeywords, 10) : undefined,
    });
  }

  // ── Geo-grid rank (DataForSEO local/maps) ───────────────────────────────
  @Get('local-rank/geo-grid/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get the latest geo-grid results for a business (all keywords)' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiQuery({ name: 'keywordId', required: false })
  @ApiResponse({ status: 200, description: 'Latest geo-grid run (cells with real or unavailable positions — never fabricated)' })
  getGeoGrid(
    @Request() req: any,
    @Param('businessId') businessId: string,
    @Query('keywordId') keywordId?: string,
  ) {
    return this.geoGridService.getLatestGrid(req.tenantId, keywordId ?? '', businessId);
  }

  @Post('local-rank/geo-grid/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Run a new geo-grid rank check for a tracked keyword (requires a location-aware provider)' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  @ApiQuery({ name: 'keywordId', required: true, description: 'Keyword ID to check' })
  @ApiQuery({ name: 'keywordTerm', required: false, description: 'Override search term (defaults to keyword.term)' })
  @ApiQuery({ name: 'gridSize', required: false, description: '3 | 5 | 7 | 9 (default 5)' })
  @ApiQuery({ name: 'depth', required: false, description: 'SERP depth, default 20' })
  @ApiResponse({ status: 200, description: 'Geo-grid run with per-cell honest positions or UNAVAILABLE' })
  async runGeoGrid(
    @Request() req: any,
    @Param('businessId') businessId: string,
    @Query('keywordId') keywordId?: string,
    @Query('keywordTerm') keywordTerm?: string,
    @Query('gridSize') gridSize?: string,
    @Query('depth') depth?: string,
  ) {
    const tenantId = req.tenantId;
    const bid = businessId || req.business?.id;
    if (!bid) throw new BadRequestException('Business ID is required');

    const size: GridSize = ['3', '5', '7', '9'].includes(gridSize || '') ? parseInt(gridSize!) as GridSize : 5;

    // Resolve keyword + business center via the rank-check service.
    const keyword = await this.rankCheckService.getKeywordForGeoGrid(tenantId, bid, keywordId);
    if (!keyword) throw new NotFoundException('Keyword not found');

    // The business's city/area label — the location-aware provider (Serper
    // places) centres on a named area embedded in the query, not on raw
    // coordinates, so this is what makes per-cell observations land in the
    // right region.
    const area = await this.rankCheckService.getBusinessCity(tenantId, bid);

    const term = keywordTerm || keyword.term;
    const center = keyword.latitude && keyword.longitude
      ? { latitude: keyword.latitude, longitude: keyword.longitude }
      : { latitude: 0, longitude: 0 };

    const result = await this.geoGridService.runGrid(
      tenantId,
      bid,
      keyword.id,
      term,
      center,
      size,
      { checkDepth: depth ? parseInt(depth) : 20, area },
    );

    return result;
  }
}
