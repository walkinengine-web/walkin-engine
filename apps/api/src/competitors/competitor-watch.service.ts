import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { RecommendationService } from '../gbpaudit/recommendation.service';
import { BusinessMemoryService } from '../memory/business-memory.service';
import { AuditService } from '../audit/audit.service';

export interface CompetitorDim {
  competitorId: string;
  competitor: string;
  source: string | null;
  /** Our side — always observed (synced Google reviews / tracked keyword positions). */
  ourRating: number | null;
  ourReviewCount: number;
  /** Competitor side — only what the seeded row actually carries. */
  theirRating: number | null;
  theirReviewCount: number | null;
  ratingLags: boolean | null;
  reviewCountLags: boolean | null;
  observed: boolean;
}

export interface CompetitorWatchReport {
  status: 'DIFFED' | 'NO_COMPETITORS' | 'NO_DATA' | 'PARTIAL';
  businessId: string;
  competitorCount: number;
  dimensions: CompetitorDim[];
  ourRating: number | null;
  ourReviewCount: number;
  keywords: { term: string; position: number | null; lastSyncStatus: string | null; belowFold: boolean }[];
  recommendationsCreated: number;
  recommendations: { title: string; priority: string }[];
  memoryRecorded: boolean;
  note?: string;
}

/**
 * §5.6 — competitor watch: diff the top-3 competitors against our own
 * verified signals, weekly → deterministic, owner-facing recommendations.
 *
 * Honesty invariants (same as B1 rank-adapter / P1.8 web-research):
 *   - Competitors only exist when an owner/agent SEEDED a `Competitor` row;
 *     a competitor's `source` field is carried into every recommendation's
 *     evidence so nobody can read "Justdial is #1" as live data when it
 *     was actually owner-entered.
 *   - A diff dimension exists only when BOTH sides have real numbers. A
 *     competitor row without a rating is UNOBSERVED on that dimension, not
 *     treated as 0; zero own reviews means NO_DATA, not "we lost".
 *   - Keyword positions are only read from observed `Keyword` rows
 *     (lastSyncStatus SUCCESS); a NOT_FOUND/null position is reported as
 *     null, never as "rank 101".
 *   - Recommendations are PENDING rows — the owner decides; nothing is
 *     auto-executed.
 */
@Injectable()
export class CompetitorWatchService {
  private readonly logger = new Logger(CompetitorWatchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly recommendations: RecommendationService,
    private readonly memory: BusinessMemoryService,
    private readonly audit: AuditService,
  ) {}

