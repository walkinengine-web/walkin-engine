import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AutopilotService } from './autopilot.service';
import { LocalRankService } from '../seo/rank/local-rank.service';
import { GbpIntelligenceService } from '../gbp-intelligence/gbp-intelligence.service';
import { GbpLocationService } from '../gbpaudit/gbp-location.service';
import { SyncJobService } from '../gbpaudit/sync-job.service';
import { GbpReviewsPostsService } from '../integrations/gbp-reviews-posts.service';
import { GbpPlanService } from './gbp-plan.service';
import { GbpLoopService, GbpLoopResult } from './gbp-loop.service';
import { classifyBusinessType, SEO_PLAYBOOKS } from '@walkin/shared';

export interface GbpCycleResult {
  tenantId: string;
  businessId: string;
  businessName: string;
  ranAt: string;
  skipped?: { reason: string };
  location: {
    source: 'GBP_API' | 'BUSINESS_RECORD' | 'NONE';
    city?: string;
    latitude?: number | null;
    longitude?: number | null;
  };
  keywords: {
    total: number;
    seeded: number;
    checked: number;
    observed: number;
    notFound: number;
    errors: number;
    ranks: Array<{ term: string; status: string; position: number | null; error?: string }>;
  };
  reviews: {
    synced: number;
    total: number | null;
    status: string;
    openCount: number;
  };
  profile: { status: string; completionScore: number | null; error?: string };
  health: { status: string; overallScore: number | null };
  openRecommendations: number;
  /** The 90-day forward plan (§1.4) — the day's slice + overall progress. */
  plan: {
    status: string;
    businessType: string;
    northStar: string | null;
    progress: { total: number; done: number; planned: number; percent: number };
    today: Array<{ id: string; title: string; lever: string; target: string | null; autonomy: string; phaseName: string }>;
  } | null;
  /** §2 The autonomous loop result — what ACTED this run (two-tier execution). */
  loop: GbpLoopResult | null;
}

/**
 * The autonomous GBP growth cycle — the heart of the SaaS.
 *
 * For one client business, one cycle does, IN ORDER, with REAL data only:
 *   1. Resolve the business's real location (connected GBP API → stored
 *      business coords → none, honest NONE).
 *   2. Seed local keyword seeds when the client has none
 *      ("category in city" + intent variants) — tracked keywords.
 *   3. Run a LIVE Google Maps local-rank check for each tracked keyword via
 *      the browser provider (persisted RankingSnapshot each — never fake).
 *   4. Run the profile audit + health score (GBP API when connected; honest
 *      FAILED/INSUFFICIENT_DATA otherwise) + count open recommendations.
 *   5. Record a SyncJob row so history + UI can show "last cycle: ok/failed".
 *
 * It is plan-gated (AutopilotService.isPlanActive) and idempotent: re-running
 * re-observes ranks but does not duplicate keywords.
 */
@Injectable()
export class GbpCycleService {
  private readonly logger = new Logger(GbpCycleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly autopilot: AutopilotService,
    private readonly localRank: LocalRankService,
    private readonly intelligence: GbpIntelligenceService,
    private readonly gbpLocation: GbpLocationService,
    private readonly syncJob: SyncJobService,
    private readonly gbpReviews: GbpReviewsPostsService,
    private readonly plans: GbpPlanService,
    private readonly loop: GbpLoopService,
  ) {}

