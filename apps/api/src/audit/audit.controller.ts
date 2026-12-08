import { Controller, Get, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';
import { AuditService } from './audit.service';

/**
 * P1.10 — tenant-scoped audit trail. A TENANT_ADMIN sees ONLY their tenant's
 * events; a SUPER_ADMIN may pass ?tenantId to inspect another tenant (an
 * explicit cross-tenant read, only for staff). Secrets are re-masked on read.
 */
@ApiTags('Audit')
@Controller('audit')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get('events')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({
    summary: 'Read this tenant\'s audit trail (agent executions, tool calls, external writes, billing, webhooks, config/credential changes)',
    description:
      'Every event is redacted of secrets. TENANT_ADMIN is limited to their own tenant; SUPER_ADMIN may pass ?tenantId to inspect another tenant.',
  })
  @ApiQuery({ name: 'typePrefix', required: false, description: 'e.g. AUDIT: to filter audit events' })
  @ApiQuery({ name: 'businessId', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Audit events, newest first' })
  async events(@Request() req: any, @Query('typePrefix') typePrefix?: string, @Query('businessId') businessId?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    // Cross-tenant reads are only for SUPER_ADMIN; a TENANT_ADMIN is pinned to
    // their own tenant regardless of the query param.
    const targetTenantId =
      req.user.role === UserRole.SUPER_ADMIN && req.query?.tenantId ? String(req.query.tenantId) : req.tenantId;
    return this.audit.list(targetTenantId, {
      typePrefix: typePrefix ? String(typePrefix) : undefined,
      businessId,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 100,
    });
  }
}