  async runWatch(tenantId: string, businessId: string, options: { persist?: boolean } = {}): Promise<CompetitorWatchReport> {
    const persist = options.persist !== false;
    const business = await this.prisma.client.business.findFirst({ where: { id: businessId, tenantId } });
    if (!business) {
      return this.honestNoData(businessId, 'NO_DATA', 'Business not found — no watch ran, nothing recorded.');
    }

    // Our verified side: synced Google reviews (avg + count) and observed keyword positions.
    const [ratingAgg, reviewCount, keywords] = await Promise.all([
      this.prisma.client.review.groupBy({
        by: ['rating'],
        where: { tenantId, businessId, platform: 'GOOGLE', rating: { gt: 0 } },
        _avg: { rating: true },
        _count: { _all: true },
      }),
      this.prisma.client.review.count({ where: { tenantId, businessId, platform: 'GOOGLE' } }),
      this.prisma.client.keyword.findMany({
        where: { tenantId, businessId },
        select: { term: true, position: true, lastSyncStatus: true },
        orderBy: { createdAt: 'asc' },
        take: 25,
      }),
    ]);
    const ourRating: number | null =
      ratingAgg.length > 0
        ? Math.round(
            (ratingAgg.reduce((s, r) => s + (r._avg.rating ?? 0) * (r._count?._all ?? 0), 0) /
              Math.max(1, ratingAgg.reduce((s, r) => s + (r._count?._all ?? 0), 0))) *
              10,
          ) / 10
        : null;

    // The watch targets the top-3 competitors by (reviewCount, rating) —
    // the same "who matters most" ordering a local operator would use.
    const competitors = await this.prisma.client.competitor.findMany({
      where: { tenantId, businessId },
      orderBy: [{ reviewCount: 'desc' }, { rating: 'desc' }, { updatedAt: 'desc' }],
      take: 3,
    });

    const base: CompetitorWatchReport = {
      status: 'DIFFED',
      businessId,
      competitorCount: competitors.length,
      dimensions: [],
      ourRating,
      ourReviewCount: reviewCount,
      keywords: keywords.map((k) => ({
        term: k.term,
        position: k.lastSyncStatus === 'SUCCESS' ? k.position : null, // only observed positions
        lastSyncStatus: k.lastSyncStatus,
        belowFold: k.lastSyncStatus === 'SUCCESS' ? (k.position ?? 0) > 10 : false,
      })),
      recommendationsCreated: 0,
      recommendations: [],
      memoryRecorded: false,
    };

    if (competitors.length === 0) {
      base.status = 'NO_COMPETITORS';
      base.note = 'No competitor is seeded for this business. Seed competitors (owner or COMPETITOR_INTEL agent) to enable the watch — no diffs are invented from nothing.';
      return base;
    }

    let anyObserved = false;
    for (const c of competitors) {
      const dim: CompetitorDim = {
        competitorId: c.id,
        competitor: c.name,
        source: c.source,
        ourRating,
        ourReviewCount: reviewCount,
        theirRating: c.rating ?? null,
        theirReviewCount: c.reviewCount ?? null,
        ratingLags: null,
        reviewCountLags: null,
        observed: c.rating != null || c.reviewCount != null,
      };
      if (dim.observed) anyObserved = true;
      // A dimension is comparable only when BOTH sides carry real numbers.
      if (ourRating != null && dim.theirRating != null) dim.ratingLags = ourRating < dim.theirRating;
      if (reviewCount > 0 && dim.theirReviewCount != null) dim.reviewCountLags = reviewCount < dim.theirReviewCount;
      base.dimensions.push(dim);
    }

    if (competitors.length > 0 && !anyObserved && ourRating == null && reviewCount === 0) {
      base.status = 'NO_DATA';
      base.note = 'No comparable signals: the competitor rows carry no observed rating/count and this business has no synced reviews yet. Nothing was diffed or recommended.';
      return base;
    }
    if (anyObserved || (ourRating != null && reviewCount > 0)) {
      if (!anyObserved) base.status = 'PARTIAL';
    }

    // ── Deterministic recommendations (deduped by title; PENDING = owner decides) ──
    if (persist) {
      const created: { title: string; priority: string }[] = [];
      for (const dim of base.dimensions.filter((d) => d.observed)) {
        if (dim.ratingLags) {
          const r = await this.maybeCreateRecommendation(tenantId, businessId, {
            title: `Competitive gap: ${dim.competitor} out-ranks you on rating (${dim.theirRating}★ vs ${ourRating}★)`,
            problem: `Your synced Google rating (${ourRating}★) is below ${dim.competitor} (${dim.theirRating}★). Reviews are a top local-pack ranking input.`,
            source: 'COMPETITOR_WATCH',
            priority: 'MEDIUM',
            confidence: 0.6,
            evidence: {
              competitorId: dim.competitorId,
              competitorName: dim.competitor,
              competitorSource: dim.source, // provenance is never dropped
              ourRating,
              theirRating: dim.theirRating,
              ourReviewCount: reviewCount,
            },
            recommendedAction: 'Run a review-velocity push: request reviews at the point of service, reply to every new review (Tier A auto-replies are already available), and target a 4.5★+ average within 30 days.',
            benefit: 'Ratings directly feed Google local-pack ranking; closing a rating gap is the cheapest visibility win most local businesses have.',
          });
          if (r) created.push(r);
        }
        if (dim.reviewCountLags) {
          const r = await this.maybeCreateRecommendation(tenantId, businessId, {
            title: `Competitive gap: ${dim.competitor} out-reviews you on volume (${dim.theirReviewCount} vs ${reviewCount})`,
            problem: `${dim.competitor} has ${dim.theirReviewCount} Google reviews vs your ${reviewCount}. Review velocity is a local-pack input; thin volume loses trust and signal.`,
            source: 'COMPETITOR_WATCH',
            priority: 'MEDIUM',
            confidence: 0.55,
            evidence: { competitorId: dim.competitorId, competitorName: dim.competitor, competitorSource: dim.source, ourReviewCount: reviewCount, theirReviewCount: dim.theirReviewCount },
            recommendedAction: 'Add a post-visit review request to the close-of-service flow and track weekly velocity against the competitor set.',
            benefit: 'Matching the volume of the top local competitor restores the trust signal customers use before choosing.',
          });
          if (r) created.push(r);
        }
      }
      // SERP weakness: an observed keyword position beyond the first page.
      const weak = base.keywords.filter((k) => k.lastSyncStatus === 'SUCCESS' && k.position != null && k.position > 10);
      for (const k of weak.slice(0, 3)) {
        const r = await this.maybeCreateRecommendation(tenantId, businessId, {
          title: `Rank gap: "${k.term}" sits at position ${k.position}`,
          problem: `Your tracked keyword "${k.term}" is observed at Google position ${k.position} (beyond the first page). This is a verified observation, not an estimate.`,
          source: 'COMPETITOR_WATCH',
          priority: 'HIGH',
          confidence: 0.8,
          evidence: { keywordTerm: k.term, position: k.position, provider: 'keyword.lastSyncStatus=SUCCESS' },
          recommendedAction: 'Publish keyword-targeted GBP content on the plan cadence, add the term to a GBP post, and re-check rank weekly; a sub-10 position is the first measurable target.',
          benefit: 'First-page visibility for the highest-intent local query of the business.',
        });
        if (r) created.push(r);
      }
      base.recommendationsCreated = created.length;
      base.recommendations = created;
    }

    // LEARN: one durable fact so next week's watch can say "gap widened/closed".
    if (persist) {
      try {
        await this.memory.record({
          tenantId,
          businessId,
          category: 'competition',
          key: 'last_competitor_watch',
          value: {
            status: base.status,
            ourRating,
            ourReviewCount: reviewCount,
            competitors: base.dimensions.map((d) => ({ name: d.competitor, rating: d.theirRating, reviews: d.theirReviewCount, source: d.source, ratingLags: d.ratingLags, reviewCountLags: d.reviewCountLags })),
            weakKeywords: base.keywords.filter((k) => k.belowFold).map((k) => ({ term: k.term, position: k.position })),
            recommendationsCreated: base.recommendationsCreated,
            at: new Date().toISOString(),
          },
          source: 'AI_DERIVED',
          confidence: 0.6,
          ttlDays: 45,
        });
        base.memoryRecorded = true;
      } catch (e: any) {
        this.logger.warn(`Competitor-watch LEARN failed (${businessId}): ${e?.message}`);
      }
      await this.audit.record({
        tenantId,
        type: 'COMPETITOR_WATCH',
        source: 'competitors',
        businessId,
        payload: { status: base.status, competitorCount: base.competitorCount, recommendationsCreated: base.recommendationsCreated },
      });
    }

    if (base.status === 'DIFFED' || base.status === 'PARTIAL') {
      const weak = base.keywords.filter((k) => k.belowFold);
      base.note = `Diffed ${base.competitorCount} competitor(s): ${base.dimensions.filter((d) => d.ratingLags || d.reviewCountLags).length} with a gap, ${weak.length} weak tracked keyword(s). Competitor provenance is recorded in each recommendation's evidence.`;
    }
    return base;
  }