  /**
   * Run the full cycle for one business. Safe to call from cron or a manual
   * trigger. Per-step failures are recorded, never thrown up.
   */
  async runCycle(tenantId: string, businessId: string): Promise<GbpCycleResult> {
    const business = await this.prisma.client.business.findFirst({ where: { id: businessId, tenantId } });
    if (!business) {
      return this.emptyResult(tenantId, businessId, '', { reason: 'BUSINESS_NOT_FOUND' }, { source: 'NONE' });
    }

    if (!(await this.autopilot.isPlanActive(tenantId))) {
      return this.emptyResult(tenantId, businessId, business.name, { reason: 'PLAN_NOT_ACTIVE' }, { source: 'NONE' });
    }

    // Per-day idempotency key: one full cycle per business per UTC day.
    const dayKey = `cycle_${businessId}_${new Date().toISOString().slice(0, 10)}`;
    const started = await this.syncJob.start({
      tenantId,
      provider: 'GBP_AUTOPILOT',
      jobType: 'GBP_AUTO_CYCLE',
      idempotencyKey: dayKey,
      metadata: { businessId } as any,
    });
    const jobId = started.jobId;
    if (started.status !== 'STARTED') {
      this.logger.log(`GBP cycle ${businessId}: ${started.status} (${started.skippedReason}) — still re-observing ranks`);
    }

    try {
      // 1) Real location: connected GBP API first (authoritative), then the
      //    stored business record (which auto-sync writes into).
      const fetched = await this.gbpLocation.fetchRawLocation(tenantId, businessId);
      let location: GbpCycleResult['location'];
      if (fetched.location?.latlng?.latitude != null && fetched.location.latlng.longitude != null) {
        const addr: any = fetched.location.storefrontAddress;
        location = {
          source: 'GBP_API',
          city: addr?.locality || addr?.administrativeArea || business.city || undefined,
          latitude: fetched.location.latlng.latitude,
          longitude: fetched.location.latlng.longitude,
        };
      } else if (business.latitude != null && business.longitude != null) {
        location = { source: 'BUSINESS_RECORD', city: business.city || undefined, latitude: business.latitude, longitude: business.longitude };
      } else {
        location = { source: 'NONE', city: business.city || undefined, latitude: null, longitude: null };
      }
      // Persist authoritative GBP coords into the business record (once they
      // become available) so the whole app — rank checks, keyword seeds,
      // geo grid — is location-aware without every caller re-fetching.
      if (location.source === 'GBP_API' && (business.latitude == null || business.longitude == null)) {
        await this.prisma.client.business.update({
          where: { id: businessId },
          data: { latitude: location.latitude!, longitude: business.longitude == null ? location.longitude! : business.longitude },
        });
        this.logger.log(`Auto-synced GBP location into business ${businessId}: ${location.latitude}, ${location.longitude}`);
      }

      // 1b) Strategy brain: keep the deterministic classification + playbook
      //     current as new location data arrives (cheap — no LLM in the loop).
      await this.ensureStrategy(tenantId, business, location);

      // 1b-ii) Forward plan (§1.4): ensure the 90-day plan exists for the
      //        current business type. Built after ensureStrategy so it reads
      //        the freshly classified type; cheap and idempotent — an existing
      //        ACTIVE plan is returned as-is, never rebuilt per cycle.
      let plan: GbpCycleResult['plan'] = null;
      try {
        const p = await this.plans.ensurePlan(tenantId, businessId);
        plan = {
          status: p.status,
          businessType: p.businessType,
          northStar: p.northStar,
          progress: {
            total: p.progress.total,
            done: p.progress.done,
            planned: p.progress.planned,
            percent: p.progress.percent,
          },
          today: p.today.map((i) => ({
            id: i.id,
            title: i.title,
            lever: i.lever,
            target: i.target,
            autonomy: i.autonomy,
            phaseName: i.phaseName,
          })),
        };
      } catch (e: any) {
        this.logger.warn(`Plan build failed for ${businessId}: ${e?.message}`);
      }

      // 1c) Review pipeline: persist live Google reviews into the Review table
      //     so the reply loop (draft → approve → publish) has real rows.
      let reviews: GbpCycleResult['reviews'] = { synced: 0, total: null, status: 'SKIPPED', openCount: 0 };
      try {
        const sync = await this.gbpReviews.syncReviews(tenantId, businessId);
        reviews = {
          synced: sync.synced,
          total: sync.total,
          status: sync.synced > 0 ? 'SYNCED' : (sync.note || 'NOOP'),
          openCount: await this.prisma.client.review.count({
            where: { tenantId, businessId, response: null, respondedAt: null },
          }),
        };
      } catch (e: any) {
        reviews = { synced: 0, total: null, status: 'ERROR', openCount: 0 };
        this.logger.warn(`Review sync failed for ${businessId}: ${e?.message}`);
      }

      // 1d) §2 The autonomous loop: DECIDE → EXECUTE (two-tier) on the fresh
      //     observations. Guardrails inside (plan gate, B10 consent,
      //     connected-GBP-only) mean a loop failure is recorded, never thrown
      //     — the rest of the cycle still completes.
      let loopResult: GbpLoopResult | null = null;
      try {
        loopResult = await this.loop.runLoop(tenantId, businessId);
      } catch (e: any) {
        loopResult = {
          status: 'ERROR',
          published: 0,
          publishedFailed: 0,
          queuedForApproval: 0,
          actions: [],
          approvalsExecuted: [],
          memoryRecorded: false,
          reported: false,
          note: e?.message ?? String(e),
        };
        this.logger.warn(`Autonomous loop failed for ${businessId}: ${e?.message}`);
      }

      // 2) Keyword seeds when the client has none.
      const { total: keywordTotal, seeded } = await this.ensureKeywords(tenantId, businessId, business, location);

      // 3) Live local rank checks (browser provider, persisted snapshots).
      const tracked = await this.prisma.client.keyword.findMany({
        where: { tenantId, businessId, isTracked: true },
        orderBy: { createdAt: 'asc' },
        take: 10,
      });
      let observed = 0;
      let notFound = 0;
      let errors = 0;
      const ranks: GbpCycleResult['keywords']['ranks'] = [];
      for (const kw of tracked) {
        try {
          const r = await this.localRank.checkLocalRank(tenantId, businessId, {
            term: kw.term,
            keywordId: kw.id,
            depth: 20,
          });
          if (r.status === 'OBSERVED') observed++;
          else if (r.status === 'NOT_FOUND') notFound++;
          else errors++;
          ranks.push({ term: kw.term, status: r.status, position: r.position, error: r.error });
        } catch (e: any) {
          errors++;
          ranks.push({ term: kw.term, status: 'API_ERROR', position: null, error: e?.message });
        }
      }

      // 4) House intelligence pipeline: profile audit + website audit + health
      //    score + deduped recommendations (optimization actions for the client).
      const intel = await this.intelligence.run(tenantId, businessId);
      const openRecs = await this.prisma.client.recommendation.count({
        where: { tenantId, businessId, status: 'PENDING' },
      });

      await this.syncJob.complete(jobId, 1);

      const result: GbpCycleResult = {
        tenantId,
        businessId,
        businessName: business.name,
        ranAt: new Date().toISOString(),
        location: {
          source: location.source,
          city: location.city,
          latitude: location.latitude ?? null,
          longitude: location.longitude ?? null,
        },
        keywords: { total: keywordTotal, seeded, checked: tracked.length, observed, notFound, errors, ranks },
        reviews,
        profile: { status: intel.profile.status, completionScore: intel.profile.completionScore, error: intel.profile.error },
        health: { status: intel.health.status, overallScore: intel.health.overallScore },
        openRecommendations: openRecs,
        plan,
        loop: loopResult,
      };
      this.logger.log(
        `GBP cycle ${businessId}: ${observed}/${tracked.length} ranks observed, profile ${intel.profile.status} (${intel.profile.completionScore}), health ${intel.health.status} (${intel.health.overallScore}), plan ${plan?.status ?? 'NONE'} ${plan?.progress.percent ?? 0}%, loop ${loopResult?.status ?? 'NONE'} (pub=${loopResult?.published ?? 0} queued=${loopResult?.queuedForApproval ?? 0})`,
      );
      return result;
    } catch (e: any) {
      await this.syncJob.fail(jobId, e?.message ?? String(e));
      this.logger.error(`GBP cycle ${businessId} failed: ${e?.message}`);
      return {
        ...this.emptyResult(tenantId, businessId, business.name, undefined, { source: 'NONE' }),
        profile: { status: 'FAILED', completionScore: null, error: e?.message },
      };
    }
  }

