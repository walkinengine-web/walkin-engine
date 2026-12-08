import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';
import { GbpLocationService } from './gbp-location.service';
import { ProfileAuditService } from './profile-audit.service';
import { HealthScoreService } from './health-score.service';
import { GeoGridService, GridSize } from './geo-grid.service';
import { SyncJobService } from './sync-job.service';
import { RecommendationService, RecommendationInput } from './recommendation.service';
import { WebsiteAuditStoreService } from './website-audit-store.service';
import { WebsiteAuditService } from '../gbpreport/website-audit.service';
import { RankCheckService } from '../seo/rank/rank-check.service';
import { PrismaService } from '../database/prisma.service';

const ADMINS = [UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN];

/**
 * GBP Audit + Local-SEO Intelligence controller (Modules A–M).
 *
 * Every route is tenant-scoped and guard-protected. The controller only
 * returns REAL data or an explicit honest state (UNAVAILABLE / NOT_CONFIGURED
 * / FAILED / INSUFFICIENT_DATA) — it never fabricates ranks, scores, or API
 * success. Providers that are not configured report their status honestly
 * through /rank/provider-status and /geo-grid/provider-status.
 */
@ApiTags('GBP Audit')
@Controller('gbp-audit')
@UseGuards(JwtAuthGuard, RolesGuard)
export class GbpAuditController {
  constructor(
    private readonly gbpLocation: GbpLocationService,
    private readonly profileAudit: ProfileAuditService,
    private readonly healthScore: HealthScoreService,
    private readonly geoGrid: GeoGridService,
    private readonly syncJob: SyncJobService,
    private readonly recommendation: RecommendationService,
    private readonly websiteStore: WebsiteAuditStoreService,
    private readonly websiteAuditService: WebsiteAuditService,
    private readonly rankCheck: RankCheckService,
    private readonly prisma: PrismaService,
  ) {}

  /** Resolve the JWT-scoped business id. */
  private biz(req: any): string {
    const id = req.business?.id;
    if (!id) throw new BadRequestException('No business is associated with this account');
    return id;
  }

  // ── Module A: raw GBP location (real Google data, honest failure states) ──
  @Get('location')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Fetch the raw GBP location for the connected profile (real Google data)' })
  @ApiResponse({ status: 200, description: 'Honest fetch result (connected / tokenError / fetchError / location)' })
  async fetchLocation(@Request() req: any) {
    return this.gbpLocation.fetchRawLocation(req.tenantId, this.biz(req));
  }

  // ── Module B: profile completion audit ──
  @Get('profile/:businessId')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Most recent profile completion audit' })
  @ApiParam({ name: 'businessId' })
  @ApiResponse({ status: 200, description: 'Latest persisted audit (or null when never run)' })
  getProfileAudit(@Request() req: any, @Param('businessId') businessId: string) {
    return this.profileAudit.getLatest(req.tenantId, businessId || this.biz(req));
  }

  @Post('profile/:businessId')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Run a live profile audit against the real GBP location and persist it' })
  @ApiParam({ name: 'businessId' })
  @ApiResponse({ status: 200, description: 'Completed / FAILED audit (never a fabricated 100)' })
  async runProfileAudit(@Request() req: any, @Param('businessId') businessId: string) {
    const bizId = businessId || this.biz(req);
    const fetched = await this.gbpLocation.fetchRawLocation(req.tenantId, bizId);
    return this.profileAudit.runAudit(
      req.tenantId,
      bizId,
      fetched.locationId || '',
      fetched.location,
      fetched.error,
    );
  }

  @Get('profile/:businessId/history')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Profile audit history' })
  @ApiParam({ name: 'businessId' })
  @ApiQuery({ name: 'limit', required: false })
  getProfileHistory(@Request() req: any, @Param('businessId') businessId: string, @Query('limit') limit?: string) {
    return this.profileAudit.getHistory(req.tenantId, businessId || this.biz(req), limit ? parseInt(limit, 10) : 10);
  }

  // ── Module H: local business health score (documented, weighted) ──
  @Get('health-score/:businessId')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Most recent local-business health score' })
  @ApiParam({ name: 'businessId' })
  getHealthScore(@Request() req: any, @Param('businessId') businessId: string) {
    return this.healthScore.getLatest(req.tenantId, businessId || this.biz(req));
  }

  @Post('health-score/:businessId')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Recompute the health score from persisted sub-sources and persist it' })
  @ApiParam({ name: 'businessId' })
  @ApiResponse({ status: 200, description: 'Score with INSUFFICIENT_DATA when fewer than two real sub-sources exist' })
  buildHealthScore(@Request() req: any, @Param('businessId') businessId: string) {
    return this.healthScore.buildAndPersist(req.tenantId, businessId || this.biz(req));
  }

