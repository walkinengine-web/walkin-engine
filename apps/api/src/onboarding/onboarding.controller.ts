import { Controller, Post, Body, Get, UseGuards, Request } from '@nestjs/common';
import { OnboardingService } from './onboarding.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';

@ApiTags('onboarding')
@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly onboardingService: OnboardingService) {}

  @Post('complete')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Complete onboarding - create tenant, business, agents' })
  @ApiResponse({ status: 201, description: 'Onboarding completed successfully' })
  async completeOnboarding(@Request() req: any, @Body() body: any) {
    return this.onboardingService.onboardTenant({
      ...body,
      email: req.user.email,
    });
  }

  @Post('connect-gbp')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Connect Google Business Profile' })
  @ApiResponse({ status: 200, description: 'GBP connected successfully' })
  async connectGbp(@Request() req: any, @Body() body: { businessId: string; credentials: Record<string, unknown> }) {
    return this.onboardingService.connectGbp(req.user.tenantId, body.businessId, body.credentials);
  }

  @Get('status')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get onboarding status' })
  @ApiResponse({ status: 200, description: 'Onboarding status retrieved' })
  async getStatus(@Request() req: any) {
    return this.onboardingService.getOnboardingStatus(req.user.tenantId);
  }

  // ── 12-screen wizard: resumable progress + per-step persistence ─────────
  // Each of these writes real, tenant-scoped data (Event audit trail for
  // progress/permissions, the Business row for context/goals, the existing
  // agent runtime for audit/activation). Nothing here fakes success.

  @Post('progress')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Save onboarding wizard progress (resume later)' })
  async saveProgress(@Request() req: any, @Body() body: Record<string, unknown>) {
    return this.onboardingService.saveOnboardingProgress(req.user.tenantId, body);
  }

  @Get('progress')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Restore the last saved onboarding progress' })
  async getProgress(@Request() req: any) {
    return this.onboardingService.getOnboardingProgress(req.user.tenantId);
  }

  @Post('context')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Persist "understand my business" details + business memory' })
  async saveContext(@Request() req: any, @Body() body: any) {
    return this.onboardingService.saveBusinessContext(req.user.tenantId, body);
  }

  @Post('goals')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Persist growth goals + planning horizon' })
  async saveGoals(@Request() req: any, @Body() body: { goals?: string[]; horizonDays?: number }) {
    return this.onboardingService.saveGrowthGoals(req.user.tenantId, body);
  }

  @Post('permissions')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Persist AI autonomy permissions + express consent' })
  async savePermissions(@Request() req: any, @Body() body: { permissions?: string[] }) {
    return this.onboardingService.savePermissions(req.user.tenantId, body);
  }

  @Get('permissions')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Read the last saved AI permissions' })
  async getPermissions(@Request() req: any) {
    return this.onboardingService.getOnboardingPermissions(req.user.tenantId);
  }

  @Post('audit')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Trigger the AI audit via the existing agent runtime (WALKIN_AI chief)' })
  async runAudit(@Request() req: any, @Body() body: { businessId?: string } = {}) {
    return this.onboardingService.runOnboardingAudit(req.user.tenantId, body.businessId);
  }

  @Post('activate')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Activate WalkIn AI: build the forward plan + start the autonomous cycle' })
  async activate(@Request() req: any, @Body() body: { businessId?: string } = {}) {
    return this.onboardingService.activateOnboarding(req.user.tenantId, body.businessId);
  }
}
