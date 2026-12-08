import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';
import { ReviewCampaignService } from './review-campaign.service';
import { ReviewKeywordsService } from './review-keywords.service';
import { ReviewInsightsService } from './review-insights.service';

/**
 * Authed, tenant-scoped management surface for the GBP Review Growth Engine
 * (spec Phases 2/8/9/14). The global `JwtAuthGuard + TenantGuard +
 * RolesGuard` chain and the `BusinessScopeInterceptor` (foreign businessId →
 * 404) are applied in main.ts; this controller adds the admin role gate.
 *
 * `businessId` arrives via query on the list/insights/keywords/create routes
 * so the interceptor scopes it; campaign-id routes are scoped by tenantId
 * ownership in the service (a foreign id is a plain 404).
 */
@ApiTags('Review Growth')
@Controller('review-campaigns')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReviewCampaignController {
  constructor(
    private readonly campaigns: ReviewCampaignService,
    private readonly keywordSvc: ReviewKeywordsService,
    private readonly insightSvc: ReviewInsightsService,
  ) {}

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Create a review QR campaign for a business location (entitlement-gated)' })
  create(@Request() req: any, @Body() body: any) {
    return this.campaigns.create(req.tenantId, body?.businessId, body ?? {});
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'List campaigns for a business' })
  list(@Request() req: any, @Query('businessId') businessId: string, @Query('locationId') locationId?: string) {
    return this.campaigns.list(req.tenantId, businessId, locationId);
  }

  @Get('insights')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Weekly review insights for a business (idempotent, honest counts)' })
  insights(@Request() req: any, @Query('businessId') businessId: string, @Query('limit') limit?: string) {
    return this.insightSvc.list(req.tenantId, businessId, limit ? parseInt(limit, 10) : 8);
  }

  @Post('keywords')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Generate tiered local-SEO keyword suggestions as PENDING recommendations (deterministic + optional LLM refine)' })
  keywords(@Request() req: any, @Query('businessId') businessId: string, @Body() body?: { useLlm?: boolean }) {
    return this.keywordSvc.generateAndPersist(req.tenantId, businessId, { useLlm: body?.useLlm });
  }

  @Get(':id/analytics/csv')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'CSV export of the campaign analytics' })
  async analyticsCsv(@Request() req: any, @Param('id') id: string, @Res() res: Response, @Query('range') range?: string) {
    const csv = await this.campaigns.analyticsCsv(req.tenantId, id, (range as any) || '30d');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="review-campaign-${id}.csv"`);
    res.send(csv);
  }

  @Get(':id/analytics')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Campaign analytics — scans / landing / Google clicks, device split, confirmed reviews distinguished honestly' })
  analytics(@Request() req: any, @Param('id') id: string, @Query('range') range?: string) {
    return this.campaigns.analytics(req.tenantId, id, (range as any) || '30d');
  }

  @Get(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get one campaign (with entitlement state + public URL)' })
  get(@Request() req: any, @Param('id') id: string) {
    return this.campaigns.get(req.tenantId, id);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Update campaign branding / status / destination (re-resolves the Google link honestly)' })
  update(@Request() req: any, @Param('id') id: string, @Body() body: any) {
    return this.campaigns.update(req.tenantId, id, body ?? {});
  }

  @Get(':id/qr')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'QR outputs: ?format=svg (default) | png (binary download) | print (print sheet). Branding is rendered into the SVG.' })
  async qr(@Request() req: any, @Param('id') id: string, @Query('format') format: string, @Res() res: Response) {
    const out = await this.campaigns.qr(req.tenantId, id, (format as 'svg' | 'png' | 'print') || 'svg');
    if (format === 'png') {
      // out.png is a Buffer from qrcode.toBuffer — stream it as a download.
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', `attachment; filename="review-qr-${id}.png"`);
      res.send(Buffer.isBuffer(out.png) ? out.png : Buffer.from(out.png));
      return;
    }
    res.json(out);
  }
}