  @Get('health-score/:businessId/history')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Health score history' })
  @ApiParam({ name: 'businessId' })
  getHealthHistory(@Request() req: any, @Param('businessId') businessId: string, @Query('limit') limit?: string) {
    return this.healthScore.getHistory(req.tenantId, businessId || this.biz(req), limit ? parseInt(limit, 10) : 10);
  }

  // ── Module C: website on-page audit (real fetch, never simulated) ──
  @Post('website/:businessId')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Run a live on-page audit of the business website and persist it' })
  @ApiParam({ name: 'businessId' })
  @ApiResponse({ status: 200, description: 'Real audit result (reachable/FAILED) + persistence id' })
  async runWebsiteAudit(@Request() req: any, @Param('businessId') businessId: string, @Body() body: { url?: string } = {}) {
    const bizId = businessId || this.biz(req);
    // Default to the business's own website (was: empty URL → "unreachable").
    const own = body?.url
      ? null
      : await this.prisma.client.business.findFirst({ where: { id: bizId, tenantId: req.tenantId }, select: { website: true } });
    const audit = await this.websiteAuditService.auditSite(body?.url || own?.website || undefined, undefined);
    const stored = await this.websiteStore.persist(req.tenantId, bizId, audit);
    return { audit, stored };
  }

  @Get('website/:businessId')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Most recent persisted website audit' })
  @ApiParam({ name: 'businessId' })
  getWebsiteAudit(@Request() req: any, @Param('businessId') businessId: string) {
    return this.websiteStore.getLatest(req.tenantId, businessId || this.biz(req));
  }

  // ── Module D: local keyword rank tracking (genuine, policy-compliant) ──
  @Get('rank/provider-status')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Honest rank provider configuration/entitlement status (configured ≠ authorized)' })
  @ApiResponse({ status: 200, description: 'DataForSEO status + geo-grid availability' })
  rankProviderStatus() {
    return this.rankCheck.getProviderStatus();
  }

  @Post('rank/check/:keywordId')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Run a real rank check for one keyword and persist the snapshot' })
  @ApiParam({ name: 'keywordId' })
  @ApiQuery({ name: 'country', required: false })
  @ApiQuery({ name: 'device', required: false })
  checkKeywordRank(
    @Request() req: any,
    @Param('keywordId') keywordId: string,
    @Query('country') country?: string,
    @Query('device') device?: string,
  ) {
    return this.rankCheck.checkKeywordRank(req.tenantId, this.biz(req), keywordId, { country, device });
  }

  @Post('rank/check-all/:businessId')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Run rank checks for all tracked keywords (partial failures allowed, no fabricated positions)' })
  @ApiParam({ name: 'businessId' })
  @ApiQuery({ name: 'country', required: false })
  @ApiQuery({ name: 'maxKeywords', required: false })
  checkAllTracked(
    @Request() req: any,
    @Param('businessId') businessId: string,
    @Query('country') country?: string,
    @Query('maxKeywords') maxKeywords?: string,
  ) {
    return this.rankCheck.checkAllTracked(req.tenantId, businessId || this.biz(req), {
      country,
      maxKeywords: maxKeywords ? parseInt(maxKeywords, 10) : undefined,
    });
  }

  // ── Module E: geo-grid rank heatmaps (honest UNAVAILABLE without a provider) ──
  @Get('geo-grid/provider-status')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Honest geo-grid provider availability (location-aware SERP support)' })
  @ApiResponse({ status: 200, description: 'Whether a location-aware SERP provider is configured' })
  geoGridProviderStatus() {
    return {
      configured: this.geoGrid.providerConfigured,
      note: this.geoGrid.providerConfigured
        ? 'A location-aware SERP provider is configured; geo-grid cells will be observed.'
        : 'NO VERIFIED LOCATION-AWARE SERP API AVAILABLE — cells render grey (UNAVAILABLE), not red. No rank data is fabricated.',
    };
  }