  /**
   * Run the cycle for every ACTIVE business of a tenant (cron entry point).
   * Independent: one failure never stops the others.
   */
  async runCycleForTenant(
    tenantId: string,
  ): Promise<{ businesses: number; ok: number; skipped: number; failed: number }> {
    const businesses = await this.prisma.client.business.findMany({ where: { tenantId, status: 'ACTIVE' } });
    let ok = 0;
    let skipped = 0;
    let failed = 0;
    for (const b of businesses) {
      const r = await this.runCycle(tenantId, b.id).catch(() => null);
      if (!r || r.profile.status === 'FAILED') failed++;
      else if (r.skipped) skipped++;
      else ok++;
    }
    this.logger.log(
      `Tenant ${tenantId} autopilot sweep: ${businesses.length} businesses, ok=${ok} skipped=${skipped} failed=${failed}`,
    );
    return { businesses: businesses.length, ok, skipped, failed };
  }

  /**
   * Real data for the SaaS dashboard: per-business cycle status, latest rank
   * observations, profile score, health score, open recommendations, leads.
   */
  async getStatus(tenantId: string, businessId?: string) {
    const where: any = { tenantId, status: 'ACTIVE' };
    if (businessId) where.id = businessId;
    const businesses = await this.prisma.client.business.findMany({ where });
    const out: any[] = [];
    for (const b of businesses) {
      const [latestJob, latestRanks, profile, health, openRecs, leads] = await Promise.all([
        this.syncJob.getLatest(tenantId, 'GBP_AUTO_CYCLE'),
        this.prisma.client.rankingSnapshot.findMany({
          where: { tenantId, businessId: b.id, provider: 'google_maps_browser' },
          orderBy: { checkedAt: 'desc' },
          take: 50,
          select: { keywordId: true, status: true, position: true, checkedAt: true, provider: true, metadata: true },
        }),
        this.prisma.client.profileAudit.findFirst({ where: { tenantId, businessId: b.id }, orderBy: { createdAt: 'desc' } }),
        this.prisma.client.healthScore.findFirst({ where: { tenantId, businessId: b.id }, orderBy: { createdAt: 'desc' } }),
        this.prisma.client.recommendation.count({ where: { tenantId, businessId: b.id, status: 'PENDING' } }),
        this.prisma.client.crmLead.count({ where: { tenantId, businessId: b.id } }),
      ]);

      // Collapse to one row per keyword (the newest observation).
      const byKeyword = new Map<string, (typeof latestRanks)[number]>();
      for (const s of latestRanks) if (!byKeyword.has(s.keywordId)) byKeyword.set(s.keywordId, s);

      out.push({
        businessId: b.id,
        name: b.name,
        city: b.city,
        website: b.website,
        lastCycle: latestJob
          ? { at: latestJob.finishedAt ?? latestJob.updatedAt, status: latestJob.status, lastError: latestJob.lastError }
          : null,
        ranks: Array.from(byKeyword.values()).map((s) => ({
          term: (s.metadata as any)?.searchQuery ?? null,
          status: s.status,
          position: s.position,
          provider: s.provider,
          at: s.checkedAt,
        })),
        profile: profile ? { status: profile.status, completionScore: profile.completionScore } : null,
        health: health ? { status: health.status, overallScore: health.overallScore } : null,
        openRecommendations: openRecs,
        leads,
      });
    }
    return { businesses: out };
  }

