import { Controller, Get, Post, Delete, Body, Param, Query, UseGuards, Request, BadRequestException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiParam } from '@nestjs/swagger';
import { ReportingService } from './reporting.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';

@ApiTags('Reporting')
@Controller('reports')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReportingController {
  constructor(private readonly reportingService: ReportingService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Get all reports' })
  @ApiQuery({ name: 'businessId', required: false })
  @ApiQuery({ name: 'type', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Reports retrieved successfully' })
  getReports(@Request() req: any, @Query('businessId') businessId?: string, @Query('type') type?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.reportingService.getReports(req.tenantId, businessId, type, page ? parseInt(page) : 1, limit ? parseInt(limit) : 20);
  }

  @Get(':reportId')
  @ApiOperation({ summary: 'Get report by ID' })
  @ApiParam({ name: 'reportId', description: 'Report ID' })
  @ApiResponse({ status: 200, description: 'Report retrieved successfully' })
  getReportById(@Request() req: any, @Param('reportId') reportId: string) {
    return this.reportingService.getReportById(req.tenantId, reportId);
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Create a new report' })
  @ApiResponse({ status: 201, description: 'Report created successfully' })
  createReport(@Request() req: any, @Body() data: any) {
    const businessId = req.business?.id || data.businessId;
    if (!businessId) throw new BadRequestException('Business ID is required');
    if (!data?.type || !data?.name) throw new BadRequestException('type and name are required');
    return this.reportingService.createReport(req.tenantId, businessId, data);
  }

  @Post('generate')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({
    summary: 'Generate a real report from persisted, verified data (P1.9)',
    description:
      'Assembles only from data that actually exists (ranks, performance memory, reviews, audits, executions, sourced web research). ' +
      'A report with no data is persisted as INSUFFICIENT_DATA, never as a fabricated success.',
  })
  @ApiResponse({ status: 201, description: 'Report generated' })
  async generateReport(@Request() req: any, @Body() data: { businessId: string; type?: string; name?: string; include?: string[] }) {
    const businessId = data?.businessId || req.business?.id;
    if (!businessId) throw new BadRequestException('businessId is required');
    const res = await this.reportingService.generateReport(req.tenantId, businessId, data?.type || 'BUSINESS_OVERVIEW', {
      name: data?.name,
      include: data?.include,
    });
    return { success: true, data: res };
  }

  /**
   * Quality 6 — the client-facing digest: a short, plain-language brief of
   * where the business stands, built from the SAME persisted verified
   * sources as the full report. No claim without its number + source;
   * thin data → "building" tone + explicit data-gaps, never a confident
   * headline from nothing.
   */
  @Get('digest/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Client-facing digest (plain-language, verified data only)' })
  @ApiParam({ name: 'businessId', description: 'Business ID' })
  async digest(@Request() req: any, @Param('businessId') businessId: string) {
    const id = businessId || req.business?.id;
    if (!id) throw new BadRequestException('businessId is required');
    const digest = await this.reportingService.buildDigest(req.tenantId, id);
    return { success: true, data: digest };
  }

  @Post('generate/monthly')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({
    summary: 'Generate a monthly client report (executive brief)',
    description:
      'Builds a monthly executive report from persisted data: executive summary, key achievements, rankings, reviews, posts, citations, next-month plan, and ROI estimate. ' +
      'Honesty invariants: only verified data is included; empty sections carry INSUFFICIENT_DATA status with explicit limitations.',
  })
  @ApiResponse({ status: 201, description: 'Monthly report generated' })
  async generateMonthlyReport(@Request() req: any, @Body() data: { businessId?: string; name?: string }) {
    const businessId = data?.businessId || req.business?.id;
    if (!businessId) throw new BadRequestException('businessId is required');
    const res = await this.reportingService.generateMonthlyReport(req.tenantId, businessId, { name: data?.name });
    return { success: true, data: res };
  }

  @Delete(':reportId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Delete a report' })
  @ApiParam({ name: 'reportId', description: 'Report ID' })
  @ApiResponse({ status: 200, description: 'Report deleted successfully' })
  deleteReport(@Request() req: any, @Param('reportId') reportId: string) {
    return this.reportingService.deleteReport(req.tenantId, reportId);
  }
}
