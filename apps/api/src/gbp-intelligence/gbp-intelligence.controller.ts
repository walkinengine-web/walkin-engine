import { BadRequestException, Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { UserRole } from '@walkin/shared';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { GbpIntelligenceService } from './gbp-intelligence.service';

/**
 * GBP Intelligence API (Modules B/C/E/H/I).
 *
 * All data returned here is computed from live Google / provider data and
 * honestly labelled. Where a source is missing the response says so
 * ("Not Connected", "Data Unavailable") — it never invents a number.
 * Customers see plain outcomes; internal agent/provider machinery is
 * not surfaced.
 */
@Controller('gbp-intelligence')
@UseGuards(JwtAuthGuard, RolesGuard)
export class GbpIntelligenceController {
  constructor(private readonly service: GbpIntelligenceService) {}

  /** Resolve the business: explicit body/query param wins, else the session's business. */
  private businessId(req: any, explicit?: string): string {
    const id = explicit || req.business?.id;
    if (!id) throw new BadRequestException('Business not identified — pass businessId or set a session business.');
    return id;
  }

  @Post('run/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async run(@Req() req: any, @Param('businessId') businessId: string, @Body() body: { force?: boolean }) {
    const id = this.businessId(req, businessId);
    return this.service.run(req.tenantId, id, { force: body?.force });
  }

  @Get(':businessId/latest')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async latest(@Req() req: any, @Param('businessId') businessId: string) {
    const id = this.businessId(req, businessId);
    return this.service.latestRun(req.tenantId, id);
  }

  @Get('recommendations/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async listRecommendations(@Req() req: any, @Param('businessId') businessId: string, @Query('status') status?: string) {
    const id = this.businessId(req, businessId);
    const list = await this.service.listRecommendations(req.tenantId, id, status);
    return { recommendations: list };
  }

  @Post('recommendations/:businessId/:id/approve')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async approve(@Req() req: any, @Param('businessId') businessId: string, @Param('id') id: string) {
    const bid = this.businessId(req, businessId);
    return this.service.approveRecommendation(id, req.tenantId, bid, req.user?.id as string);
  }

  @Post('recommendations/:businessId/:id/reject')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async reject(@Req() req: any, @Param('businessId') businessId: string, @Param('id') id: string, @Body() body?: { action?: string }) {
    const bid = this.businessId(req, businessId);
    const action = body?.action === 'DISMISSED' ? 'DISMISSED' : 'REJECTED';
    return this.service.rejectRecommendation(id, req.tenantId, bid, action);
  }

  @Post('geo-grid/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async geoGrid(@Req() req: any, @Param('businessId') businessId: string, @Body() body: { keywordId: string; gridSize?: number; targetUrl?: string; checkDepth?: number }) {
    const bid = this.businessId(req, businessId);
    return this.service.runGeoGrid(req.tenantId, bid, body);
  }
}