  // ── helpers ───────────────────────────────────────────────────────────

  private emptyResult(
    tenantId: string,
    businessId: string,
    businessName: string,
    skipped: { reason: string } | undefined,
    location: GbpCycleResult['location'],
  ): GbpCycleResult {
    return {
      tenantId,
      businessId,
      businessName,
      ranAt: new Date().toISOString(),
      ...(skipped ? { skipped } : {}),
      location,
      keywords: { total: 0, seeded: 0, checked: 0, observed: 0, notFound: 0, errors: 0, ranks: [] },
      reviews: { synced: 0, total: null, status: 'SKIPPED', openCount: 0 },
      profile: { status: 'SKIPPED', completionScore: null },
      health: { status: 'SKIPPED', overallScore: null },
      openRecommendations: 0,
      plan: null,
      loop: null,
    };
  }

  /**
   * Seed deterministic local keywords when the client has none:
   *   "<category> in <city>", "best <category> <city>", "<category> near <city>"
   * Upserted by (tenant, business, term) — re-runs never duplicate.
   */
  private async ensureKeywords(
    tenantId: string,
    businessId: string,
    business: { category: string; city: string | null; name: string },
    location: GbpCycleResult['location'],
  ) {
    const existing = await this.prisma.client.keyword.count({ where: { tenantId, businessId } });
    if (existing > 0) return { total: existing, seeded: 0 };

    const cat = (business.category || '')
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .trim();
    const city = location.city || business.city;
    const seeds: string[] = [];
    if (cat && city) {
      seeds.push(`${cat} in ${city}`);
      seeds.push(`best ${cat} ${city}`);
      seeds.push(`${cat} near ${city}`);
    }
    if (!seeds.length) seeds.push(business.name);

    let seeded = 0;
    for (const term of seeds.slice(0, 5)) {
      await this.prisma.client.keyword.upsert({
        where: { tenantId_businessId_term: { tenantId, businessId, term } },
        update: {},
        create: {
          tenantId,
          businessId,
          term,
          intent: 'LOCAL',
          isTracked: true,
          ...(location.latitude != null && location.longitude != null
            ? { latitude: location.latitude, longitude: location.longitude }
            : {}),
        },
      });
      seeded++;
    }
    const total = await this.prisma.client.keyword.count({ where: { tenantId, businessId } });
    return { total, seeded };
  }