  async listCompetitors(tenantId: string, businessId: string) {
    const competitors = await this.prisma.client.competitor.findMany({
      where: { tenantId, businessId },
      orderBy: [{ reviewCount: 'desc' }, { rating: 'desc' }, { updatedAt: 'desc' }],
    });
    return { tenantId, businessId, count: competitors.length, competitors };
  }

  /**
   * Discover competitors from observed SERP results for tracked keywords.
   * Uses DataForSEO credentials directly (env vars) to avoid circular
   * dependencies between CompetitorsModule and SeoModule. From the organic
   * results we extract top entities not matching the business, deduplicate,
   * and upsert them as Competitor rows with source=SERP_RESULT.
   *
   * No fabricated data — if DataForSEO is unavailable the endpoint returns
   * a "no data" report.
   */
  async discoverCompetitors(
    tenantId: string,
    businessId: string,
    options: { keywordId?: string; maxPerKeyword?: number; country?: string; device?: string } = {},
  ): Promise<{ discovered: number; skipped: number; errors: number; competitors: any[]; note?: string }> {
    const business = await this.prisma.client.business.findFirst({ where: { id: businessId, tenantId } });
    if (!business) throw new NotFoundException('Business not found');

    const maxPerKw = options.maxPerKeyword ?? 5;
    const keywordFilter: any = { tenantId, businessId, isTracked: true };
    if (options.keywordId) keywordFilter.id = options.keywordId;
    const keywords = await this.prisma.client.keyword.findMany({ where: keywordFilter, take: 10 });
    if (keywords.length === 0) {
      return { discovered: 0, skipped: 0, errors: 0, competitors: [], note: 'No tracked keywords found' };
    }

    let discovered = 0;
    let skipped = 0;
    let errors = 0;
    const seen = new Set<string>();
    const found: any[] = [];

    for (const kw of keywords) {
      try {
        const items = await this.fetchSerpItems(
          kw.term, options.country || 'IN', options.device || 'desktop',
        );
        if (!items.length) {
          skipped++;
          continue;
        }

        const organic = items.filter((it: any) => it.item_type === 'organic').slice(0, maxPerKw);
        for (const item of organic) {
          const host = this.extractHost(item.url || '');
          const ownHost = this.extractHost(business.website || '');
          if (!host || host === ownHost) continue;
          if (seen.has(host)) continue;
          seen.add(host);

          const existing = await this.prisma.client.competitor.findFirst({
            where: { tenantId, businessId, website: host },
          });
          if (existing) {
            skipped++;
            continue;
          }

          const competitor = await this.prisma.client.competitor.create({
            data: {
              tenantId,
              businessId,
              name: item.title || host,
              website: host,
              gbpUrl: item.url || null,
              source: 'SEARCH_RESULT',
              sourceDetail: `SERP organic: "${kw.term}"`,
              description: item.description || null,
              metadata: { discoveredFrom: kw.term, rankInSerp: item.rank_absolute || item.rank },
            },
          });
          discovered++;
          found.push(competitor);
        }
      } catch {
        errors++;
      }
    }

    return { discovered, skipped, errors, competitors: found };
  }

