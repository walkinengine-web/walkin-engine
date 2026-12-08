import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { GbpLocationService } from '../gbpaudit/gbp-location.service';
import { ProfileAuditService } from '../gbpaudit/profile-audit.service';
import { WebsiteAuditStoreService } from '../gbpaudit/website-audit-store.service';
import { HealthScoreService, DEFAULT_WEIGHTS } from '../gbpaudit/health-score.service';
import { RecommendationService } from '../gbpaudit/recommendation.service';
import { GeoGridService } from '../gbpaudit/geo-grid.service';
import { WebsiteAuditService } from '../gbpreport/website-audit.service';

export interface IntelligenceRun {
  businessId: string;
  profile: {
    auditId: string;
    status: string;
    completionScore: number | null;
    missingFields: string[];
    error?: string;
  };
  website: {
    status: string;
    overallScore: number | null;
    url?: string;
    error?: string;
  };
  health: {
    status: string;
    overallScore: number | null;
    note: string;
  };
  recommendationsCreated: number;
  dataAsOf: string;
}

/**
 * One honest, end-to-end intelligence pipeline for a business:
 *   1. fetch the live GBP location (or degrade to a documented failure)
 *   2. persist a ProfileAudit (real completion formula; unavailable fields
 *      excluded from the denominator — a 100 only when every verifiable
 *      field is present)
 *   3. persist a WebsiteAudit of the business's own website (real fetch)
 *   4. compute + persist a HealthScore from the real sub-scores (honest
 *      INSUFFICIENT_DATA when fewer than two sources exist)
 *   5. seed deterministic, evidence-backed recommendations (deduped)
 *
 * No step fabricates a number the data does not support.
 */
@Injectable()
export class GbpIntelligenceService {
  private readonly logger = new Logger(GbpIntelligenceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gbpLocation: GbpLocationService,
    private readonly websiteAuditService: WebsiteAuditService,
    private readonly profileAudit: ProfileAuditService,
    private readonly websiteStore: WebsiteAuditStoreService,
    private readonly healthScore: HealthScoreService,
    private readonly recommendations: RecommendationService,
    private readonly geoGrid: GeoGridService,
  ) {}

  async run(tenantId: string, businessId: string, _opts: { force?: boolean } = {}): Promise<IntelligenceRun> {
    const business = await this.prisma.client.business.findFirst({ where: { tenantId, id: businessId } });
    if (!business) throw new NotFoundException('Business not found');

    // 1) Live GBP location (honest states: not connected / token error / fetch error)
    const fetched = await this.gbpLocation.fetchRawLocation(tenantId, businessId);

    // 2) ProfileAudit — FAILED row when no location data (never a fabricated score)
    const profile = await this.profileAudit.runAudit(
      tenantId,
      businessId,
      fetched.locationId || '',
      fetched.location,
      fetched.error,
    );

    // 3) WebsiteAudit — GBP websiteUri falls back to the stored business website
    const websiteUrl = (fetched.location?.websiteUri as string | undefined) || (business.website as string | undefined) || '';
    const audit = await this.websiteAuditService.auditSite(websiteUrl || undefined, business.website || undefined);
    let websiteStatus: string;
    let websiteScore: number | null = null;
    if (!audit.url) {
      websiteStatus = 'NO_URL';
    } else {
      const stored = await this.websiteStore.persist(tenantId, businessId, audit);
      websiteStatus = stored.status;
      websiteScore = audit.reachable ? audit.score : null;
    }

    // 4) Health score from the real sub-scores
    const reviewScore = await this.computeReviewScore(tenantId, businessId);
    const keywordScore = await this.computeKeywordVisibility(tenantId, businessId);
    const health = await this.healthScore.computeAndPersist(
      {
        tenantId,
        businessId,
        locationId: fetched.locationId ?? undefined,
        profileCompletion: profile.completionScore,
        reviewScore,
        performanceScore: null, // not exposed by the v1 API — never fabricated
        keywordVisibilityScore: keywordScore,
        websiteScore,
      },
      DEFAULT_WEIGHTS,
    );

    // 5) Deterministic, evidence-backed AI recommendations from live data
    const generated = await this.recommendations.generateRecommendations(tenantId, businessId);
    const created = await this.recommendations.persistRecommendations(tenantId, businessId, generated);

    return {
      businessId,
      profile: {
        auditId: profile.auditId,
        status: profile.status,
        completionScore: profile.completionScore,
        missingFields: profile.missingFields,
        error: profile.error,
      },
      website: {
        status: websiteStatus,
        overallScore: websiteScore,
        url: websiteUrl || undefined,
        error:
          websiteStatus === 'NO_URL'
            ? 'No website URL to audit (not linked on the profile or business record).'
            : audit.reachable
              ? undefined
              : audit.recommendations?.[0],
      },
      health: { status: health.status, overallScore: health.overallScore, note: health.note },
      recommendationsCreated: created,
      dataAsOf: new Date().toISOString(),
    };
  }