  /**
   * §1 Strategy brain: refresh the deterministic business-type + playbook so a
   * freshly-synced GBP (new city / coords) updates the strategy without any
   * LLM. Runs on every cycle; cheap (a count + maybe one update).
   */
  private async ensureStrategy(
    tenantId: string,
    business: { id: string; industry: string; city: string | null; country: string | null },
    location: GbpCycleResult['location'],
  ) {
    const locations = await this.prisma.client.location.count({ where: { businessId: business.id } });
    const cls = classifyBusinessType({
      industry: business.industry,
      city: location.city || business.city,
      country: business.country,
      locationCount: locations,
    });
    const playbook = SEO_PLAYBOOKS[cls.businessType];
    // Only touch the row when something actually changed (or was missing), so
    // we don't churn updatedAt on every daily cycle.
    const current = await this.prisma.client.business.findUnique({
      where: { id: business.id },
      select: { businessType: true, strategy: true },
    });
    const stale =
      !current?.businessType ||
      current.businessType !== cls.businessType ||
      cls.confidence === 'HIGH';
    if (!stale) return;

    const prev = current?.strategy && typeof current.strategy === 'object' ? (current.strategy as Record<string, unknown>) : {};
    await this.prisma.client.business.update({
      where: { id: business.id },
      data: {
        businessType: cls.businessType,
        strategy: {
          ...prev,
          confidence: cls.confidence,
          levers: playbook.levers,
          keywords: playbook.keywords,
          cadence: playbook.cadence,
          kpi: playbook.kpi,
          source: cls.reason,
        } as any,
      },
    });
    this.logger.log(`Strategy ${business.id} → ${cls.businessType} (${cls.confidence}): ${cls.reason}`);
  }
}
