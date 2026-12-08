import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UserRole } from '@walkin/shared';
import { PrismaService } from '../database/prisma.service';
import { CitationsService } from './citations.service';

/**
 * §5.4 — NAP citation builder.
 *
 *   GET  /citations/audit?businessId=…       — run the audit, get the consistency score
 *   POST /citations/confirm/:directoryId      — owner confirms a listing (the
 *                                               no-credentials observation path)
 *
 * All routes are tenant-scoped (global JwtAuthGuard + RolesGuard; the
 * business row is always looked up by the caller's tenantId). No external
 * directory calls happen here — only what a configured source or the
 * owner's own confirmation supplies.
 */
@ApiTags('Citations')
@Controller('citations')
export class CitationsController {
  constructor(
    private readonly citations: CitationsService,
    private readonly prisma: PrismaService,
  ) {}

  private async biz(req: any, businessId?: string) {
    const id = businessId || req.businessId;
    if (!id) return null;
    return this.prisma.client.business.findFirst({ where: { id, tenantId: req.tenantId } });
  }

  @Get('audit')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Run the NAP citation audit for a business' })
  async audit(@Req() req: any, @Query('businessId') businessId?: string) {
    const business = await this.biz(req, businessId);
    if (!business) return { audit: null, error: 'businessId required (or no such business in this tenant)' };
    const audit = await this.citations.audit(req.tenantId, business);
    return { audit };
  }

  @Post('audit/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Run the NAP citation audit for a business (path param)' })
  async auditByBusinessId(@Req() req: any, @Param('businessId') businessId: string) {
    const business = await this.biz(req, businessId);
    if (!business) return { audit: null, error: 'No such business in this tenant' };
    const audit = await this.citations.audit(req.tenantId, business);
    return { audit };
  }

  @Get(':businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get full citation status for a business' })
  async status(@Req() req: any, @Param('businessId') businessId: string) {
    const business = await this.biz(req, businessId);
    if (!business) return { status: null, error: 'No such business in this tenant' };
    return this.citations.status(req.tenantId, business.id);
  }

  @Post(':businessId/build')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Re-seed citation baselines (build plan targets) for a business' })
  async build(@Req() req: any, @Param('businessId') businessId: string) {
    const business = await this.biz(req, businessId);
    if (!business) return { build: null, error: 'No such business in this tenant' };
    return this.citations.build(req.tenantId, business);
  }

  @Get(':businessId/score')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get the NAP consistency score for a business' })
  async score(@Req() req: any, @Param('businessId') businessId: string) {
    const business = await this.biz(req, businessId);
    if (!business) return { score: null, error: 'No such business in this tenant' };
    const result = await this.citations.status(req.tenantId, business.id);
    return {
      businessId: business.id,
      consistencyScore: result.consistencyScore,
      listed: result.listed,
      missing: result.missing,
      inconsistent: result.inconsistent,
    };
  }

  @Post('confirm/:directoryId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({
    summary: 'Owner confirms a directory listing (the no-credentials observation path)',
  })
  async confirm(
    @Req() req: any,
    @Param('directoryId') directoryId: string,
    @Query('businessId') queryBusinessId: string | undefined,
    @Body()
    body: {
      found: boolean;
      name?: string;
      phone?: string;
      address?: string;
      note?: string;
      businessId?: string;
    },
  ) {
    // businessId may come as a query param or in the body (mirror `audit`).
    const business = await this.biz(req, body.businessId || queryBusinessId);
    if (!business) return { ok: false, note: 'businessId required (or no such business in this tenant)' };
    return this.citations.confirmListing(req.tenantId, business.id, directoryId, body);
  }
}