  async latestRun(tenantId: string, businessId: string) {
    const [profile, website, health] = await Promise.all([
      this.profileAudit.getLatest(tenantId, businessId),
      this.websiteStore.getLatest(tenantId, businessId),
      this.healthScore.getLatest(tenantId, businessId),
    ]);
    return {
      businessId,
      hasData: Boolean(profile || website || health),
      profile,
      website,
      health,
    };
  }

  // ── recommendation delegation ──────────────────────────────────────

  async listRecommendations(tenantId: string, businessId: string, status?: string) {
    const rows = await this.recommendations.listByBusiness(tenantId, businessId, 50);
    return status ? rows.filter((r) => r.status === status) : rows;
  }

  async approveRecommendation(id: string, tenantId: string, _businessId: string, userId: string) {
    return this.recommendations.approve(id, tenantId, userId);
  }

  async rejectRecommendation(id: string, tenantId: string, _businessId: string, action: 'REJECTED' | 'DISMISSED') {
    return this.recommendations.reject(id, tenantId, action);
  }

  // ── geo grid (Module E — honest UNAVAILABLE cells without a location-aware provider) ──
  async runGeoGrid(
    tenantId: string,
    businessId: string,
    input: { keywordId: string; gridSize?: number; targetUrl?: string; checkDepth?: number },
  ) {
    const keyword = await this.prisma.client.keyword.findFirst({ where: { tenantId, id: input.keywordId } });
    if (!keyword) throw new NotFoundException('Keyword not found');
    const gridSize = (input.gridSize === 3 || input.gridSize === 5 || input.gridSize === 7 || input.gridSize === 9
      ? input.gridSize
      : 5) as 3 | 5 | 7 | 9;

    let center =
      keyword.latitude != null && keyword.longitude != null
        ? { latitude: keyword.latitude, longitude: keyword.longitude }
        : null;
    if (!center) {
      const fetched = await this.gbpLocation.fetchRawLocation(tenantId, businessId);
      if (fetched.location?.latlng?.latitude != null && fetched.location?.latlng?.longitude != null) {
        center = { latitude: fetched.location.latlng.latitude, longitude: fetched.location.latlng.longitude };
      }
    }
    if (!center) {
      throw new BadRequestException('No location coordinates available to center the geo grid.');
    }

    const business = await this.prisma.client.business.findFirst({ where: { id: businessId } });
    const targetUrl = input.targetUrl || business?.website || undefined;
    // The Serper places provider centres on a named area in the query — pass
    // the business's city/state label through so observations land in-region.
    const area = business?.city ?? business?.state ?? undefined;
    return this.geoGrid.runGrid(tenantId, businessId, keyword.id, keyword.term, center, gridSize, {
      targetUrl,
      checkDepth: input.checkDepth,
      area,
    });
  }

  // ── helpers ────────────────────────────────────────────────────────

