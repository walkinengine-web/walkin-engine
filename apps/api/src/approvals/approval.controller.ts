import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApprovalService } from './approval.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';

/**
 * B5 — the ONLY authorization path for gated agent actions. An external write
 * (publish_post, reply_to_review, update_business_info) runs only against a
 * row here that reached APPROVED (and is consumed at EXECUTED). Deny by
 * default; the agent tool policy reads `liveApprovalsFor` and nothing else can
 * mint these rows.
 */
@ApiTags('Approvals')
@Controller('approvals')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ApprovalController {
  constructor(private readonly approvals: ApprovalService) {}

  private admin(ctx: any): { tenantId: string; actorId: string; isSuper: boolean } {
    return {
      tenantId: ctx.tenantId,
      actorId: ctx.user?.userId || ctx.user?.sub || '',
      isSuper: ctx.user?.role === UserRole.SUPER_ADMIN,
    };
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Create (or fetch existing) a PENDING approval' })
  create(
    @Req() req: any,
    @Body() body: {
      agentId: string;
      agentName?: string;
      businessId?: string;
      actionType: string;
      actionData?: Record<string, unknown>;
      reason: string;
      riskLevel?: string;
    },
  ) {
    const { tenantId } = this.admin(req);
    return this.approvals.create(tenantId, body);
  }

  @Post(':id/approve')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'PENDING → APPROVED' })
  approve(@Req() req: any, @Param('id') id: string) {
    const a = this.admin(req);
    return this.approvals.approve(id, a.actorId, a.tenantId, a.isSuper);
  }

  @Post(':id/reject')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'PENDING → REJECTED' })
  reject(
    @Req() req: any,
    @Param('id') id: string,
    @Body() body: { reason?: string },
  ) {
    const a = this.admin(req);
    return this.approvals.reject(id, a.tenantId, a.isSuper, body?.reason || 'rejected');
  }

  @Post(':id/execute')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'APPROVED → EXECUTED (consumes the authorization)' })
  execute(@Req() req: any, @Param('id') id: string) {
    const a = this.admin(req);
    return this.approvals.execute(id, a.tenantId, a.isSuper);
  }

  @Post(':id/verify')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'EXECUTED → VERIFIED (record observed outcome)' })
  verify(
    @Req() req: any,
    @Param('id') id: string,
    @Body() body: { result: Record<string, unknown> },
  ) {
    const a = this.admin(req);
    return this.approvals.verify(id, a.tenantId, a.isSuper, body?.result || {});
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Approval history (audit trail)' })
  history(
    @Req() req: any,
    @Query('status') status?: string,
    @Query('businessId') businessId?: string,
  ) {
    return this.approvals.history(req.tenantId, status, businessId);
  }
}