  /** Fetch raw SERP organic items from DataForSEO using env credentials. */
  private async fetchSerpItems(keyword: string, country: string, device: string): Promise<any[]> {
    const login = process.env.DATAFORSEO_LOGIN ?? '';
    const password = process.env.DATAFORSEO_PASSWORD ?? '';
    if (!login || !password) return [];

    const { default: axios } = await import('axios');
    const url = `https://api.dataforseo.com/v3/serp/google/keywords/${encodeURIComponent(keyword)}?device=${device}&language_code=en&country_name=${country}&depth=20`;
    const response = await axios.post(url, [{}], {
      auth: { username: login, password },
      headers: { 'Content-Type': 'application/json' },
      timeout: 30000,
    });
    const item = response.data?.items?.[0];
    const code = item?.status_code ?? 0;
    if (code === 200 || code === 204) {
      return item?.result?.items ?? [];
    }
    return [];
  }

  private extractHost(url: string): string | null {
    try {
      const h = new URL(url.startsWith('http') ? url : `https://${url}`).hostname;
      return h.replace(/^www\./i, '').toLowerCase() || null;
    } catch {
      return null;
    }
  }

  /** Weekly sweep driver for the scheduler (tenant-scoped inside the loop). */
  async runWatchForTenant(tenantId: string): Promise<{ businesses: number; created: number; gated: number }> {
    const businesses = await this.prisma.client.competitor.findMany({
      where: { tenantId },
      distinct: ['businessId'],
      select: { businessId: true },
    });
    let created = 0;
    let gated = 0;
    for (const b of businesses) {
      try {
        const r = await this.runWatch(tenantId, b.businessId);
        if (r.status === 'NO_DATA' || r.status === 'NO_COMPETITORS') gated++;
        created += r.recommendationsCreated;
      } catch (e: any) {
        this.logger.warn(`Competitor watch failed for business ${b.businessId}: ${e?.message}`);
        gated++;
      }
    }
    return { businesses: businesses.length, created, gated };
  }

  private async maybeCreateRecommendation(
    tenantId: string,
    businessId: string,
    input: { title: string; problem: string; source: string; priority: string; confidence: number; evidence: Record<string, unknown>; recommendedAction: string; benefit: string },
  ) {
    // Idempotent within a watch cycle: an existing PENDING recommendation
    // with the same title wins — the owner already has this open.
    const existing = await this.prisma.client.recommendation.findFirst({
      where: { tenantId, businessId, title: input.title, status: 'PENDING' },
      select: { id: true },
    });
    if (existing) return null;
    const view = await this.recommendations.create({
      tenantId,
      businessId,
      title: input.title,
      problem: input.problem,
      source: input.source,
      priority: input.priority as any,
      confidence: input.confidence,
      evidence: input.evidence,
      recommendedAction: input.recommendedAction,
      benefit: input.benefit,
      aiGenerated: true,
    });
    return { title: view.title, priority: view.priority };
  }

  private honestNoData(businessId: string, status: CompetitorWatchReport['status'], note: string): CompetitorWatchReport {
    return {
      status,
      businessId,
      competitorCount: 0,
      dimensions: [],
      ourRating: null,
      ourReviewCount: 0,
      keywords: [],
      recommendationsCreated: 0,
      recommendations: [],
      memoryRecorded: false,
      note,
    };
  }
}
