import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { UserRole } from '@walkin/shared';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { GbpCycleService } from './gbp-cycle.service';
import { GbpPlanService } from './gbp-plan.service';
import { GbpLoopService } from './gbp-loop.service';
import { CompetitorWatchService } from '../competitors/competitor-watch.service';
import { PostSchedulerService } from './post-scheduler.service';

/**
 * Autonomous GBP cycle API.
 *  - GET  /autopilot/gbp-status            → real per-client cycle data
 *  - GET  /autopilot/plan                  → the 90-day forward plan (§1.4)
 *  - POST /autopilot/plan/:businessId      → (re)build the plan now
 *  - POST /autopilot/gbp-cycle/:businessId → run one full cycle now
 *  - POST /autopilot/gbp-cycle             → sweep every active business of the tenant
 * Guard-protected + tenant-scoped; everything returned is observed data.
 */
@Controller('autopilot')
@UseGuards(JwtAuthGuard, RolesGuard)
export class GbpCycleController {
  constructor(
    private readonly cycle: GbpCycleService,
    private readonly plans: GbpPlanService,
    private readonly loop: GbpLoopService,
    private readonly competitorWatch: CompetitorWatchService,
    private readonly postScheduler: PostSchedulerService,
  ) {}

  private biz(req: any): string | undefined {
    return req.business?.id;
  }

  @Get('gbp-status')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  getGbpStatus(@Req() req: any, @Query('businessId') businessId?: string) {
    return this.cycle.getStatus(req.tenantId, businessId || this.biz(req));
  }

  @Post('gbp-cycle/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  runForBusiness(@Req() req: any, @Param('businessId') businessId: string) {
    const id = businessId || this.biz(req);
    if (!id) return { error: 'businessId required' };
    return this.cycle.runCycle(req.tenantId, id);
  }

  /**
   * The 90-day plan: phases, items, progress and the day's slice. Returns
   * `{ plan: null }` when none has been built yet — the cycle builds it, or
   * POST /autopilot/plan/:businessId forces one now.
   */
  @Get('plan')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async getPlan(@Req() req: any, @Query('businessId') businessId?: string) {
    const id = businessId || this.biz(req);
    if (!id) return { plan: null, error: 'businessId required' };
    return { plan: await this.plans.getPlan(req.tenantId, id) };
  }

  @Post('plan/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async buildPlan(@Req() req: any, @Param('businessId') businessId: string) {
    const id = businessId || this.biz(req);
    if (!id) return { error: 'businessId required' };
    return { plan: await this.plans.ensurePlan(req.tenantId, id) };
  }

  /**
   * §2 The autonomous loop, run now for one business: DECIDE (two-tier) on
   * live reviews + the plan's day-slice, EXECUTE (Tier A auto, Tier B →
   * owner approval), LEARN, REPORT. No-op + honest status when plan/consent
   * /connected-GBP guardrails are not met. The daily cycle runs this too.
   */
  @Post('loop/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async runLoop(@Req() req: any, @Param('businessId') businessId: string) {
    const id = businessId || this.biz(req);
    if (!id) return { error: 'businessId required' };
    return { loop: await this.loop.runLoop(req.tenantId, id) };
  }

  @Post('gbp-cycle')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async runAll(@Req() req: any, @Body() _body: { businessIds?: string[] } = {}) {
    const result = await this.cycle.runCycleForTenant(req.tenantId);
    return result;
  }

  /**
   * §5.6 — competitor watch, run now for one business: diff the top-3
   * seeded competitors against our verified signals (synced Google reviews,
   * observed keyword positions) and create deterministic PENDING
   * recommendations for the gaps. The weekly cron does the same sweep for
   * every tenant with seeded competitors.
   */
  @Post('competitors/watch/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async runCompetitorWatch(@Req() req: any, @Param('businessId') businessId: string) {
    const id = businessId || this.biz(req);
    if (!id) return { error: 'businessId required' };
    return { watch: await this.competitorWatch.runWatch(req.tenantId, id) };
  }

  /**
   * §10 POST_SCHEDULER — publish this business's due SCHEDULED GBP posts now
   * (the 15-min cron runs the same sweep automatically). Guardrails: plan
   * gate + B10 consent + connected GBP; high-risk topics queue for owner
   * approval instead of publishing.
   */
  @Post('posts/publish-due/:businessId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN, UserRole.BUSINESS_ADMIN)
  async publishDuePosts(@Req() req: any, @Param('businessId') businessId: string) {
    const id = businessId || this.biz(req);
    if (!id) return { error: 'businessId required' };
    return { posts: await this.postScheduler.publishDue(req.tenantId, id) };
  }
}