  /** 0-100 review health: avg rating (×20) blended with the response rate. Null when there are no reviews. */
  private async computeReviewScore(tenantId: string, businessId: string): Promise<number | null> {
    const agg = await this.prisma.client.review.aggregate({
      where: { tenantId, businessId },
      _avg: { rating: true },
      _count: { _all: true },
    });
    if (!agg._count._all || agg._avg.rating == null) return null;
    const avg = agg._avg.rating;
    const responded = await this.prisma.client.review.count({ where: { tenantId, businessId, respondedAt: { not: null } } });
    const replyRate = responded / agg._count._all;
    return Math.round(Math.min(100, ((avg / 5) * 60 + replyRate * 40) * 100) / 100);
  }

  /**
   * 0-100 local-keyword visibility from the newest observed ranking snapshots.
   * Only OBSERVED snapshots with a real position count; NOT_FOUND / API_ERROR
   * rows are excluded. Null when nothing has been observed yet.
   */
  private async computeKeywordVisibility(tenantId: string, businessId: string): Promise<number | null> {
    const snaps = await this.prisma.client.rankingSnapshot.findMany({
      where: { tenantId, businessId, status: 'OBSERVED', position: { gt: 0 } },
      orderBy: { checkedAt: 'desc' },
      take: 100,
      select: { position: true },
    });
    if (!snaps.length) return null;
    const avgPos = snaps.reduce((s, x) => s + (x.position ?? 0), 0) / snaps.length;
    // position 1 → 100, position 20+ → 0 (linear)
    return Math.max(0, Math.min(100, Math.round(100 - ((avgPos - 1) / 19) * 100)));
  }

