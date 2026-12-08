import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ConsentService } from './consent.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@walkin/shared';

/**
 * B8 — consent endpoints. Any authenticated tenant member can read/update
 * their tenant's consent state; the initial grant happens at onboarding.
 */
@ApiTags('Consent')
@Controller('consent')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ConsentController {
  constructor(private readonly consent: ConsentService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Current consent state (latest snapshot)' })
  current(@Req() req: any) {
    return this.consent.current(req.tenantId);
  }

  @Get('history')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  @ApiOperation({ summary: 'Full consent audit trail' })
  history(@Req() req: any) {
    return this.consent.history(req.tenantId);
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  @ApiOperation({ summary: 'Grant/update consent (initial grant at onboarding, opt-in/out later)' })
  async update(@Req() req: any, @Body() body: Record<string, unknown>) {
    const existing = await this.consent.current(req.tenantId);
    if (!existing.termsAcceptedAt) {
      return this.consent.grant(req.tenantId, body as any);
    }
    return this.consent.update(req.tenantId, body as any);
  }
}