  @Post('geo-grid/:businessId')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Run a geo-grid rank check for a keyword (cells UNAVAILABLE when no location provider)' })
  @ApiParam({ name: 'businessId' })
  @ApiResponse({ status: 200, description: 'Grid run with per-cell honest status' })
  async runGeoGrid(
    @Request() req: any,
    @Param('businessId') businessId: string,
    @Body()
    body: {
      keywordId: string;
      keywordTerm?: string;
      center?: { latitude: number; longitude: number };
      gridSize?: number;
      targetUrl?: string;
      targetName?: string;
      checkDepth?: number;
    },
  ) {
    const bizId = businessId || this.biz(req);
    if (!body?.keywordId) throw new BadRequestException('keywordId is required');
    if (!body.center || typeof body.center.latitude !== 'number' || typeof body.center.longitude !== 'number') {
      throw new BadRequestException('center {latitude, longitude} is required');
    }
    const gridSize = ([3, 5, 7, 9] as GridSize[]).includes(body.gridSize as GridSize)
      ? (body.gridSize as GridSize)
      : 5;
    if (!body.keywordTerm) {
      // keywordTerm is required for honest grid persistence; derive from DB
      // when the caller supplies a valid keywordId but not the term.
      const kw = await this.prisma.client.keyword.findFirst({
        where: { id: body.keywordId, tenantId: req.tenantId, businessId: bizId },
      });
      if (!kw) throw new BadRequestException('keywordId not found for this business');
      body.keywordTerm = kw.term;
    }
    // Local Maps results carry no website, so the business name is the real
    // match signal — default targetName to the business name when not given.
    if (!body.targetName) {
      const biz = await this.prisma.client.business.findFirst({
        where: { id: bizId, tenantId: req.tenantId },
        select: { name: true, gbpAccountName: true },
      });
      body.targetName = biz?.gbpAccountName || biz?.name || undefined;
    }
    // The business's city/area label — the Serper places provider centres on
    // a named area in the query, not on raw coordinates.
    const areaRow = await this.prisma.client.business.findFirst({
      where: { id: bizId, tenantId: req.tenantId },
      select: { city: true, state: true, serviceArea: true },
    });
    return this.geoGrid.runGrid(req.tenantId, bizId, body.keywordId, body.keywordTerm, body.center, gridSize, {
      targetUrl: body.targetUrl,
      targetName: body.targetName,
      checkDepth: body.checkDepth,
      area: areaRow?.city ?? areaRow?.serviceArea ?? areaRow?.state ?? undefined,
    });
  }

  @Get('geo-grid/:businessId/latest')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Most recent geo-grid run for a keyword' })
  @ApiParam({ name: 'businessId' })
  @ApiQuery({ name: 'keywordId', required: true })
  getLatestGeoGrid(@Request() req: any, @Param('businessId') businessId: string, @Query('keywordId') keywordId: string) {
    if (!keywordId) throw new BadRequestException('keywordId is required');
    return this.geoGrid.getLatestGrid(req.tenantId, keywordId, businessId || this.biz(req));
  }

  // ── Module I: AI local-SEO recommendations (approval-gated, AI-labelled) ──
  @Get('recommendations/:businessId')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'List recommendations for the business (AI-generated, labelled)' })
  @ApiParam({ name: 'businessId' })
  @ApiQuery({ name: 'limit', required: false })
  listRecommendations(@Request() req: any, @Param('businessId') businessId: string, @Query('limit') limit?: string) {
    return this.recommendation.listByBusiness(req.tenantId, businessId || this.biz(req), limit ? parseInt(limit, 10) : 50);
  }

  @Post('recommendations/:businessId')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Create an AI recommendation in PENDING state (never auto-executed)' })
  @ApiParam({ name: 'businessId' })
  createRecommendation(@Request() req: any, @Param('businessId') businessId: string, @Body() input: RecommendationInput) {
    if (!input?.title || !input?.problem) throw new BadRequestException('title and problem are required');
    return this.recommendation.create({
      ...input,
      tenantId: req.tenantId,
      businessId: businessId || this.biz(req),
    });
  }

  @Post('recommendations/:id/approve')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Approve a recommendation (customer consent, records approver)' })
  @ApiParam({ name: 'id' })
  approveRecommendation(@Request() req: any, @Param('id') id: string) {
    const approvedBy = req.user?.id || req.userId || 'unknown';
    return this.recommendation.approve(id, req.tenantId, approvedBy);
  }

  @Post('recommendations/:id/reject')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Reject or dismiss a recommendation' })
  @ApiParam({ name: 'id' })
  @ApiQuery({ name: 'status', required: false })
  rejectRecommendation(@Request() req: any, @Param('id') id: string, @Query('status') status?: string) {
    const s = status === 'DISMISSED' ? 'DISMISSED' : 'REJECTED';
    return this.recommendation.reject(id, req.tenantId, s);
  }

  @Post('recommendations/:id/executed')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Mark an approved recommendation as executed with a result note' })
  @ApiParam({ name: 'id' })
  @ApiQuery({ name: 'result', required: false })
  markRecommendationExecuted(@Request() req: any, @Param('id') id: string, @Query('result') result?: string) {
    return this.recommendation.markExecuted(id, req.tenantId, result ?? 'Marked executed via API');
  }

  // ── Module M: background sync jobs (idempotent, retry/backoff, tenant-scoped) ──
  @Get('sync-jobs')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'List recent background sync jobs for the tenant' })
  @ApiQuery({ name: 'limit', required: false })
  listSyncJobs(@Request() req: any, @Query('limit') limit?: string) {
    return this.syncJob.list(req.tenantId, limit ? parseInt(limit, 10) : 20);
  }

  @Get('sync-jobs/latest')
  @Roles(...ADMINS)
  @ApiOperation({ summary: 'Most recent sync job of a given type' })
  @ApiQuery({ name: 'jobType', required: true })
  getLatestSyncJob(@Request() req: any, @Query('jobType') jobType?: string) {
    if (!jobType) throw new BadRequestException('jobType is required');
    return this.syncJob.getLatest(req.tenantId, jobType);
  }
}