  /**
   * Deterministic, evidence-backed recommendations. Each item carries the
   * actual gap it was derived from (evidence), is labelled CALCULATED (never
   * "Google says"), and is only created when no open PENDING item with the
   * same title exists — re-runs do not spam the queue.
   */
  private async seedRecommendations(
    tenantId: string,
    businessId: string,
    ctx: { missingFields: string[]; websiteStatus: string; keywordScore: number | null; reviewCount: number },
  ): Promise<number> {
    const open = await this.prisma.client.recommendation.findMany({
      where: { tenantId, businessId, status: 'PENDING' },
      select: { title: true },
    });
    const openTitles = new Set(open.map((r) => r.title));

    type Seed = {
      title: string;
      problem: string;
      evidence: Record<string, any>;
      recommendedAction: string;
      priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
      confidence: number;
    };
    const seeds: Seed[] = [];

    const push = (seed: Seed) => {
      if (openTitles.has(seed.title)) return;
      openTitles.add(seed.title);
      seeds.push(seed);
    };

    const fieldSpecs: Record<string, Omit<Seed, 'evidence'>> = {
      website: {
        title: 'Link your website on the Google Business Profile',
        problem: 'The GBP has no website URL, so Google cannot point profile visitors to your site.',
        recommendedAction: 'Add your website URL in Google Business Profile (Business Information → Website).',
        priority: 'HIGH',
        confidence: 0.95,
      },
      primaryPhone: {
        title: 'Add a phone number to your Google Business Profile',
        problem: 'No phone number is set, so "call" actions from Maps have nowhere to go.',
        recommendedAction: 'Add your primary phone number in Google Business Profile.',
        priority: 'HIGH',
        confidence: 0.95,
      },
      primaryCategory: {
        title: 'Set the primary category on your profile',
        problem: 'Without a primary category, local search matching is much weaker.',
        recommendedAction: 'Choose the single most accurate primary category in Google Business Profile.',
        priority: 'CRITICAL',
        confidence: 0.95,
      },
      additionalCategories: {
        title: 'Add extra categories that match your services',
        problem: 'Only one category is set; extra categories widen which searches can find you.',
        recommendedAction: 'Add every genuinely-accurate additional category in Google Business Profile.',
        priority: 'MEDIUM',
        confidence: 0.9,
      },
      addressLocality: {
        title: 'Complete the street address (town) on your profile',
        problem: 'The address has no town/city, which weakens local match.',
        recommendedAction: 'Complete the full address in Google Business Profile.',
        priority: 'HIGH',
        confidence: 0.95,
      },
      addressPostalCode: {
        title: 'Add the postal code to your profile address',
        problem: 'Postal code missing from the address.',
        recommendedAction: 'Complete the postal code in Google Business Profile.',
        priority: 'MEDIUM',
        confidence: 0.95,
      },
      addressLines: {
        title: 'Add the street address lines to your profile',
        problem: 'No street-level address is set.',
        recommendedAction: 'Add the full street address in Google Business Profile.',
        priority: 'HIGH',
        confidence: 0.95,
      },
      regularHours: {
        title: 'Add your opening hours',
        problem: 'No regular opening hours are listed, so customers cannot tell if you are open.',
        recommendedAction: 'Set weekly opening hours in Google Business Profile.',
        priority: 'MEDIUM',
        confidence: 0.95,
      },
      latlng: {
        title: 'Pin the exact store location on the map',
        problem: 'The store location is not pinned on the map — directions and "near me" results are hurt.',
        recommendedAction: 'Drag the pin to the exact storefront location in Google Business Profile.',
        priority: 'HIGH',
        confidence: 0.95,
      },
    };

    for (const field of ctx.missingFields) {
      const spec = fieldSpecs[field];
      if (spec) {
        push({
          ...spec,
          evidence: { missingField: field, source: 'ProfileAudit', missingFields: ctx.missingFields },
        });
      }
    }

    if (ctx.websiteStatus === 'NO_URL') {
      push({
        title: 'Website not audited — no URL available',
        problem: 'No website URL is available to audit (profile has no website linked).',
        evidence: { websiteStatus: ctx.websiteStatus, source: 'WebsiteAudit' },
        recommendedAction: 'Link a live website on your Google Business Profile, then re-run the audit.',
        priority: 'MEDIUM',
        confidence: 0.9,
      });
    } else if (ctx.websiteStatus === 'FAILED') {
      push({
        title: 'Website audit failed — site unreachable or erroring',
        problem: 'The website audit could not complete (site unreachable or returned an error).',
        evidence: { websiteStatus: ctx.websiteStatus, source: 'WebsiteAudit' },
        recommendedAction: 'Verify the website URL is live and publicly reachable, then re-run the audit.',
        priority: 'HIGH',
        confidence: 0.85,
      });
    }

    if (ctx.keywordScore === null) {
      push({
        title: 'No local keyword rankings tracked yet',
        problem: 'There are no observed local keyword positions for this business, so search visibility is unknown.',
        evidence: { keywordScore: null, source: 'RankingSnapshot' },
        recommendedAction: 'Start tracking 5–10 local keywords (e.g. "category in your town") so we can measure visibility over time.',
        priority: 'MEDIUM',
        confidence: 0.8,
      });
    } else if (ctx.keywordScore < 40) {
      push({
        title: 'Local keyword visibility is low',
        problem: `Average observed position is outside the top of page one (visibility score ${ctx.keywordScore}/100).`,
        evidence: { keywordScore: ctx.keywordScore, source: 'RankingSnapshot' },
        recommendedAction: 'Tighten profile completeness, add review responses, and keep a small number of focused local keywords tracked.',
        priority: 'HIGH',
        confidence: 0.7,
      });
    }

    if (ctx.reviewCount === 0) {
      push({
        title: 'No reviews on record',
        problem: 'No reviews are stored for this business, which limits both credibility and review-based ranking signals.',
        evidence: { reviewCount: 0, source: 'Review' },
        recommendedAction: 'Ask happy customers to leave a Google review; respond to every review within 48 hours.',
        priority: 'HIGH',
        confidence: 0.85,
      });
    }

    let created = 0;
    for (const s of seeds) {
      await this.recommendations.create({
        tenantId,
        businessId,
        title: s.title,
        problem: s.problem,
        evidence: s.evidence,
        source: 'CALCULATED',
        recommendedAction: s.recommendedAction,
        priority: s.priority,
        confidence: s.confidence,
        aiGenerated: false,
      });
      created++;
    }
    return created;
  }
}
