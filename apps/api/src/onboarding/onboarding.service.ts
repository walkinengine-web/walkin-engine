import { Injectable, BadRequestException, ConflictException, NotFoundException, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { PrismaService } from '../database/prisma.service';
import { AutopilotService } from '../autopilot/autopilot.service';
import { GbpPlanService } from '../autopilot/gbp-plan.service';
import { ConsentService } from '../consent/consent.service';
import { TenantStatus, TenantPlan, AgentStatus, IntegrationStatus, AGENT_DEFINITIONS, DEPARTMENTS, PLANS, classifyBusinessType, SEO_PLAYBOOKS, TaskStatus } from '@walkin/shared';
import { ApiResponseBuilder } from '../common/utils/api-response';
import { maskIntegrationSecrets } from '../common/utils/integration-secrets';
import { CredentialCipher } from '../common/crypto/credential-cipher.service';
import { BusinessMemoryService } from '../memory/business-memory.service';

interface CreateTenantInput {
  name: string;
  email: string;
  password: string;
  businessName: string;
  industry: string;
  category?: string;
  phone?: string;
  website?: string;
  plan?: string;
  // Location input drives the §1 strategy-brain classification: without a city
  // a destination business can only be classified at MEDIUM confidence, so the
  // dashboard would keep asking the owner to confirm the service radius.
  city?: string;
  state?: string;
  country?: string;
  address?: string;
  postalCode?: string;
  timezone?: string;
}

// A paid plan (vs. FREE_TRIAL). Selecting one is never an entitlement grant —
// it produces a PENDING subscription; paid limits activate only after a
// verified payment webhook.
const PAID_PLAN_IDS = ['STARTER', 'GROWTH', 'SCALE', 'ENTERPRISE'];
const isPaidPlan = (p?: string | null): boolean => !!p && PAID_PLAN_IDS.includes(p);

@Injectable()
export class OnboardingService {
  private readonly logger = new Logger(OnboardingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly autopilot: AutopilotService,
    private readonly consent: ConsentService,
    private readonly cipher: CredentialCipher,
    private readonly memory: BusinessMemoryService,
    private readonly gbpPlan: GbpPlanService,
    @InjectQueue('tasks') private readonly taskQueue: Queue,
  ) {}

  // ── Onboarding wizard: resumable progress + real persistence ───────────
  // Progress is stored as tenant-scoped ONBOARDING_PROGRESS Event rows (same
  // audit-trail pattern as consent — no schema migration). Each save is a new
  // row so the full history is retained; the current step is the latest.

  /** Persist a save/resume snapshot of the wizard. Idempotent + append-only. */
  async saveOnboardingProgress(tenantId: string, payload: Record<string, unknown>) {
    const event = await this.prisma.client.event.create({
      data: {
        tenantId,
        type: 'ONBOARDING_PROGRESS',
        source: 'onboarding',
        payload: payload as any,
      },
    });
    return ApiResponseBuilder.success({ step: payload.step ?? null, savedAt: event.createdAt }, 'Onboarding progress saved');
  }

  /** Latest progress (for resume) — returns null when nothing has been saved. */
  async getOnboardingProgress(tenantId: string) {
    const last = await this.prisma.client.event.findFirst({
      where: { tenantId, type: 'ONBOARDING_PROGRESS' },
      orderBy: { createdAt: 'desc' },
    });
    return ApiResponseBuilder.success(last ? (last.payload as any) : null, last ? 'Onboarding progress restored' : 'No saved progress yet');
  }

  /**
   * Step 5 — business understanding. Persisted to the business row
   * (services column + attributes/metadata) and mirrored into tenant-scoped
   * business memory as CUSTOMER_PROVIDED facts. Empty strings are dropped:
   * we never store "the owner said ''".
   */
  async saveBusinessContext(
    tenantId: string,
    input: {
      services?: string[];
      products?: string[];
      priceRange?: string;
      serviceAreas?: string;
      audience?: string;
      usp?: string;
      challenge?: string;
    },
  ) {
    const business = await this.prisma.client.business.findFirst({ where: { tenantId } });
    if (!business) throw new NotFoundException('No business found — complete step 2 first');

    const services = (input.services || []).map((s) => String(s).trim()).filter(Boolean);
    const products = (input.products || []).map((s) => String(s).trim()).filter(Boolean);

    const prevAttrs: Record<string, unknown> =
      typeof business.attributes === 'string' ? JSON.parse(business.attributes || '{}') : business.attributes || {};
    const prevMeta: Record<string, unknown> =
      typeof business.metadata === 'string' ? JSON.parse(business.metadata || '{}') : business.metadata || {};

    await this.prisma.client.business.update({
      where: { id: business.id },
      data: {
        ...(services.length ? { services: services as any } : {}),
        attributes: {
          ...prevAttrs,
          ...(products.length ? { products } : {}),
          ...(input.priceRange ? { priceRange: input.priceRange } : {}),
          ...(input.serviceAreas ? { serviceAreas: input.serviceAreas } : {}),
        } as any,
        metadata: {
          ...prevMeta,
          onboardingContext: {
            ...(input.audience ? { idealCustomers: input.audience } : {}),
            ...(input.usp ? { differentiation: input.usp } : {}),
            ...(input.challenge ? { biggestChallenge: input.challenge } : {}),
            savedAt: new Date().toISOString(),
          },
        } as any,
      },
    });

    // Mirror as labelled customer-provided memory (best-effort, never blocks).
    const facts: Array<{ category: string; key: string; value: unknown }> = [];
    if (services.length) facts.push({ category: 'offer', key: 'services', value: services });
    if (products.length) facts.push({ category: 'offer', key: 'products', value: products });
    if (input.priceRange) facts.push({ category: 'pricing', key: 'priceRange', value: input.priceRange });
    if (input.serviceAreas) facts.push({ category: 'location', key: 'serviceAreas', value: input.serviceAreas });
    if (input.audience) facts.push({ category: 'audience', key: 'idealCustomers', value: input.audience });
    if (input.usp) facts.push({ category: 'positioning', key: 'differentiation', value: input.usp });
    if (input.challenge) facts.push({ category: 'challenges', key: 'biggestChallenge', value: input.challenge });
    for (const f of facts) {
      await this.memory
        .record({ tenantId, businessId: business.id, category: f.category, key: f.key, value: f.value, source: 'CUSTOMER_PROVIDED' })
        .catch(() => undefined);
    }

    return ApiResponseBuilder.success(
      { businessId: business.id, servicesCount: services.length, productsCount: products.length },
      'Business context saved',
    );
  }

  /**
   * Step 6 — growth goals. Stored under business.metadata.onboardingGoals and
   * mapped to the strategy-brain primaryGoal (single dominant goal) when the
   * selection implies one. Multiple goals stay a list; primaryGoal is the
   * first, for plan generation.
   */
  async saveGrowthGoals(tenantId: string, input: { goals?: string[]; horizonDays?: number }) {
    const business = await this.prisma.client.business.findFirst({ where: { tenantId } });
    if (!business) throw new NotFoundException('No business found — complete step 2 first');

    const goals = (input.goals || []).map((g) => String(g).trim()).filter(Boolean);
    if (goals.length === 0) throw new BadRequestException('Select at least one growth goal');

    const primaryByGoal: Record<string, string> = {
      'More leads': 'MORE_VISITS',
      'More phone calls': 'MORE_CALLS',
      'More bookings': 'MORE_BOOKINGS',
      'More walk-ins': 'MORE_VISITS',
      'Local search visibility': 'BRAND',
      'More reviews': 'REVIEW_VELOCITY',
      'Website traffic': 'MORE_VISITS',
      'Sales & retention': 'MORE_CALLS',
    };

    const prevMeta: Record<string, unknown> =
      typeof business.metadata === 'string' ? JSON.parse(business.metadata || '{}') : business.metadata || {};

    await this.prisma.client.business.update({
      where: { id: business.id },
      data: {
        primaryGoal: (primaryByGoal[goals[0]] || business.primaryGoal || 'MORE_VISITS') as any,
        metadata: {
          ...prevMeta,
          onboardingGoals: { goals, horizonDays: input.horizonDays ?? 30, savedAt: new Date().toISOString() },
        } as any,
      },
    });

    await this.memory
      .record({
        tenantId,
        businessId: business.id,
        category: 'goals',
        key: 'growthGoals',
        value: { goals, horizonDays: input.horizonDays ?? 30 },
        source: 'CUSTOMER_PROVIDED',
      })
      .catch(() => undefined);

    return ApiResponseBuilder.success({ goals, primaryGoal: primaryByGoal[goals[0]] || null }, 'Growth goals saved');
  }

  /**
   * Step 8 — AI permissions. Persisted as an ONBOARDING_PERMISSIONS event
   * (audit-trail, agent can NEVER escalate its own access — enforcement reads
   * this latest event + consent). Publishing/review-reply/profile-update
   * selections set the express consent flag that Google policy requires for
   * automated GBP actions; everything else stays read/draft until granted.
   */
  async savePermissions(tenantId: string, input: { permissions?: string[] }) {
    const perms = (input.permissions || []).map((p) => String(p).trim()).filter(Boolean);
    const publishAuthorized = perms.includes('Publish content');
    const replyAuthorized = perms.includes('Reply to reviews');
    const profileUpdates = perms.includes('Update business profile');

    // Express consent for automated GBP actions (Google policy): only when
    // the owner explicitly authorized publishing or review replies.
    const consent = this.consent as any;
    const current = await consent.current(tenantId);
    if (current?.termsAcceptedAt) {
      await consent
        .update(tenantId, {
          automatedActionsConsent: publishAuthorized || replyAuthorized,
        })
        .catch(() => undefined);
    }

    const event = await this.prisma.client.event.create({
      data: {
        tenantId,
        type: 'ONBOARDING_PERMISSIONS',
        source: 'onboarding',
        payload: {
          permissions: perms,
          publishAuthorized,
          replyAuthorized,
          profileUpdates,
          // Always-blocked classes — recorded so the UI can prove the boundary.
          blocked: ['Ownership transfer', 'Verification', 'Destructive actions'],
          savedAt: new Date().toISOString(),
        } as any,
      },
    });

    return ApiResponseBuilder.success(
      {
        permissions: perms,
        publishAuthorized,
        replyAuthorized,
        profileUpdates,
        blocked: ['Ownership transfer', 'Verification', 'Destructive actions'],
      },
      'AI permissions saved',
    );
  }

  /** Latest permissions snapshot (enforcement + UI read). */
  async getOnboardingPermissions(tenantId: string) {
    const last = await this.prisma.client.event.findFirst({
      where: { tenantId, type: 'ONBOARDING_PERMISSIONS' },
      orderBy: { createdAt: 'desc' },
    });
    return ApiResponseBuilder.success(last ? (last.payload as any) : null, last ? 'Permissions restored' : 'No permissions saved yet');
  }

  /**
   * Step 9 — trigger the AI audit through the EXISTING agent runtime: one
   * WALKIN_AI (chief) task of type 'onboarding_audit' on the Bull 'tasks'
   * queue. The chief delegates to its coordinators/specialists at runtime
   * (3-level delegation). No second runtime is created.
   */
  async runOnboardingAudit(tenantId: string, businessId?: string) {
    const target = businessId
      ? await this.prisma.client.business.findFirst({ where: { id: businessId, tenantId } })
      : await this.prisma.client.business.findFirst({ where: { tenantId } });
    if (!target) throw new NotFoundException('No business found — complete step 2 first');

    const chief = await this.prisma.client.agent.findFirst({
      where: { tenantId, code: 'WALKIN_AI', isActive: true },
    });
    if (!chief) {
      // Honest failure: activation not done yet (agents are created at step 2).
      throw new NotFoundException('Main agent not initialized yet — finish the account setup step first');
    }

    // Idempotency: skip if an audit is already in flight for this business.
    const inFlight = await this.prisma.client.task.findFirst({
      where: {
        tenantId,
        businessId: target.id,
        type: 'onboarding_audit',
        status: { in: [TaskStatus.QUEUED, TaskStatus.RUNNING, TaskStatus.PENDING] },
      },
      select: { id: true },
    });
    if (inFlight) {
      return ApiResponseBuilder.success(
        { started: false, taskId: inFlight.id, reason: 'AUDIT_ALREADY_IN_FLIGHT' },
        'An onboarding audit is already running',
      );
    }

    const task = await this.prisma.client.task.create({
      data: {
        tenantId,
        agentId: chief.id,
        businessId: target.id,
        type: 'onboarding_audit',
        title: 'Onboarding business audit',
        description:
          'Coordinate the department specialists: business profile audit, market/competitor research, keyword research, review analysis, website audit (when a website exists), rank baseline (licensed provider only). Record findings in tenant-scoped business memory. Cite only real data; mark anything unavailable as unavailable.',
        input: {
          audit: true,
          instruction:
            'Run the onboarding audit for this business. Delegate to your department coordinators where their data sources are available, and report honestly what could not run (missing providers / unconnected integrations).',
        } as any,
        status: TaskStatus.QUEUED,
      },
    });

    await this.taskQueue.add('execute-task', { taskId: task.id, tenantId, agentId: chief.id, businessId: target.id }, {
      attempts: 3,
      removeOnComplete: 100,
      removeOnFail: 200,
      backoff: { type: 'exponential', delay: 1000 },
    });

    return ApiResponseBuilder.success(
      { started: true, taskId: task.id, agentCode: chief.code, status: TaskStatus.QUEUED },
      'Onboarding audit queued with the existing agent runtime',
    );
  }

  /** Step 11 — activate: build the forward plan + start the autonomous cycle. */
  async activateOnboarding(tenantId: string, businessId?: string) {
    const target = businessId
      ? await this.prisma.client.business.findFirst({ where: { id: businessId, tenantId } })
      : await this.prisma.client.business.findFirst({ where: { tenantId } });
    if (!target) throw new NotFoundException('No business found — complete step 2 first');

    const tenant = await this.prisma.client.tenant.findUnique({ where: { id: tenantId } });
    if (tenant && !tenant.onboardedAt) {
      await this.prisma.client.tenant.update({ where: { id: tenantId }, data: { onboardedAt: new Date() } });
    }

    // Plan + autonomous kickoff are best-effort and HONEST: when the plan is
    // not active (paid but unpaid) we say so instead of pretending.
    const planActive = await this.autopilot.isPlanActive(tenantId);
    let plan: any = null;
    let kickoff: any = null;
    try {
      plan = await this.gbpPlan.ensurePlan(tenantId, target.id, 30);
    } catch (e: any) {
      plan = { error: e?.message };
    }
    try {
      kickoff = await this.autopilot.startForBusiness(tenantId, target.id, 'onboarding_activate');
    } catch (e: any) {
      kickoff = { error: e?.message };
    }

    await this.prisma.client.event.create({
      data: {
        tenantId,
        businessId: target.id,
        type: 'ONBOARDING_ACTIVATED',
        source: 'onboarding',
        payload: { planActive, planId: plan?.id ?? null, kickoff, at: new Date().toISOString() } as any,
      },
    });

    return ApiResponseBuilder.success(
      {
        activated: true,
        planActive,
        plan: plan && !plan.error ? { id: plan.id, phases: plan.phases?.length ?? 0, items: plan.progress?.total ?? 0 } : plan,
        kickoff,
      },
      planActive ? 'WalkIn AI activated' : 'Activated — note: plan is not currently active (payment pending/expired); agent work is paused until the plan is active',
    );
  }


  /**
   * P1.7 — record the facts the owner actually provided at onboarding as
   * CUSTOMER_PROVIDED business memory. These are the only pre-verified facts
   * the agents can cite before any live data exists. Absent fields are simply
   * not recorded (never defaulted into memory as if they were facts).
   */
  private async recordBusinessMemory(
    tenantId: string,
    businessId: string,
    input: CreateTenantInput,
  ): Promise<void> {
    const facts: Array<{ category: string; key: string; value: unknown }> = [];
    if (input.businessName) facts.push({ category: 'identity', key: 'businessName', value: input.businessName });
    if (input.industry) facts.push({ category: 'identity', key: 'industry', value: input.industry });
    if (input.phone) facts.push({ category: 'contact', key: 'phone', value: input.phone });
    if (input.website) facts.push({ category: 'contact', key: 'website', value: input.website });
    if (input.email) facts.push({ category: 'contact', key: 'email', value: input.email });
    for (const f of facts) {
      await this.memory.record({
        tenantId,
        businessId,
        category: f.category,
        key: f.key,
        value: f.value,
        source: 'CUSTOMER_PROVIDED',
      });
    }
  }

  async onboardTenant(input: CreateTenantInput) {
    if (!input?.email) {
      throw new BadRequestException('email is required to complete onboarding');
    }
    // Business name is required to create the business row; fall back to the
    // registered tenant/user name so a partial payload never crashes onboarding.
    if (!input.businessName) {
      input.businessName = input.name || input.email.split('@')[0] || 'My Business';
    }
    // Idempotent: register already creates the tenant + user. When this is
    // called for an existing email (post-register onboarding), resolve the
    // tenant from the user and only fill in the missing pieces.
    const existingUser = await this.prisma.client.user.findUnique({
      where: { email: input.email },
    });
    if (existingUser && !existingUser.tenantId) {
      throw new ConflictException('User exists without a tenant');
    }

    let tenantId: string;
    let user;
    let planKey: string;
    let createdFromScratch = false;

    if (existingUser) {
      // Tenant already exists from register — just ensure business + agents.
      tenantId = existingUser.tenantId!;
      user = existingUser;
      const tenantRow = await this.prisma.client.tenant.findUnique({ where: { id: tenantId } });
      // Honor the plan selected in onboarding if provided, otherwise keep the
      // tenant's plan. Selecting a PAID plan must NOT grant paid entitlements
      // (P0.1): we store FREE_TRIAL limits + a PENDING subscription. Paid
      // limits are applied only after a verified payment webhook.
      planKey =
        (input.plan && PLANS[input.plan as keyof typeof PLANS] ? input.plan : tenantRow?.plan) || 'FREE_TRIAL';
      const grantPaidNow = tenantRow?.plan !== planKey && !isPaidPlan(planKey);
      if (grantPaidNow) {
        // FREE_TRIAL → free trial entitlements only (never paid).
        const trialPlan = PLANS.FREE_TRIAL;
        const prevLimits: Record<string, unknown> = (tenantRow!.limits as Record<string, unknown>) || {};
        await this.prisma.client.tenant.update({
          where: { id: tenantId },
          data: {
            plan: planKey as any,
            limits: {
              ...prevLimits,
              maxAgents: trialPlan.maxAgents,
              maxTasksPerDay: trialPlan.maxTasksPerDay,
              maxApiCallsPerDay: trialPlan.maxApiCallsPerDay,
              maxBusinesses: trialPlan.maxBusinesses,
              maxLocationsPerBusiness: trialPlan.maxLocations,
              // Review-Growth entitlements (Phase 16) — flow into Tenant.limits
              // so the review-growth services can enforce them on the backend.
              maxQrCampaigns: trialPlan.maxQrCampaigns,
              monthlyQrScans: trialPlan.monthlyQrScans,
              aiWritingRequestsPerDay: trialPlan.aiWritingRequestsPerDay,
            },
          },
        });
      }
      // Paid plan selection (or no-op) → entitlements stay free-tier; PENDING.
    } else {
      const slug = this.generateSlug(input.businessName);
      const existingTenant = await this.prisma.client.tenant.findUnique({ where: { slug } });
      if (existingTenant) {
        throw new ConflictException('Business name already taken');
      }

      planKey = (input.plan as string) || 'FREE_TRIAL';
      // P0.1 — entitlements: a PAID plan selection stores the plan label but
      // grants FREE_TRIAL limits. Paid limits + an ACTIVE subscription are
      // granted only after a verified payment webhook. FREE_TRIAL is separate.
      const grant = isPaidPlan(planKey) ? PLANS.FREE_TRIAL : PLANS[planKey as keyof typeof PLANS] || PLANS.FREE_TRIAL;

      const tenant = await this.prisma.client.tenant.create({
        data: {
          name: input.businessName,
          slug,
          plan: planKey as any,
          status: TenantStatus.TRIAL,
          limits: {
            maxBusinesses: grant.maxBusinesses,
            maxLocationsPerBusiness: grant.maxLocations,
            maxAgents: grant.maxAgents,
            maxTasksPerDay: grant.maxTasksPerDay,
            maxApiCallsPerDay: grant.maxApiCallsPerDay,
            maxQrCampaigns: grant.maxQrCampaigns,
            monthlyQrScans: grant.monthlyQrScans,
            aiWritingRequestsPerDay: grant.aiWritingRequestsPerDay,
            maxStorageGB: (grant as any).maxStorageGB || 5,
            maxTeamMembers: (grant as any).maxTeamMembers || 2,
            features: grant.features,
          },
        },
      });

      const hashedPassword = await this.hashPassword(input.password);
      user = await this.prisma.client.user.create({
        data: {
          tenantId: tenant.id,
          email: input.email,
          hashedPassword,
          firstName: input.name.split(' ')[0] || input.name,
          lastName: input.name.split(' ').slice(1).join(' ') || '',
          role: 'TENANT_ADMIN',
          status: 'ACTIVE',
          emailVerified: true,
          emailVerifiedAt: new Date(),
        },
      });
      tenantId = tenant.id;

      await this.prisma.client.tenantMember.create({
        data: {
          tenantId: tenant.id,
          userId: user.id,
          role: 'TENANT_ADMIN',
          permissions: ['*'],
        },
      });
      createdFromScratch = true;
    }

    // B8 — record consent at onboarding (idempotent: one CONSENT_GRANTED per
    // tenant). The web form sends `consent: { automatedActionsConsent, ... }`;
    // a missing field defaults to opt-out for the automated-actions consent.
    const consentAlready = await this.prisma.client.event.findFirst({
      where: { tenantId, type: 'CONSENT_GRANTED' },
    });
    if (!consentAlready) {
      await this.consent
        .grant(tenantId, {
          automatedActionsConsent: Boolean((input as any).consent?.automatedActionsConsent),
          marketingOptIn: Boolean((input as any).consent?.marketingOptIn),
          thirdPartyDisclosures: (input as any).consent?.thirdPartyDisclosures || [
            'google-business-profile',
            'deepseek-or-openai-llm',
            'dataforseo-rank-checks',
          ],
        })
        .catch(() => undefined); // consent is audit-only; never block onboarding
    }

    const slug = this.generateSlug(input.businessName);

    // Ensure the business exists (skip if already created on a prior run).
    let business = await this.prisma.client.business.findFirst({ where: { tenantId } });
    // §1 Strategy brain: classify the business type and attach its playbook.
    // Deterministic (no LLM) — cheap on the hot path; LOW confidence is
    // recorded, not hidden, so the dashboard can prompt the owner to confirm.
    const locations = business ? await this.prisma.client.location.count({ where: { businessId: business.id } }) : 0;
    const cls = classifyBusinessType({
      industry: business?.industry ?? input.industry,
      city: business?.city ?? input.city,
      country: business?.country ?? input.country,
      locationCount: locations,
    });
    const playbook = SEO_PLAYBOOKS[cls.businessType];
    if (!business) {
      business = await this.prisma.client.business.create({
        data: {
          tenantId,
          name: input.businessName,
          slug,
          // industry is a required Prisma column — fall back through the
          // aliases (category/industry from callers) so a partial payload
          // never 500s the whole onboarding.
          industry: input.industry || input.category || 'General',
          category: input.industry || input.category || 'General',
          services: [],
          phone: input.phone,
          // Default the business contact email to the owner's email; the wizard
          // step 4 ("Confirm details") lets the owner set a separate one.
          email: input.email,
          website: input.website,
          // Persist location at onboarding: the strategy brain classifies on
          // city (destination businesses reach HIGH confidence with one), and
          // rank checks / keyword seeds are location-aware from day one.
          address: input.address,
          city: input.city,
          state: input.state,
          country: input.country,
          postalCode: input.postalCode,
          ...(input.timezone ? { timezone: input.timezone } : {}),
          description: `${input.businessName} - managed by WalkIn Engine AI agents`,
          status: 'ACTIVE',
          gbpSyncEnabled: false,
          businessType: cls.businessType,
          serviceArea: cls.reason,
          strategy: {
            confidence: cls.confidence,
            levers: playbook.levers,
            keywords: playbook.keywords,
            cadence: playbook.cadence,
            kpi: playbook.kpi,
            generatedAt: new Date().toISOString(),
            source: cls.reason,
          } as any,
          metadata: { onboardedAt: new Date().toISOString() },
        },
      });
    } else {
      // Refresh strategy when it is missing or the classification improved.
      const stale = !business.strategy || !business.businessType || cls.confidence === 'HIGH';
      if (stale) {
        business = await this.prisma.client.business.update({
          where: { id: business.id },
          data: {
            businessType: cls.businessType,
            strategy: {
              ...(typeof business.strategy === 'string' ? JSON.parse(business.strategy || '{}') : business.strategy || {}),
              confidence: cls.confidence,
              levers: playbook.levers,
              keywords: playbook.keywords,
              cadence: playbook.cadence,
              kpi: playbook.kpi,
              source: cls.reason,
            } as any,
          },
        });
      }
    }

    // P1.7 — persist the customer-provided business facts into tenant-scoped
    // business memory (tier = CUSTOMER_PROVIDED) so agent runs can retrieve
    // them as labelled, non-verified facts. Never block onboarding: a memory
    // write failure degrades to no memory, not to a failed signup.
    this.recordBusinessMemory(tenantId, business.id, input)
      .catch((e) => this.logger.warn(`Business memory seed failed for ${business.id}: ${e?.message}`));

    // Seed departments only when we created the tenant from scratch.
    const deptMap: Record<string, string> = {};
    if (createdFromScratch) {
      for (const [code, dept] of Object.entries(DEPARTMENTS)) {
        const created = await this.prisma.client.department.create({
          data: {
            tenantId,
            name: dept.name,
            code,
            description: `${dept.name} department`,
            isActive: true,
          },
        });
        deptMap[code] = created.id;
      }
    } else {
      // Resolve existing department ids so agents can be linked; seed them if missing.
      const existingDepts = await this.prisma.client.department.findMany({ where: { tenantId } });
      if (existingDepts.length === 0) {
        for (const [code, dept] of Object.entries(DEPARTMENTS)) {
          const created = await this.prisma.client.department.create({
            data: {
              tenantId,
              name: dept.name,
              code,
              description: `${dept.name} department`,
              isActive: true,
            },
          });
          deptMap[code] = created.id;
        }
      } else {
        for (const d of existingDepts) {
          deptMap[d.code] = d.id;
        }
      }
    }

    // P1.5 — three-level workforce: the chief delegates to coordinators, and
    // every coordinator can delegate to its own department's specialists and
    // collect their live results. dispatch_agent is role-gated at runtime
    // (chief depth 0, coordinators depth 1, specialists never), and
    // collect_results is read-only (RISK_CLASS.READ) so it can't escalate.
    const orchTools = (code: string, desc: string) => ({ name: 'dispatch_agent', description: desc, provider: 'orchestrator' });
    const collectTool = { name: 'collect_results', description: 'Collect the live results of dispatched worker tasks', provider: 'orchestrator' };

    const agentTools: Record<string, Array<{ name: string; description: string; provider: string }>> = {
      WALKIN_AI: [
        orchTools('WALKIN_AI', 'Delegate work to a department coordinator or specialist agent in the team'),
        collectTool,
      ],
      INTELLIGENCE_LEAD: [
        orchTools('INTELLIGENCE_LEAD', 'Delegate a research/analysis task to a Business Intelligence specialist in your department'),
        collectTool,
        { name: 'web_search', description: 'Web search for research', provider: 'web_search' },
        { name: 'analyze_keywords', description: 'Analyze business keywords', provider: 'seo' },
      ],
      SEO_LEAD: [
        orchTools('SEO_LEAD', 'Delegate an SEO task to an SEO specialist in your department'),
        collectTool,
        { name: 'web_search', description: 'Web search for SEO research', provider: 'web_search' },
        { name: 'track_rankings', description: 'Track keyword rankings', provider: 'seo' },
      ],
      REPUTATION_LEAD: [
        orchTools('REPUTATION_LEAD', 'Delegate a reputation task to a Reputation specialist in your department'),
        collectTool,
        { name: 'get_reviews', description: 'Fetch GBP reviews', provider: 'gbp' },
        { name: 'reply_to_review', description: 'Reply to GBP review', provider: 'gbp' },
      ],
      MARKETING_LEAD: [
        orchTools('MARKETING_LEAD', 'Delegate a marketing task to a Marketing specialist in your department'),
        collectTool,
        { name: 'generate_content', description: 'Generate marketing content', provider: 'content' },
        { name: 'publish_post', description: 'Publish GBP post', provider: 'gbp' },
        { name: 'generate_image', description: 'Generate image content', provider: 'content' },
      ],
      OPERATIONS_LEAD: [
        orchTools('OPERATIONS_LEAD', 'Delegate an operations task to an Operations specialist in your department'),
        collectTool,
        { name: 'get_business_info', description: 'Get GBP business info', provider: 'gbp' },
        { name: 'update_business_info', description: 'Update GBP business info', provider: 'gbp' },
      ],
      GROWTH_LEAD: [
        orchTools('GROWTH_LEAD', 'Delegate a growth task to a Growth specialist in your department'),
        collectTool,
        { name: 'get_analytics', description: 'Get business analytics', provider: 'analytics' },
        { name: 'generate_report', description: 'Generate business report', provider: 'analytics' },
      ],
      BUSINESS_AUDIT: [
        { name: 'web_search', description: 'Search business info online', provider: 'web_search' },
        { name: 'audit_website', description: 'Audit business website', provider: 'seo' },
      ],
      MARKET_RESEARCH: [
        { name: 'web_search', description: 'Search market information', provider: 'web_search' },
      ],
      COMPETITOR_INTEL: [
        { name: 'web_search', description: 'Search competitor information', provider: 'web_search' },
      ],
      KEYWORD_RESEARCH: [
        { name: 'analyze_keywords', description: 'Analyze keywords', provider: 'seo' },
        { name: 'web_search', description: 'Search keyword data', provider: 'web_search' },
      ],
      LOCAL_SEO: [
        { name: 'get_reviews', description: 'Fetch local reviews', provider: 'gbp' },
        { name: 'audit_website', description: 'Audit local SEO signals', provider: 'seo' },
      ],
      RANK_TRACKING: [
        { name: 'track_rankings', description: 'Track keyword rankings', provider: 'seo' },
      ],
      WEBSITE_SEO: [
        { name: 'audit_website', description: 'Full website SEO audit', provider: 'seo' },
        { name: 'web_search', description: 'Search SEO best practices', provider: 'web_search' },
      ],
      REVIEW_MANAGEMENT: [
        { name: 'get_reviews', description: 'Fetch all reviews', provider: 'gbp' },
        { name: 'reply_to_review', description: 'Reply to a review', provider: 'gbp' },
      ],
      CUSTOMER_QA: [
        { name: 'get_reviews', description: 'Fetch customer Q&A', provider: 'gbp' },
        { name: 'send_notification', description: 'Send response notification', provider: 'communication' },
      ],
      CRM_LEAD: [
        { name: 'create_lead', description: 'Create a new lead', provider: 'crm' },
        { name: 'send_notification', description: 'Notify about new leads', provider: 'communication' },
      ],
      CONTENT_STRATEGY: [
        { name: 'web_search', description: 'Research content trends', provider: 'web_search' },
        { name: 'generate_content', description: 'Generate content strategy', provider: 'content' },
      ],
      GBP_POSTS: [
        { name: 'publish_post', description: 'Create and publish GBP post', provider: 'gbp' },
        { name: 'get_business_info', description: 'Get GBP business info', provider: 'gbp' },
      ],
      CREATIVE_MEDIA: [
        { name: 'generate_content', description: 'Generate text content', provider: 'content' },
        { name: 'generate_image', description: 'Generate image with AI', provider: 'content' },
      ],
      GBP_OPERATIONS: [
        { name: 'get_business_info', description: 'Get GBP location info', provider: 'gbp' },
        { name: 'update_business_info', description: 'Update GBP info', provider: 'gbp' },
        { name: 'get_reviews', description: 'Fetch all reviews', provider: 'gbp' },
      ],
      LOCATION_MANAGEMENT: [
        { name: 'get_business_info', description: 'Get location data', provider: 'gbp' },
        { name: 'update_business_info', description: 'Update location data', provider: 'gbp' },
      ],
      AUTOMATION: [
        { name: 'send_notification', description: 'Send automation notifications', provider: 'communication' },
        { name: 'get_analytics', description: 'Get automation metrics', provider: 'analytics' },
      ],
      ANALYTICS: [
        { name: 'get_analytics', description: 'Retrieve analytics data', provider: 'analytics' },
        { name: 'generate_report', description: 'Generate analytics report', provider: 'analytics' },
      ],
      GROWTH_STRATEGY: [
        { name: 'web_search', description: 'Research growth strategies', provider: 'web_search' },
        { name: 'get_analytics', description: 'Get growth metrics', provider: 'analytics' },
      ],
      REPORTING: [
        { name: 'get_analytics', description: 'Retrieve data for reports', provider: 'analytics' },
        { name: 'generate_report', description: 'Generate comprehensive report', provider: 'analytics' },
      ],
      CONVERSION_OPTIMIZATION: [
        { name: 'audit_website', description: 'Audit conversion funnel', provider: 'seo' },
        { name: 'get_analytics', description: 'Get conversion metrics', provider: 'analytics' },
      ],
      // Olympian §3 — the four "missing" agents, each wired to real
      // capability (existing executor tools; sync_reviews + citation_audit
      // are the two new executor handlers that expose the already-built
      // syncReviews + CitationsService modules).
      BUSINESS_PROFILER: [
        { name: 'get_business_info', description: 'Read the connected GBP profile', provider: 'gbp' },
        { name: 'web_search', description: 'Research the business online', provider: 'web_search' },
      ],
      REVIEW_SYNC: [
        { name: 'get_reviews', description: 'Fetch live GBP reviews', provider: 'gbp' },
        { name: 'sync_reviews', description: 'Persist live reviews into the review store (with classified sentiment)', provider: 'gbp' },
      ],
      CITATION_BUILDER: [
        { name: 'citation_audit', description: 'Reconcile NAP across the curated directory set (GATED-honest when unconfigured)', provider: 'citations' },
        { name: 'web_search', description: 'Find directories / verify listings', provider: 'web_search' },
      ],
      POST_SCHEDULER: [
        { name: 'generate_content', description: 'Draft a post on the playbook cadence', provider: 'content' },
        { name: 'publish_post', description: 'Publish an approved GBP post', provider: 'gbp' },
      ],
      // Review Growth Engine — the five review-growth agents, each granted the
      // real handlers built for it (policy tiers: campaign/insights/keyword
      // tools are READ/GENERATE; reply publishing stays the approval-gated
      // EXTERNAL_WRITE `reply_to_review`, never auto-published).
      REVIEW_GROWTH: [
        { name: 'get_reviews', description: 'Fetch live GBP reviews', provider: 'gbp' },
        { name: 'review_campaign_analyze', description: 'Read QR-campaign analytics (scans/clicks/funnel, honest click≠review counts)', provider: 'review_growth' },
        { name: 'review_insights_run', description: 'Run the idempotent weekly review-intel summary for this business', provider: 'review_growth' },
      ],
      REVIEW_INTEL: [
        { name: 'get_reviews', description: 'Fetch live GBP reviews', provider: 'gbp' },
        { name: 'review_insights_run', description: 'Run the idempotent weekly review-intel summary (sentiment, praised/complained topics)', provider: 'review_growth' },
      ],
      REVIEW_RESPONSE: [
        { name: 'get_reviews', description: 'Fetch live GBP reviews', provider: 'gbp' },
        { name: 'review_reply_draft', description: 'Draft a professional reply into the review row (local draft only — never published)', provider: 'review_growth' },
        { name: 'reply_to_review', description: 'Publish an approved reply to Google (two-step approval gate, L2)', provider: 'gbp' },
      ],
      QR_CAMPAIGN: [
        { name: 'review_campaign_analyze', description: 'Analyze QR-campaign performance (scan→landing→click funnel, device split, honest limits)', provider: 'review_growth' },
        { name: 'get_analytics', description: 'Read business performance metrics for campaign context', provider: 'analytics' },
      ],
      LOCAL_SEO_INTEL: [
        { name: 'keyword_opportunities', description: 'Build tiered local-SEO keyword opportunities from the profile (persisted as PENDING recommendations)', provider: 'review_growth' },
        { name: 'analyze_keywords', description: 'Analyze keyword data where a provider is configured', provider: 'seo' },
        { name: 'track_rankings', description: 'Track keyword rankings where a provider is configured', provider: 'seo' },
      ],
    };

    const existingAgentCount = await this.prisma.client.agent.count({ where: { tenantId } });

    const createdAgents: string[] = [];
    if (existingAgentCount === 0) {
      for (const [code, def] of Object.entries(AGENT_DEFINITIONS)) {
        const deptId = def.department ? deptMap[def.department] : null;
        const agent = await this.prisma.client.agent.create({
          data: {
            tenantId,
            businessId: business.id,
            departmentId: deptId,
            name: def.name,
            code: def.code,
            description: def.description,
            systemPrompt: this.buildSystemPrompt(def),
            role: def.name,
            responsibilities: [def.description],
            skills: [def.code.toLowerCase().replace(/_/g, '-')],
            tools: (agentTools[code] || []).map(t => t.name),
            inputSchema: {},
            outputSchema: {},
            permissionLevel: def.permissionLevel,
            status: AgentStatus.IDLE,
            isActive: true,
            config: { model: def.model },
            metadata: { department: def.department },
          },
        });
        createdAgents.push(agent.id);

        const tools = agentTools[code] || [];
        for (const tool of tools) {
          await this.prisma.client.agentTool.create({
            data: {
              agentId: agent.id,
              name: tool.name,
              description: tool.description,
              provider: tool.provider,
              config: {},
              permissions: [],
              isActive: true,
            },
          });
        }
      }
    }

    const existingSubscription = await this.prisma.client.subscription.findFirst({ where: { tenantId } });
    if (!existingSubscription) {
      const plan = PLANS[planKey as keyof typeof PLANS] || PLANS.FREE_TRIAL;
      const isTrial = planKey === 'FREE_TRIAL';
      // 7-day free trial (PLANS.FREE_TRIAL.trialDays) — configurable per plan.
      const trialDays = (plan as any).trialDays || 7;
      const trialEnd = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000);
      // P0.1 — a paid selection creates a PENDING order: NO activation, no
      // paid entitlements. Only a verified payment webhook (or a staff
      // grant) moves this to ACTIVE. FREE_TRIAL is the only thing that starts
      // TRIALING immediately.
      await this.prisma.client.subscription.create({
        data: {
          tenantId,
          planId: planKey,
          planName: plan.name,
          status: isTrial ? 'TRIALING' : 'PENDING',
          currentPeriodStart: new Date(),
          currentPeriodEnd: isTrial ? trialEnd : new Date(),
          trialStart: isTrial ? new Date() : null,
          trialEnd: isTrial ? trialEnd : null,
          metadata: {
            ...(isTrial ? {} : { awaitingPayment: true }),
          } as any,
        },
      });
    }

    const agentCount = existingAgentCount > 0 ? existingAgentCount : createdAgents.length;

    return {
      success: true,
      data: {
        tenantId,
        user: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName },
        business,
        agentCount,
        plan: (PLANS[planKey as keyof typeof PLANS] || PLANS.FREE_TRIAL).name,
      },
      message: 'Account created successfully! Welcome to WalkIn Engine.',
    };
  }

  async connectGbp(tenantId: string, businessId: string, credentials: Record<string, unknown>) {
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, tenantId },
    });
    if (!business) {
      throw new NotFoundException(`Business ${businessId} not found for this account`);
    }

    // P0.3 — encrypt the OAuth secret fields at rest before persisting.
    const encrypted = this.cipher.encryptCredentials(credentials as Record<string, unknown>);

    const integration = await this.prisma.client.integration.upsert({
      where: {
        id: `integration-gbp-${businessId}`,
      },
      update: {
        status: IntegrationStatus.CONNECTED,
        credentials: encrypted as any,
        config: { connectedVia: 'oauth' },
        connectedAt: new Date(),
        lastError: null,
      },
      create: {
        id: `integration-gbp-${businessId}`,
        tenantId,
        businessId,
        provider: 'GOOGLE_BUSINESS_PROFILE',
        name: 'Google Business Profile',
        status: IntegrationStatus.CONNECTED,
        credentials: encrypted as any,
        config: { connectedVia: 'oauth' },
        connectedAt: new Date(),
      },
    });

    await this.prisma.client.business.update({
      where: { id: businessId },
      data: {
        gbpConnectedAt: new Date(),
        gbpSyncEnabled: true,
        gbpLastSyncAt: new Date(),
        status: 'ACTIVE',
      },
    });

    // Autopilot: as soon as the GBP is connected and the plan is active, the
    // agents start their first pass on their own.
    try {
      await this.autopilot.startForBusiness(tenantId, businessId, 'gbp_connected');
    } catch (e: any) {
      // best-effort — never block the connect response
    }

    return ApiResponseBuilder.success(maskIntegrationSecrets(integration), 'Google Business Profile connected successfully');
  }

  async getOnboardingStatus(tenantId: string) {
    const tenant = await this.prisma.client.tenant.findUnique({
      where: { id: tenantId },
      include: {
        businesses: { take: 1 },
        integrations: true,
        _count: { select: { agents: true, businesses: true } },
      },
    });

    if (!tenant) {
      throw new BadRequestException('Tenant not found');
    }

    const business = tenant.businesses[0];
    const hasGbp = tenant.integrations.some(i => i.provider === 'GOOGLE_BUSINESS_PROFILE' && i.status === 'CONNECTED');

    const steps = {
      accountCreated: true,
      planSelected: tenant.plan !== 'FREE_TRIAL',
      businessCreated: !!business,
      gbpConnected: hasGbp,
      agentsInitialized: (tenant._count.agents || 0) > 0,
      onboardingComplete: !!business && hasGbp && (tenant._count.agents || 0) > 0,
    };

    return ApiResponseBuilder.success({
      ...steps,
      tenant: { id: tenant.id, name: tenant.name, plan: tenant.plan },
      business: business ? { id: business.id, name: business.name } : null,
      agentCount: tenant._count.agents || 0,
    });
  }

  private async hashPassword(password: string): Promise<string> {
    const bcrypt = await import('bcrypt');
    return bcrypt.hash(password, 12);
  }

  private generateSlug(name: string | undefined | null): string {
    return String(name || 'my-business')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'my-business';
  }

  private buildSystemPrompt(def: { name: string; description: string; permissionLevel: string; model: string }): string {
    return `You are ${def.name}, an AI agent in the WalkIn Engine system.
Description: ${def.description}
Permission Level: ${def.permissionLevel}
Model: ${def.model}

IMPORTANT RULES:
- You have access to tools. Use them when needed to accomplish the user's request.
- Always use tools for real data - do not make up information.
- Be concise, actionable, and professional.
- Provide structured, organized responses.`;
  }
}
