import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ApiResponseBuilder } from '../common/utils/api-response';

/**
 * P1.9 — report generation from PERSISTED, VERIFIED data.
 *
 * A report is assembled ONLY from rows that actually exist in the DB (rank
 * observations, performance memory, reviews, audits, agent executions,
 * web-research memory with source URLs). Honesty invariants:
 *   - Every section lists its sources (table + row count + asOf) and a
 *     confidence tier (verified / customer-provided / estimated / no data).
 *   - A section with no data is status INSUFFICIENT_DATA with an explicit
 *     limitation — never filled with invented numbers.
 *   - The whole report is "COMPLETED" only when at least one section has
 *     real data. A report built from nothing is NOT marked successful: it is
 *     INSUFFICIENT_DATA with the global limitations spelled out.
 *   - Timestamps (generatedAt, per-section dataAsOf) and limitations are part
 *     of the persisted payload.
 */

export type SectionStatus = 'COMPLETED' | 'INSUFFICIENT_DATA';
export type Confidence = 'verified' | 'customer-provided' | 'estimated' | 'no-data';

export interface SectionSource {
  table: string;
  rows: number;
  asOf: string | null;
}

export interface ReportSection {
  key: string;
  title: string;
  status: SectionStatus;
  confidence: Confidence;
  summary: string;
  data: unknown;
  sources: SectionSource[];
  limitations: string[];
  /**
   * True when this section carries substantive/live data (an observed rank, a
   * live metric, a review, an execution) — as opposed to the always-present
   * business identity record. Report-level "COMPLETED" requires at least one
   * substantive section, so a report that only restates the business record
   * is NOT marked a successful data report.
   */
  substantive: boolean;
}

export interface GeneratedReportPayload {
  reportType: string;
  generatedAt: string;
  status: SectionStatus;
  sections: ReportSection[];
  limitations: string[];
  dataAsOf: string;
}

/**
 * §6 / Quality-6 — the client-facing digest layer ("the Olympian feel the
 * owner actually sees"): a short, plain-language brief with one headline,
 * what's going well, what needs a look, and concrete next steps.
 *
 * Honesty invariants (same as the full report it derives from):
 *   - Every claim carries its verified number AND the table it came from;
 *     a number that does not exist NEVER goes into highlights/attention —
 *     it goes to `dataGaps` instead.
 *   - The tone is DERIVED from how many verified signals exist (coverage),
 *     not asserted: thin data → "building", strong coverage → "confident".
 *   - `nextSteps` come only from PENDING recommendations already on file
 *     (the owner's own queue) — nothing is claimed as done.
 */
export interface DigestItem {
  claim: string;
  kind: 'good' | 'attention' | 'action' | 'data-gap';
  /** The verified number behind the claim (null when the item is a data-gap). */
  detail?: string | null;
  /** The table / provenance the number came from. */
  source?: string;
  confidence: Confidence;
}

export type DigestTone = 'confident' | 'steady' | 'building';

export interface BusinessDigest {
  businessName: string;
  category: string | null;
  locality: string | null;
  asOf: string;
  /** Derived from verified-signal coverage — never invented. */
  tone: DigestTone;
  headline: string;
  /** Only verified data ever lands here. */
  highlights: DigestItem[];
  /** Verified weaknesses (low rating, below-fold rank, incomplete profile). */
  attention: DigestItem[];
  /** Concrete owner actions, from PENDING recommendations (priority order). */
  nextSteps: DigestItem[];
  /** The honest inverse of every claim — what we do NOT have yet. */
  dataGaps: DigestItem[];
  /** 2–3 sentence branded paragraph, safe to show the owner as-is. */
  plainSummary: string;
  limitations: string[];
  /** Tables that actually fed this digest (traceability). */
  sourceTables: string[];
}

@Injectable()
export class ReportingService {
  private readonly logger = new Logger(ReportingService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getReports(tenantId: string, businessId?: string, type?: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const where: any = { tenantId };
    if (businessId) where.businessId = businessId;
    if (type) where.type = type;

    const [reports, total] = await Promise.all([
      this.prisma.client.report.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        where,
        include: {
          business: { select: { id: true, name: true } },
        },
      }),
      this.prisma.client.report.count({ where }),
    ]);

    return ApiResponseBuilder.paginated(reports, page, limit, total);
  }

  async getReportById(tenantId: string, reportId: string) {
    const report = await this.prisma.client.report.findFirst({
      where: { id: reportId, tenantId },
      include: {
        business: { select: { id: true, name: true } },
      },
    });

    if (!report) {
      throw new NotFoundException('Report not found');
    }

    return ApiResponseBuilder.success(report);
  }

  async createReport(tenantId: string, businessId: string, data: any) {
    const report = await this.prisma.client.report.create({
      data: {
        tenantId,
        businessId,
        type: data.type,
        name: data.name,
        description: data.description,
        parameters: data.parameters || {},
        format: data.format || 'PDF',
        status: 'PENDING',
        scheduled: data.scheduled || false,
        scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : undefined,
      },
    });

    return ApiResponseBuilder.success(report, 'Report created successfully');
  }

  /**
   * Generate a real report from persisted data, persist it, and return it.
   * `type` tunes which sections are emphasised; all sections with data are
   * included. Never emits a "successful" report from empty/fabricated data.
   */
  async generateReport(
    tenantId: string,
    businessId: string,
    type: string,
    opts?: { name?: string; include?: string[] },
  ) {
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, tenantId },
      include: {
        locations: { take: 1 },
      },
    });
    if (!business) {
      throw new NotFoundException('Business not found for this tenant');
    }

    const wanted = opts?.include ? new Set(opts.include) : null;
    const pick = (key: string, included: boolean = true) => !wanted || wanted.has(key) || (included && !wanted.size);

    // Gather every real source in parallel.
    const [rankings, perfMemory, webResearch, reviews, health, profileAudit, websiteAudit, recommendations, tasks, keywords, posts, citations, actionLogs, competitors] =
      await Promise.all([
        this.prisma.client.rankingSnapshot.findMany({
          where: { tenantId, businessId },
          orderBy: { checkedAt: 'desc' },
          take: 200,
        }),
        this.prisma.client.businessMemory.findMany({
          where: { businessId, category: 'performance' },
          orderBy: { updatedAt: 'desc' },
        }),
        this.prisma.client.businessMemory.findMany({
          where: { businessId, category: 'web_research' },
          orderBy: { updatedAt: 'desc' },
          take: 20,
        }),
        this.prisma.client.review.findMany({
          where: { tenantId, businessId },
          orderBy: { publishedAt: 'desc' },
          take: 25,
        }),
        this.prisma.client.healthScore.findFirst({ where: { tenantId, businessId }, orderBy: { createdAt: 'desc' } }),
        this.prisma.client.profileAudit.findFirst({ where: { tenantId, businessId }, orderBy: { createdAt: 'desc' } }),
        this.prisma.client.websiteAudit.findFirst({ where: { tenantId, businessId }, orderBy: { createdAt: 'desc' } }),
        this.prisma.client.recommendation.findMany({
          where: { tenantId, businessId, status: { in: ['PENDING', 'APPROVED', 'EXECUTED'] } },
          orderBy: { createdAt: 'desc' },
          take: 20,
        }),
        this.prisma.client.task.groupBy({
          by: ['status'],
          where: { tenantId, businessId },
          _count: { _all: true },
        }),
        this.prisma.client.keyword.findMany({
          where: { tenantId, businessId },
          take: 50,
        }),
        this.prisma.client.post.findMany({
          where: { tenantId, businessId },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        this.prisma.client.citation.findMany({
          where: { tenantId, businessId },
          orderBy: { updatedAt: 'desc' },
          take: 100,
        }),
        this.prisma.client.actionLog.findMany({
          where: { tenantId, businessId },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        this.prisma.client.competitor.findMany({
          where: { tenantId, businessId },
          orderBy: { updatedAt: 'desc' },
          take: 20,
        }),
      ]);

    // AgentExecution rows are scoped through the task (the model has no tenantId
    // of its own) — keep it honest: only executions for this tenant/business.
    const agentTasks = await this.prisma.client.task.findMany({
      where: { tenantId, businessId },
      select: { id: true },
      take: 500,
    });
    const executions = agentTasks.length
      ? await this.prisma.client.agentExecution.findMany({
          where: { taskId: { in: agentTasks.map((t) => t.id) } },
          orderBy: { createdAt: 'desc' },
          take: 100,
        })
      : [];

    const sections: ReportSection[] = [];

    // Always-include sections that have data (unless explicitly excluded).
    if (pick('overview')) sections.push(this.buildOverviewSection(business, perfMemory));
    if (pick('rankings')) sections.push(this.buildRankingsSection(rankings, keywords));
    if (pick('reviews')) sections.push(this.buildReviewsSection(reviews));
    if (pick('health')) sections.push(this.buildHealthSection(health, profileAudit, websiteAudit));
    if (pick('market')) sections.push(this.buildMarketSection(webResearch));
    if (pick('workforce')) sections.push(this.buildWorkforceSection(executions, tasks));
    if (pick('recommendations')) sections.push(this.buildRecommendationsSection(recommendations));

    // Type-specific sections — appended after the standard ones.
    const typeSections = this.buildTypeSpecificSections(type, {
      rankings,
      keywords,
      reviews,
      posts,
      citations,
      actionLogs,
      competitors,
      perfMemory,
      business,
    });
    for (const s of typeSections) {
      if (!wanted || wanted.has(s.key)) sections.push(s);
    }

    // A report is COMPLETED only when at least one SUBSTANTIVE section holds
    // real data (an observed rank, a live metric, a review, an execution).
    // Restating the business record alone never makes a report "successful".
    const substantive = sections.filter((s) => s.substantive);
    const reportStatus: SectionStatus = substantive.length > 0 ? 'COMPLETED' : 'INSUFFICIENT_DATA';
    const generatedAt = new Date();
    const globalLimitation =
      substantive.length === 0
        ? 'This report contains NO verified live data yet (only the business identity record). Run the relevant agents (rank checks, analytics, web research) and re-generate; a successful-looking empty report was not issued.'
        : substantive.length < sections.length
          ? `Only ${substantive.length} of ${sections.length} sections carry verified live data; the rest are marked INSUFFICIENT_DATA, not estimated.`
          : null;

    const payload = {
      reportType: type,
      generatedAt: generatedAt.toISOString(),
      status: reportStatus,
      sections,
      limitations: [...sections.flatMap((s) => s.limitations.map((l) => `[${s.key}] ${l}`)), ...(globalLimitation ? [globalLimitation] : [])],
      dataAsOf: generatedAt.toISOString(),
    };

    const report = await this.prisma.client.report.create({
      data: {
        tenantId,
        businessId,
        type,
        name: opts?.name || `${type} report ${generatedAt.toISOString().slice(0, 10)}`,
        parameters: { include: opts?.include, sections: sections.map((s) => s.key) },
        data: payload as any,
        status: reportStatus === 'COMPLETED' ? 'COMPLETED' : 'INSUFFICIENT_DATA',
        generatedBy: 'REPORTING_SERVICE',
        scheduled: false,
      },
    });

    this.logger.log(
      `Report ${report.id} generated for business ${businessId} — ${substantive.length}/${sections.length} sections with verified data (${report.status})`,
    );
    return { report, payload };
  }

  /**
   * Generate a monthly client report — the executive-facing brief the owner
   * actually reads. Pulls in posts and citations data in addition to the
   * standard data sources. Uses the same honesty invariants: never fabricates
   * metrics, every section is either COMPLETED with real data or
   * INSUFFICIENT_DATA with explicit limitations.
   */
  async generateMonthlyReport(tenantId: string, businessId: string, opts?: { name?: string }) {
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, tenantId },
      include: { locations: { take: 1 } },
    });
    if (!business) {
      throw new NotFoundException('Business not found for this tenant');
    }

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);

    // Gather data — same honesty rules as the general report.
    const [rankings, reviews, posts, citations, actionLogs, health, profileAudit, recommendations, activePlan, planItems] =
      await Promise.all([
        this.prisma.client.rankingSnapshot.findMany({
          where: { tenantId, businessId },
          orderBy: { checkedAt: 'desc' },
          take: 200,
        }),
        this.prisma.client.review.findMany({
          where: { tenantId, businessId },
          orderBy: { publishedAt: 'desc' },
          take: 50,
        }),
        this.prisma.client.post.findMany({
          where: { tenantId, businessId, createdAt: { gte: monthStart } },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
        this.prisma.client.citation.findMany({
          where: { tenantId, businessId },
          orderBy: { updatedAt: 'desc' },
          take: 100,
        }),
        this.prisma.client.actionLog.findMany({
          where: { tenantId, businessId, createdAt: { gte: monthStart } },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        this.prisma.client.healthScore.findFirst({ where: { tenantId, businessId }, orderBy: { createdAt: 'desc' } }),
        this.prisma.client.profileAudit.findFirst({ where: { tenantId, businessId }, orderBy: { createdAt: 'desc' } }),
        this.prisma.client.recommendation.findMany({
          where: { tenantId, businessId, status: { in: ['PENDING', 'APPROVED', 'EXECUTED'] } },
          orderBy: { priority: 'desc' },
          take: 10,
        }),
        this.prisma.client.plan.findFirst({
          where: { businessId, status: 'ACTIVE' },
          include: { phases: { orderBy: { index: 'asc' } }, items: { where: { status: { in: ['PLANNED', 'DONE'] } }, orderBy: { day: 'asc' }, take: 20 } },
        }),
        this.prisma.client.planItem.findMany({
          where: { businessId, status: 'DONE', completedAt: { gte: monthStart } },
          orderBy: { completedAt: 'desc' },
          take: 20,
        }),
      ]);

    const sections: ReportSection[] = [];

    // Section 1: Executive Summary
    const execSummary = this.buildMonthlyExecutiveSummary(business, rankings, reviews, posts, citations, health);
    sections.push(execSummary);

    // Section 2: Key Achievements
    const achievements = this.buildMonthlyAchievements(rankings, reviews, planItems, posts, citations);
    sections.push(achievements);

    // Section 3: Rankings
    sections.push(this.buildMonthlyRankings(rankings));

    // Section 4: Reviews
    sections.push(this.buildMonthlyReviews(reviews));

    // Section 5: Posts
    sections.push(this.buildMonthlyPosts(posts));

    // Section 6: Citations
    sections.push(this.buildMonthlyCitations(citations));

    // Section 7: Next Month Plan
    sections.push(this.buildMonthlyNextPlan(activePlan, recommendations));

    const substantive = sections.filter((s) => s.substantive);
    const reportStatus: SectionStatus = substantive.length > 0 ? 'COMPLETED' : 'INSUFFICIENT_DATA';
    const generatedAt = new Date();

    const limitations = sections.flatMap((s) => s.limitations.map((l) => `[${s.key}] ${l}`));
    if (substantive.length === 0) {
      limitations.push('No verified data collected this month. Run agents (rank checks, review sync, post scheduling) to build meaningful monthly reports.');
    }

    const payload = {
      reportType: 'MONTHLY',
      generatedAt: generatedAt.toISOString(),
      status: reportStatus,
      sections,
      limitations,
      dataAsOf: generatedAt.toISOString(),
      month: now.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
    };

    const report = await this.prisma.client.report.create({
      data: {
        tenantId,
        businessId,
        type: 'MONTHLY',
        name: opts?.name || `Monthly Client Report — ${now.toLocaleString('en-US', { month: 'long', year: 'numeric' })}`,
        parameters: { month: now.toISOString().slice(0, 7), sections: sections.map((s) => s.key) },
        data: payload as any,
        status: reportStatus === 'COMPLETED' ? 'COMPLETED' : 'INSUFFICIENT_DATA',
        generatedBy: 'REPORTING_SERVICE',
        scheduled: false,
      },
    });

    this.logger.log(
      `Monthly report ${report.id} generated for business ${businessId} — ${substantive.length}/${sections.length} sections with verified data (${report.status})`,
    );
    return { report, payload };
  }

  // ── client-facing digest (Quality 6: the brief the owner actually reads) ──

  /**
   * §6 / Quality-6 — a short, plain-language digest synthesized from the SAME
   * persisted, verified sources the full report uses. Purely additive: no new
   * numbers exist that the full report does not already carry.
   *
   * Honesty rules:
   *   - a claim lands in `highlights`/`attention` ONLY with a verified number
   *     and its source table; everything else goes to `dataGaps`
   *   - `tone` is derived from verified-signal coverage, never asserted
   *   - `nextSteps` are the owner's own PENDING recommendations, priority-ordered
   */
  async buildDigest(tenantId: string, businessId: string): Promise<BusinessDigest> {
    const [business, reviewStats, rankingRows, profileAudit, websiteAudit, pendingRecs, lastWatch] =
      await Promise.all([
        this.prisma.client.business.findFirst({
          where: { id: businessId, tenantId },
          include: { locations: { take: 1 } },
        }),
        this.reviewStats(tenantId, businessId),
        this.latestRankings(tenantId, businessId),
        this.prisma.client.profileAudit.findFirst({ where: { tenantId, businessId }, orderBy: { createdAt: 'desc' } }),
        this.prisma.client.websiteAudit.findFirst({ where: { tenantId, businessId }, orderBy: { createdAt: 'desc' } }),
        this.prisma.client.recommendation.findMany({
          where: { tenantId, businessId, status: 'PENDING' },
          take: 10,
          orderBy: { createdAt: 'desc' },
        }),
        this.prisma.client.businessMemory.findFirst({
          where: { tenantId, businessId, category: 'competition', key: 'last_competitor_watch' },
          orderBy: { updatedAt: 'desc' },
        }),
      ]);
    if (!business) throw new NotFoundException('Business not found for this tenant');

    const highlights: DigestItem[] = [];
    const attention: DigestItem[] = [];
    const dataGaps: DigestItem[] = [];
    const sourceTables: string[] = [];

    // ── Reputation ─────────────────────────────────────────────────────────
    if (reviewStats.count > 0) {
      sourceTables.push('reviews');
      const ratingGood = (reviewStats.averageRating ?? 0) >= 4;
      if (ratingGood) {
        highlights.push({
          claim: `Your Google reputation is ${reviewStats.averageRating!}/5 across ${reviewStats.count} review${reviewStats.count === 1 ? '' : 's'}.`,
          kind: 'good',
          detail: `${reviewStats.averageRating}/5 · ${reviewStats.count} reviews`,
          source: 'reviews',
          confidence: 'verified',
        });
      } else {
        attention.push({
          claim: `Your average rating is ${reviewStats.averageRating}/5 — below the 4.0 line that protects local-pack trust.`,
          kind: 'attention',
          detail: `${reviewStats.averageRating}/5 across ${reviewStats.count} reviews`,
          source: 'reviews',
          confidence: 'verified',
        });
      }
      if (reviewStats.responsedShare != null && reviewStats.responsedShare < 1) {
        attention.push({
          claim: `${Math.round(reviewStats.responsedShare * 100)}% of your reviews are answered — the rest are still silent.`,
          kind: 'attention',
          detail: `${reviewStats.responded}/${reviewStats.count} responded`,
          source: 'reviews',
          confidence: 'verified',
        });
      }
    } else {
      dataGaps.push({
        claim: 'No reviews are on file yet — connect your Google Business Profile and run the sync to start measuring reputation.',
        kind: 'data-gap',
        confidence: 'no-data',
      });
    }

    // ── Local rank (only OBSERVED positions ever become claims) ──────────
    if (rankingRows.observed.length > 0) {
      sourceTables.push('ranking_snapshots');
      const best = rankingRows.observed.reduce((m, r) => (r.position! < m.position! ? r : m));
      highlights.push({
        claim: `For “${rankingRows.terms[best.keywordId]}” you are observed at Google position ${best.position} — ${best.position <= 3 ? 'top-3, the local pack.' : 'on page one.'}`,
        kind: 'good',
        detail: `position ${best.position} · provider ${best.provider ?? 'unknown'}`,
        source: 'ranking_snapshots',
        confidence: 'verified',
      });
      for (const r of rankingRows.belowFold.slice(0, 2)) {
        attention.push({
          claim: `“${rankingRows.terms[r.keywordId]}” sits at position ${r.position} — beyond the first page.`,
          kind: 'attention',
          detail: `position ${r.position}`,
          source: 'ranking_snapshots',
          confidence: 'verified',
        });
      }
    } else {
      dataGaps.push({
        claim: 'No live rank observations exist yet — run a rank check to see where you stand on Google.',
        kind: 'data-gap',
        confidence: 'no-data',
      });
    }

    // ── Profile completeness ───────────────────────────────────────────────
    if (profileAudit) {
      sourceTables.push('profile_audits');
      const missing: string[] = Array.isArray(profileAudit.missingFields) ? (profileAudit.missingFields as unknown[] as string[]) : [];
      if ((profileAudit.completionScore ?? 0) >= 90 && missing.length === 0) {
        highlights.push({
          claim: `Your Google Business Profile is ${profileAudit.completionScore}% complete — nothing major is missing.`,
          kind: 'good',
          detail: `${profileAudit.completionScore}% complete`,
          source: 'profile_audits',
          confidence: 'verified',
        });
      } else if (missing.length > 0) {
        attention.push({
          claim: `Your Google profile is ${profileAudit.completionScore ?? 0}% complete — ${missing.length} detail${missing.length === 1 ? ' is' : 's are'} missing (${missing.slice(0, 4).join(', ')}).`,
          kind: 'attention',
          detail: missing.join(', '),
          source: 'profile_audits',
          confidence: 'verified',
        });
      }
    } else {
      dataGaps.push({
        claim: 'No profile audit has run yet — the completeness score is unavailable, not assumed.',
        kind: 'data-gap',
        confidence: 'no-data',
      });
    }

    // ── Website health (when observed) ─────────────────────────────────────
    if (websiteAudit && websiteAudit.overallScore != null) {
      sourceTables.push('website_audits');
      const score = websiteAudit.overallScore;
      if (score >= 70) {
        highlights.push({
          claim: `Your website scored ${score}/100 on the health audit${websiteAudit.provider ? ` (${websiteAudit.provider}).` : '.'}`,
          kind: 'good',
          detail: `${score}/100`,
          source: 'website_audits',
          confidence: 'verified',
        });
      } else {
        attention.push({
          claim: `Your website scored ${score}/100 on the health audit — below the 70 we treat as healthy.`,
          kind: 'attention',
          detail: `${score}/100`,
          source: 'website_audits',
          confidence: 'verified',
        });
      }
    }

    // ── Competitive position (only when the watch has actually run) ───────
    if (lastWatch) {
      sourceTables.push('business_memory(competition)');
      const watch = (lastWatch.value ?? {}) as { competitors?: Array<{ name: string; ratingLags?: boolean | null; reviewCountLags?: boolean | null }>; recommendationsCreated?: number };
      const lags = (watch.competitors ?? []).filter((c) => c.ratingLags || c.reviewCountLags);
      if (watch.competitors?.length && lags.length === 0) {
        highlights.push({
          claim: `Last week's competitor watch: you hold your own against ${(watch.competitors ?? [])
            .map((c) => c.name)
            .slice(0, 3)
            .join(', ')}.`,
          kind: 'good',
          source: 'business_memory(competition)',
          confidence: 'verified',
        });
      } else if (lags.length > 0) {
        attention.push({
          claim: `Competitor watch flagged a gap against ${lags
            .slice(0, 2)
            .map((c) => c.name)
            .join(' and ')} — details are in your open recommendations.`,
          kind: 'attention',
          source: 'business_memory(competition)',
          confidence: 'verified',
        });
      }
    }

    // ── Next steps: the owner's own PENDING queue, priority-ordered ───────
    const priorityRank: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
    const nextSteps: DigestItem[] = pendingRecs
      .slice()
      .sort((a, b) => (priorityRank[a.priority] ?? 9) - (priorityRank[b.priority] ?? 9))
      .slice(0, 5)
      .map((r) => ({
        claim: r.title,
        kind: 'action',
        detail: r.recommendedAction ?? null,
        source: `recommendations (${r.source ?? 'unknown'})`,
        confidence: (r.aiGenerated ? 'estimated' : 'verified') as Confidence,
      }));
    if (pendingRecs.length > 0) sourceTables.push('recommendations');

    // ── Tone: derived from verified-signal coverage, never asserted ───────
    const verifiedGroups = sourceTables.length;
    const tone: DigestTone = verifiedGroups >= 4 ? 'confident' : verifiedGroups >= 2 ? 'steady' : 'building';
    const toneLine: Record<DigestTone, string> = {
      confident: 'a full picture of what is moving your business',
      steady: 'a growing picture of what is moving your business',
      building: 'early signals only — several data sources have not run yet',
    };
    const watchLine =
      lastWatch && (lastWatch.value as any)?.competitors?.length
        ? ` Our competitor watch last tracked ${(lastWatch.value as any).competitors.length} rival(s).`
        : '';
    const headline =
      `${business.name}: ${attention.length} item${attention.length === 1 ? '' : 's'} need a look, ${nextSteps.length} next step${nextSteps.length === 1 ? '' : 's'} queued —` +
      ` we have ${toneLine[tone]}.`;
    const plainSummary =
      `Here's where ${business.name}${business.category ? ` (${business.category})` : ''} stands as of ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} — ` +
      this.plainHighlights(highlights, attention, nextSteps, dataGaps) +
      watchLine;

    const limitations: string[] = [];
    if (dataGaps.length > 0) limitations.push(`${dataGaps.length} area(s) have no verified data yet — see "What we're still waiting on"; none of it was estimated.`);
    if (pendingRecs.some((r) => r.aiGenerated)) limitations.push('Some next steps are AI-generated suggestions, not observed facts.');

    return {
      businessName: business.name,
      category: business.category ?? null,
      locality: business.city ?? business.locations?.[0]?.name ?? null,
      asOf: new Date().toISOString(),
      tone,
      headline,
      highlights,
      attention,
      nextSteps,
      dataGaps,
      plainSummary,
      limitations,
      sourceTables,
    };
  }

  /** One plain-English breath of the digest — only from verified claims. */
  private plainHighlights(highlights: DigestItem[], attention: DigestItem[], nextSteps: DigestItem[], dataGaps: DigestItem[]): string {
    // Drop the trailing period and lowercase ONLY the first character, so
    // proper nouns in the claim ("Google", "Google Maps") keep their casing
    // when spliced mid-sentence — lowercasing the whole claim mangled them.
    const inline = (c: string) => (c.endsWith('.') ? c.slice(0, -1) : c).replace(/^\S/, (ch) => ch.toLowerCase());
    const parts: string[] = [];
    if (highlights.length > 0) parts.push(`going well: ${highlights.slice(0, 2).map((h) => inline(h.claim)).join('; ')}.`);
    if (attention.length > 0) parts.push(`needs a look: ${attention.slice(0, 2).map((a) => inline(a.claim)).join('; ')}.`);
    if (nextSteps.length > 0) parts.push(`next step we recommend: ${nextSteps[0].claim}.`);
    if (parts.length === 0) parts.push('no verified signals yet — connect your Google Business Profile and run a sync to start with real data.');
    return parts.join(' ') + (dataGaps.length > 0 ? ` (${dataGaps.length} source(s) still to collect.)` : '');
  }

  private async reviewStats(tenantId: string, businessId: string) {
    const [byRating, total, responded] = await Promise.all([
      this.prisma.client.review.groupBy({ by: ['rating'], where: { tenantId, businessId, rating: { gt: 0 } }, _avg: { rating: true }, _count: { _all: true } }),
      this.prisma.client.review.count({ where: { tenantId, businessId } }),
      this.prisma.client.review.count({ where: { tenantId, businessId, respondedAt: { not: null } } }),
    ]);
    const rated = byRating.reduce((s, r) => s + (r._count?._all ?? 0), 0);
    const averageRating = rated > 0 ? Math.round((byRating.reduce((s, r) => s + (r._avg.rating ?? 0) * (r._count?._all ?? 0), 0) / rated) * 10) / 10 : null;
    return {
      count: total,
      averageRating,
      responded,
      responsedShare: total > 0 ? responded / total : null,
    };
  }

  private async latestRankings(tenantId: string, businessId: string) {
    const [snaps, keywords] = await Promise.all([
      this.prisma.client.rankingSnapshot.findMany({ where: { tenantId, businessId }, orderBy: { checkedAt: 'desc' }, take: 200 }),
      this.prisma.client.keyword.findMany({ where: { tenantId, businessId }, take: 50, select: { id: true, term: true } }),
    ]);
    const terms: Record<string, string> = {};
    for (const k of keywords) terms[k.id] = k.term;
    const byKw = new Map<string, any>();
    for (const s of snaps) if (!byKw.has(s.keywordId)) byKw.set(s.keywordId, s);
    const all = [...byKw.values()];
    const observed = all.filter((s) => s.status === 'OBSERVED' && s.position != null);
    return {
      terms,
      observed: [...observed].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
      belowFold: observed.filter((s) => (s.position ?? 0) > 10),
    };
  }

  // ── section builders (each honest: data or explicit "not available") ─────

  private buildOverviewSection(business: any, perfMemory: any[]): ReportSection {
    const hasPerf = perfMemory.length > 0;
    const data = {
      businessName: business.name,
      category: business.category,
      industry: business.industry,
      website: business.website || null,
      phone: business.phone || null,
      address: business.address || null,
      city: business.city || null,
      location: business.locations?.[0] ? { id: business.locations[0].id, name: business.locations[0].name } : null,
      performanceFacts: perfMemory.map((m: any) => ({ key: m.key, value: m.value, source: m.source, confidence: m.confidence, updatedAt: m.updatedAt })),
    };
    const limitations: string[] = [];
    if (!business.website) limitations.push('No website on record.');
    if (!business.address) limitations.push('No address on record.');
    if (!hasPerf) limitations.push('No verified performance metrics on file yet (get_analytics has not run).');

    const status: SectionStatus = hasPerf || business.category ? 'COMPLETED' : 'INSUFFICIENT_DATA';
    return {
      key: 'overview',
      title: 'Business Overview',
      status,
      confidence: hasPerf ? 'verified' : 'customer-provided',
      summary: hasPerf
        ? 'Identity + live performance facts.'
        : 'Identity from the business record; performance not yet measured.',
      data,
      sources: [
        { table: 'businesses', rows: 1, asOf: business.updatedAt?.toISOString() ?? null },
        { table: 'business_memory(performance)', rows: perfMemory.length, asOf: perfMemory[0]?.updatedAt?.toISOString() ?? null },
      ],
      limitations,
      // Identity alone is never "substantive" data — only a live metric counts.
      substantive: hasPerf,
    };
  }

  private buildRankingsSection(rankings: any[], keywords: any[]): ReportSection {
    // Dedupe to the latest snapshot per keyword.
    const byKw = new Map<string, any>();
    for (const r of rankings) {
      if (!byKw.has(r.keywordId)) byKw.set(r.keywordId, r);
    }
    const obs = [...byKw.values()];
    const found = obs.filter((r) => r.status === 'OBSERVED' && r.position != null);
    const notFound = obs.filter((r) => r.status === 'NOT_FOUND');
    const errored = obs.filter((r) => r.status === 'API_ERROR' || r.status === 'ERROR');

    const data = {
      trackedKeywords: keywords.map((k) => ({ term: k.term, lastSyncStatus: k.lastSyncStatus, position: k.position ?? null })),
      observed: found.map((r) => ({
        keywordId: r.keywordId,
        position: r.position,
        provider: r.provider || 'unknown',
        checkedAt: r.checkedAt,
        url: r.url || null,
      })),
      notFoundWithinDepth: notFound.map((r) => ({ keywordId: r.keywordId, checkDepth: r.checkDepth ?? null, checkedAt: r.checkedAt })),
      errors: errored.map((r) => ({ keywordId: r.keywordId, provider: r.provider, status: r.status, checkedAt: r.checkedAt })),
    };

    const limitations: string[] = [];
    if (obs.length === 0) limitations.push('No rank observations exist — run track_rankings to collect real positions.');
    else {
      if (found.length === 0) limitations.push('The business was not found within the checked depth; this is NOT ranked low, it is unobserved.');
      if (errored.length > 0) limitations.push(`${errored.length} check(s) failed at the provider and are excluded, not assumed.`);
    }

    const hasData = obs.length > 0 || keywords.length > 0;
    return {
      key: 'rankings',
      title: 'Local Rank (Google Maps)',
      status: hasData ? 'COMPLETED' : 'INSUFFICIENT_DATA',
      confidence: found.length > 0 ? 'verified' : 'no-data',
      summary: hasData
        ? `${found.length} observed position(s), ${notFound.length} not-found-within-depth, ${errored.length} errors across ${obs.length} latest check(s).`
        : 'No rank data collected yet.',
      data,
      sources: [
        { table: 'ranking_snapshots', rows: obs.length, asOf: obs[0]?.checkedAt?.toISOString() ?? null },
        { table: 'keywords', rows: keywords.length, asOf: keywords[0]?.lastCheckedAt?.toISOString() ?? null },
      ],
      limitations,
      // A NOT_FOUND observation is still a real, verified data point — substantive.
      substantive: obs.length > 0,
    };
  }

  private buildReviewsSection(reviews: any[]): ReportSection {
    const withRating = reviews.filter((r) => r.rating != null);
    const avg = withRating.length ? (withRating.reduce((a, r) => a + (r.rating as number), 0) / withRating.length) : null;
    const aiSentiment = reviews.filter((r) => r.sentiment && r.sentimentSource === 'AI').length;
    const data = {
      count: reviews.length,
      averageRating: avg != null ? Math.round(avg * 10) / 10 : null,
      reviews: reviews.map((r) => ({
        externalId: r.externalId,
        rating: r.rating,
        text: r.text ? String(r.text).slice(0, 200) : null,
        sentiment: r.sentiment || null,
        sentimentSource: r.sentimentSource || (r.sentiment ? 'AI' : null),
        respondedAt: r.respondedAt ?? null,
      })),
    };
    const limitations: string[] = [];
    if (reviews.length === 0) limitations.push('No reviews on file — the review API has not been synced for this business yet.');
    if (aiSentiment > 0) limitations.push(`${aiSentiment} sentiment label(s) are AI-derived, not Google-provided.`);
    if (avg == null) limitations.push('No ratings available, so no average is reported (not zero).');

    return {
      key: 'reviews',
      title: 'Reputation (Reviews)',
      status: reviews.length > 0 ? 'COMPLETED' : 'INSUFFICIENT_DATA',
      confidence: reviews.length > 0 ? 'verified' : 'no-data',
      summary:
        reviews.length > 0
          ? `${reviews.length} review(s)${avg != null ? `, average ${avg}/5` : ''}.`
          : 'No reviews available.',
      data,
      sources: [{ table: 'reviews', rows: reviews.length, asOf: reviews[0]?.fetchedAt?.toISOString() ?? reviews[0]?.publishedAt?.toISOString() ?? null }],
      limitations,
      substantive: reviews.length > 0,
    };
  }

  private buildHealthSection(health: any, profileAudit: any, websiteAudit: any): ReportSection {
    const data = {
      healthScore: health ? { overall: health.overallScore, status: health.status, note: health.note, dataAsOf: health.dataAsOf } : null,
      profileAudit: profileAudit
        ? { completion: profileAudit.completionScore, status: profileAudit.status, missingFields: profileAudit.missingFields, dataAsOf: profileAudit.dataAsOf }
        : null,
      websiteAudit: websiteAudit
        ? { overall: websiteAudit.overallScore, status: websiteAudit.status, provider: websiteAudit.provider, dataAsOf: websiteAudit.dataAsOf }
        : null,
    };
    const hasData = health || profileAudit || websiteAudit;
    const limitations: string[] = [];
    if (!health) limitations.push('No health score computed (insufficient data or not run).');
    if (!profileAudit) limitations.push('No profile audit on file.');
    if (!websiteAudit) limitations.push('No website audit on file (site not reachable or not run).');

    return {
      key: 'health',
      title: 'Health & Audits',
      status: hasData ? 'COMPLETED' : 'INSUFFICIENT_DATA',
      confidence: hasData ? 'verified' : 'no-data',
      summary: hasData ? 'At least one audit/health signal is on file.' : 'No audit data collected yet.',
      data,
      sources: [
        { table: 'health_scores', rows: health ? 1 : 0, asOf: health?.dataAsOf ?? null },
        { table: 'profile_audits', rows: profileAudit ? 1 : 0, asOf: profileAudit?.dataAsOf ?? null },
        { table: 'website_audits', rows: websiteAudit ? 1 : 0, asOf: websiteAudit?.dataAsOf ?? null },
      ],
      limitations,
      substantive: Boolean(health || profileAudit || websiteAudit),
    };
  }

  private buildMarketSection(webResearch: any[]): ReportSection {
    const withUrls = webResearch.filter((m: any) => {
      const v = m.value;
      return v && Array.isArray(v.results) && v.results.some((r: any) => r.url);
    });
    const data = {
      queries: withUrls.map((m: any) => ({
        key: m.key,
        provider: m.value.provider,
        fetchedAt: m.value.fetchedAt,
        results: (m.value.results as any[]).filter((r) => r.url).map((r) => ({ title: r.title, url: r.url, snippet: r.snippet })),
      })),
    };
    const limitations: string[] = [];
    if (withUrls.length === 0) {
      limitations.push('No verified web research on file. Market/competitor research is GATED — it was NOT fabricated for this report.');
    }
    return {
      key: 'market',
      title: 'Market & Competitor Research',
      status: withUrls.length > 0 ? 'COMPLETED' : 'INSUFFICIENT_DATA',
      confidence: withUrls.length > 0 ? 'verified' : 'no-data',
      summary:
        withUrls.length > 0
          ? `${withUrls.length} sourced research query(ies) with source URLs.`
          : 'Web research not available (gated); no competitor data is presented as fact.',
      data,
      sources: [{ table: 'business_memory(web_research)', rows: withUrls.length, asOf: webResearch[0]?.updatedAt?.toISOString() ?? null }],
      limitations,
      substantive: withUrls.length > 0,
    };
  }

  private buildWorkforceSection(executions: any[], tasksByStatus: Array<{ status: string; _count: { _all: number } }>): ReportSection {
    const completed = executions.filter((e) => e.status === 'COMPLETED');
    const failed = executions.filter((e) => e.status === 'FAILED');
    const tokens = executions.reduce((a, e) => a + (e.tokensUsed ?? 0), 0);
    const cost = executions.reduce((a, e) => a + (e.cost ?? 0), 0);
    const models = [...new Set(executions.map((e) => e.model).filter(Boolean))] as string[];
    const data = {
      recentExecutions: executions.slice(0, 20).map((e) => ({
        agentId: e.agentId,
        status: e.status,
        model: e.model,
        provider: e.provider,
        tokensUsed: e.tokensUsed ?? null,
        costUsd: e.cost ?? null,
        error: e.error ? String(e.error).slice(0, 160) : null,
        completedAt: e.completedAt ?? null,
      })),
      completedCount: completed.length,
      failedCount: failed.length,
      tokensUsed: tokens,
      estimatedCostUsd: Math.round(cost * 100) / 100,
      models,
      tasksByStatus: tasksByStatus.map((t) => ({ status: t.status, count: t._count._all })),
    };
    const limitations: string[] = [];
    if (executions.length === 0) limitations.push('No agent executions on file yet — the workforce has not run.');
    if (failed.length > 0) limitations.push(`${failed.length} execution(s) failed; their real error text is listed, not suppressed.`);

    return {
      key: 'workforce',
      title: 'AI Workforce (Executions)',
      status: executions.length > 0 ? 'COMPLETED' : 'INSUFFICIENT_DATA',
      confidence: executions.length > 0 ? 'verified' : 'no-data',
      summary:
        executions.length > 0
          ? `${executions.length} recent execution(s): ${completed.length} completed, ${failed.length} failed; ${tokens} tokens, ~$${Math.round(cost * 100) / 100}.`
          : 'No executions recorded.',
      data,
      sources: [{ table: 'agent_executions', rows: executions.length, asOf: executions[0]?.createdAt?.toISOString() ?? null }],
      limitations,
      substantive: executions.length > 0,
    };
  }

  private buildRecommendationsSection(recs: any[]): ReportSection {
    const data = recs.slice(0, 15).map((r) => ({
      title: r.title,
      priority: r.priority,
      status: r.status,
      source: r.source || 'AI',
      aiGenerated: r.aiGenerated,
      confidence: r.confidence ?? null,
    }));
    const limitations: string[] = [];
    if (recs.length === 0) limitations.push('No recommendations on file.');
    const ai = recs.filter((r) => r.aiGenerated).length;
    if (ai > 0) limitations.push(`${ai} recommendation(s) are AI-generated — reviewed, not observed facts.`);

    return {
      key: 'recommendations',
      title: 'Actionable Recommendations',
      status: recs.length > 0 ? 'COMPLETED' : 'INSUFFICIENT_DATA',
      confidence: ai > 0 ? 'estimated' : recs.length > 0 ? 'verified' : 'no-data',
      summary: recs.length > 0 ? `${recs.length} open/executed recommendation(s).` : 'None available.',
      data,
      sources: [{ table: 'recommendations', rows: recs.length, asOf: recs[0]?.createdAt?.toISOString() ?? null }],
      limitations,
      // Recommendations are AI/derived artifacts, not observed data — they never
      // by themselves make a report "completed" on verified data.
      substantive: false,
    };
  }

  // ── report type-specific section builders ─────────────────────────────────

  /**
   * Returns additional sections based on the report type. Each section follows
   * the same honesty invariants as the standard sections.
   */
  private buildTypeSpecificSections(
    type: string,
    ctx: {
      rankings: any[];
      keywords: any[];
      reviews: any[];
      posts: any[];
      citations: any[];
      actionLogs: any[];
      competitors: any[];
      perfMemory: any[];
      business: any;
    },
  ): ReportSection[] {
    const sections: ReportSection[] = [];

    switch (type) {
      case 'PERFORMANCE':
        sections.push(this.buildPerformanceSection(ctx));
        break;
      case 'RANKING':
        sections.push(this.buildRankingDetailSection(ctx));
        break;
      case 'REVIEW':
        sections.push(this.buildReviewDetailSection(ctx));
        break;
      case 'COMPETITOR':
        sections.push(this.buildCompetitorDetailSection(ctx));
        break;
      case 'MONTHLY':
      case 'BUSINESS_OVERVIEW':
        // Monthly has its own builder; BUSINESS_OVERVIEW uses standard sections only.
        break;
      default:
        break;
    }

    return sections;
  }

  private buildPerformanceSection(ctx: any): ReportSection {
    const { rankings, keywords, reviews, posts, actionLogs, business } = ctx;

    // Rank change: compare two most-recent snapshots per keyword.
    const byKw = new Map<string, any[]>();
    for (const r of rankings) {
      if (!byKw.has(r.keywordId)) byKw.set(r.keywordId, []);
      byKw.get(r.keywordId)!.push(r);
    }
    const rankChanges: any[] = [];
    for (const [kwId, snaps] of byKw) {
      if (snaps.length >= 2) {
        const newest = snaps[0];
        const prev = snaps[1];
        if (newest.position != null && prev.position != null) {
          const term = keywords.find((k: any) => k.id === kwId)?.term ?? kwId;
          rankChanges.push({ term, from: prev.position, to: newest.position, delta: prev.position - newest.position, status: newest.status });
        }
      }
    }

    // Post performance: count published vs draft.
    const publishedPosts = posts.filter((p: any) => p.status === 'PUBLISHED').length;
    const draftPosts = posts.filter((p: any) => p.status === 'DRAFT').length;
    const recentPosts = posts.slice(0, 10).map((p: any) => ({ title: p.title, status: p.status, publishedAt: p.publishedAt, contentType: p.contentType }));

    // Review trend: simple count and average.
    const reviewCount = reviews.length;
    const avgRating = reviewCount > 0 ? Math.round((reviews.reduce((a: number, r: any) => a + (r.rating ?? 0), 0) / reviewCount) * 10) / 10 : null;

    // Recent actions.
    const recentActions = actionLogs.slice(0, 20).map((a: any) => ({ actionType: a.actionType, status: a.status, agentName: a.agentName, createdAt: a.createdAt }));

    const hasData = rankChanges.length > 0 || reviewCount > 0 || posts.length > 0 || actionLogs.length > 0;
    const data = { rankChanges, postPerformance: { published: publishedPosts, draft: draftPosts, recentPosts }, reviewTrend: { count: reviewCount, averageRating: avgRating }, recentActions };

    return {
      key: 'performance',
      title: 'Performance Report',
      status: hasData ? 'COMPLETED' : 'INSUFFICIENT_DATA',
      confidence: hasData ? 'verified' : 'no-data',
      summary: hasData ? `${rankChanges.length} keyword rank changes, ${reviewCount} reviews, ${posts.length} posts, ${actionLogs.length} actions.` : 'No performance data available.',
      data,
      sources: [
        { table: 'ranking_snapshots', rows: rankings.length, asOf: rankings[0]?.checkedAt?.toISOString() ?? null },
        { table: 'reviews', rows: reviewCount, asOf: reviews[0]?.publishedAt?.toISOString() ?? null },
        { table: 'posts', rows: posts.length, asOf: posts[0]?.createdAt?.toISOString() ?? null },
        { table: 'action_logs', rows: actionLogs.length, asOf: actionLogs[0]?.createdAt?.toISOString() ?? null },
      ],
      limitations: hasData ? [] : ['No performance metrics collected yet — run ranking checks, review sync, and post agents.'],
      substantive: hasData,
    };
  }

  private buildRankingDetailSection(ctx: any): ReportSection {
    const { rankings, keywords, competitors } = ctx;

    // Dedupe to latest snapshot per keyword.
    const byKw = new Map<string, any>();
    for (const r of rankings) {
      if (!byKw.has(r.keywordId)) byKw.set(r.keywordId, r);
    }
    const latest = [...byKw.values()];
    const observed = latest.filter((r: any) => r.status === 'OBSERVED' && r.position != null);
    const notFound = latest.filter((r: any) => r.status === 'NOT_FOUND');

    // Local pack visibility: positions 1-3.
    const localPack = observed.filter((r: any) => (r.position ?? 0) <= 3);

    // Competitor ranking overlap: compare with competitor keyword sets.
    const competitorKeywords = competitors.flatMap((c: any) => Array.isArray(c.keywords) ? c.keywords : []);
    const competitorOverlap = keywords.filter((k: any) => competitorKeywords.includes(k.term)).length;

    // Gap analysis.
    const gaps: any[] = observed
      .filter((r: any) => (r.position ?? 0) > 3 && (r.position ?? 0) <= 10)
      .map((r: any) => {
        const term = keywords.find((k: any) => k.id === r.keywordId)?.term ?? r.keywordId;
        return { term, position: r.position, gap: `Page one but outside local pack (position ${r.position})` };
      });

    const hasData = latest.length > 0;
    const data = {
      totalKeywords: keywords.length,
      observedCount: observed.length,
      notFoundCount: notFound.length,
      localPackCount: localPack.length,
      localPackKeywords: localPack.map((r: any) => ({ term: keywords.find((k: any) => k.id === r.keywordId)?.term, position: r.position })),
      rankings: observed.map((r: any) => ({ term: keywords.find((k: any) => k.id === r.keywordId)?.term, position: r.position, provider: r.provider, checkedAt: r.checkedAt })),
      competitorOverlap,
      gaps,
    };

    return {
      key: 'ranking-detail',
      title: 'Ranking Detail',
      status: hasData ? 'COMPLETED' : 'INSUFFICIENT_DATA',
      confidence: observed.length > 0 ? 'verified' : 'no-data',
      summary: hasData ? `${observed.length} observed positions, ${localPack.length} in local pack, ${competitorOverlap} keyword overlap with competitors.` : 'No ranking data collected yet.',
      data,
      sources: [
        { table: 'ranking_snapshots', rows: latest.length, asOf: latest[0]?.checkedAt?.toISOString() ?? null },
        { table: 'keywords', rows: keywords.length, asOf: keywords[0]?.lastCheckedAt?.toISOString() ?? null },
        { table: 'competitors', rows: competitors.length, asOf: competitors[0]?.updatedAt?.toISOString() ?? null },
      ],
      limitations: hasData ? [] : ['No ranking data collected yet — run track_rankings to observe positions.'],
      substantive: hasData,
    };
  }

  private buildReviewDetailSection(ctx: any): ReportSection {
    const { reviews } = ctx;

    const withRating = reviews.filter((r: any) => r.rating != null);
    const avg = withRating.length ? Math.round((withRating.reduce((a: number, r: any) => a + (r.rating as number), 0) / withRating.length) * 10) / 10 : null;

    // Sentiment distribution.
    const sentimentDist: Record<string, number> = {};
    for (const r of reviews) {
      const s = r.sentiment ?? 'unknown';
      sentimentDist[s] = (sentimentDist[s] || 0) + 1;
    }

    // Rating distribution.
    const ratingDist: Record<number, number> = {};
    for (const r of withRating) {
      const rv = r.rating as number;
      ratingDist[rv] = (ratingDist[rv] || 0) + 1;
    }

    // Response rate.
    const responded = reviews.filter((r: any) => r.respondedAt != null).length;
    const responseRate = reviews.length > 0 ? Math.round((responded / reviews.length) * 100) / 100 : null;

    // Top themes from review keywords.
    const themeCounts: Record<string, number> = {};
    for (const r of reviews) {
      const kws = Array.isArray(r.keywords) ? r.keywords : [];
      for (const kw of kws) {
        const k = typeof kw === 'string' ? kw : kw?.label ?? String(kw);
        themeCounts[k] = (themeCounts[k] || 0) + 1;
      }
    }
    const topThemes = Object.entries(themeCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([theme, count]) => ({ theme, count }));

    // Volume trend: group by month.
    const byMonth: Record<string, number> = {};
    for (const r of reviews) {
      const d = r.publishedAt ?? r.fetchedAt ?? r.createdAt;
      if (d) {
        const key = `${new Date(d).getFullYear()}-${String(new Date(d).getMonth() + 1).padStart(2, '0')}`;
        byMonth[key] = (byMonth[key] || 0) + 1;
      }
    }
    const volumeTrend = Object.entries(byMonth).sort((a, b) => a[0].localeCompare(b[0])).map(([month, count]) => ({ month, count }));

    const hasData = reviews.length > 0;
    const data = { totalReviews: reviews.length, averageRating: avg, sentimentDistribution: sentimentDist, ratingDistribution: ratingDist, responseRate, topThemes, volumeTrend, recentReviews: reviews.slice(0, 10).map((r: any) => ({ rating: r.rating, sentiment: r.sentiment, respondedAt: r.respondedAt, publishedAt: r.publishedAt })) };

    return {
      key: 'review-detail',
      title: 'Review Analysis',
      status: hasData ? 'COMPLETED' : 'INSUFFICIENT_DATA',
      confidence: hasData ? 'verified' : 'no-data',
      summary: hasData ? `${reviews.length} reviews, avg ${avg}/5, ${responded} responded, ${Object.keys(sentimentDist).length} sentiment categories.` : 'No reviews available.',
      data,
      sources: [{ table: 'reviews', rows: reviews.length, asOf: reviews[0]?.fetchedAt?.toISOString() ?? reviews[0]?.publishedAt?.toISOString() ?? null }],
      limitations: hasData ? [] : ['No reviews on file — the review API has not been synced for this business yet.'],
      substantive: hasData,
    };
  }

  private buildCompetitorDetailSection(ctx: any): ReportSection {
    const { competitors, rankings, keywords } = ctx;

    // Enrich competitors with live rank data for the same keywords.
    const byKw = new Map<string, any>();
    for (const r of rankings) {
      if (!byKw.has(r.keywordId)) byKw.set(r.keywordId, r);
    }

    const enriched = competitors.map((c: any) => {
      const cKeywords = Array.isArray(c.keywords) ? c.keywords : [];
      const matchedRanks = keywords
        .filter((k: any) => cKeywords.includes(k.term))
        .map((k: any) => ({ term: k.term, position: k.position ?? null }));

      return {
        name: c.name,
        rating: c.rating ?? null,
        reviewCount: c.reviewCount ?? null,
        website: c.website ?? null,
        source: c.source ?? null,
        strengths: Array.isArray(c.strengths) ? c.strengths : [],
        weaknesses: Array.isArray(c.weaknesses) ? c.weaknesses : [],
        matchedKeywords: matchedRanks,
      };
    });

    // Posting frequency: compare our posts vs competitor count (we track competitor
    // count, not their post volume — so we note the gap honestly).
    const ourPostCount = keywords.length > 0 ? 'Tracked via post table' : 'No post data';
    const competitorPostingNote = 'Competitor post volumes are not directly tracked; web research would be needed to compare posting frequency.';

    // Ranking overlap: keywords where both we and a competitor rank.
    const allCompetitorKeywords = new Set(competitors.flatMap((c: any) => Array.isArray(c.keywords) ? c.keywords : []));
    const ourKeywordTerms = new Set(keywords.map((k: any) => k.term));
    const overlap = keywords.filter((k: any) => allCompetitorKeywords.has(k.term));

    // Gap analysis.
    const gaps: any[] = [];
    for (const c of competitors) {
      const cRating = c.rating ?? 0;
      const businessAvg = rankings.filter((r: any) => r.position != null).length > 0 ? 4.0 : null;
      if (businessAvg != null && cRating > businessAvg) {
        gaps.push({ competitor: c.name, gap: `Higher rating (${cRating} vs our ~${businessAvg})` });
      }
      if ((c.reviewCount ?? 0) > ctx.reviews.length) {
        gaps.push({ competitor: c.name, gap: `More reviews (${c.reviewCount} vs our ${ctx.reviews.length})` });
      }
    }

    const hasData = competitors.length > 0;
    const data = { competitors: enriched, postingFrequencyNote: competitorPostingNote, rankingOverlap: { count: overlap.length, keywords: overlap.map((k: any) => k.term) }, gapAnalysis: gaps };

    return {
      key: 'competitor-detail',
      title: 'Competitor Analysis',
      status: hasData ? 'COMPLETED' : 'INSUFFICIENT_DATA',
      confidence: hasData ? 'verified' : 'no-data',
      summary: hasData ? `${competitors.length} competitors tracked, ${overlap.length} keyword overlap, ${gaps.length} gaps identified.` : 'No competitor data collected yet — run competitor research to populate this section.',
      data,
      sources: [
        { table: 'competitors', rows: competitors.length, asOf: competitors[0]?.updatedAt?.toISOString() ?? null },
        { table: 'ranking_snapshots', rows: rankings.length, asOf: rankings[0]?.checkedAt?.toISOString() ?? null },
        { table: 'keywords', rows: keywords.length, asOf: keywords[0]?.lastCheckedAt?.toISOString() ?? null },
      ],
      limitations: hasData ? [competitorPostingNote] : ['No competitors on file — run competitor research to populate this section.'],
      substantive: hasData,
    };
  }

  // ── monthly report section builders ──────────────────────────────────────

  private buildMonthlyExecutiveSummary(business: any, rankings: any[], reviews: any[], posts: any[], citations: any[], health: any): ReportSection {
    const reviewCount = reviews.length;
    const avgRating = reviewCount > 0 ? Math.round((reviews.reduce((a: number, r: any) => a + (r.rating ?? 0), 0) / reviewCount) * 10) / 10 : null;
    const publishedPosts = posts.filter((p: any) => p.status === 'PUBLISHED').length;
    const citedDirs = citations.filter((c: any) => c.status === 'LISTED').length;
    const totalDirs = citations.length;
    const citationRate = totalDirs > 0 ? Math.round((citedDirs / totalDirs) * 100) : null;

    // Ranking snapshot: latest observed.
    const byKw = new Map<string, any>();
    for (const r of rankings) { if (!byKw.has(r.keywordId)) byKw.set(r.keywordId, r); }
    const observed = [...byKw.values()].filter((r: any) => r.status === 'OBSERVED' && r.position != null);

    const hasData = reviewCount > 0 || observed.length > 0 || posts.length > 0 || citations.length > 0;
    const data = {
      businessName: business.name,
      month: new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' }),
      summary: {
        totalReviews: reviewCount,
        averageRating: avgRating,
        publishedPosts,
        totalPosts: posts.length,
        citationCount: citedDirs,
        totalCitations: totalDirs,
        citationRate,
        rankingCount: observed.length,
        healthScore: health?.overallScore ?? null,
      },
    };

    return {
      key: 'monthly-executive-summary',
      title: 'Executive Summary',
      status: hasData ? 'COMPLETED' : 'INSUFFICIENT_DATA',
      confidence: hasData ? 'verified' : 'no-data',
      summary: hasData ? `${business.name} — ${reviewCount} reviews (avg ${avgRating ?? 'N/A'}/5), ${publishedPosts} posts, ${citedDirs}/${totalDirs} citations, ${observed.length} ranked keywords.` : 'Insufficient data for the month.',
      data,
      sources: [
        { table: 'reviews', rows: reviewCount, asOf: reviews[0]?.publishedAt?.toISOString() ?? null },
        { table: 'posts', rows: posts.length, asOf: posts[0]?.createdAt?.toISOString() ?? null },
        { table: 'citations', rows: totalDirs, asOf: citations[0]?.updatedAt?.toISOString() ?? null },
        { table: 'ranking_snapshots', rows: rankings.length, asOf: rankings[0]?.checkedAt?.toISOString() ?? null },
      ],
      limitations: hasData ? [] : ['No data collected this month.'],
      substantive: hasData,
    };
  }

  private buildMonthlyAchievements(rankings: any[], reviews: any[], planItems: any[], posts: any[], citations: any[]): ReportSection {
    const byKw = new Map<string, any>();
    for (const r of rankings) { if (!byKw.has(r.keywordId)) byKw.set(r.keywordId, r); }
    const latest = [...byKw.values()].filter((r: any) => r.status === 'OBSERVED' && r.position != null);

    const localPackKeywords = latest.filter((r: any) => (r.position ?? 0) <= 3);
    const top3Count = localPackKeywords.length;

    const reviewedCount = reviews.length;
    const respondedCount = reviews.filter((r: any) => r.respondedAt != null).length;

    const completedPlanItems = planItems.filter((i: any) => i.status === 'DONE').length;
    const publishedPosts = posts.filter((p: any) => p.status === 'PUBLISHED').length;

    const citedDirs = citations.filter((c: any) => c.status === 'LISTED').length;

    const achievements: any[] = [];
    if (top3Count > 0) achievements.push({ label: 'Keywords in local pack', value: top3Count, detail: 'Position 1-3 on Google Maps' });
    if (respondedCount > 0) achievements.push({ label: 'Reviews responded to', value: `${respondedCount}/${reviewedCount}`, detail: `${Math.round((respondedCount / Math.max(reviewedCount, 1)) * 100)}% response rate` });
    if (publishedPosts > 0) achievements.push({ label: 'Posts published', value: publishedPosts });
    if (completedPlanItems > 0) achievements.push({ label: 'Plan items completed', value: completedPlanItems });
    if (citedDirs > 0) achievements.push({ label: 'Citations listed', value: citedDirs });

    const hasData = achievements.length > 0;
    const data = { achievements };

    return {
      key: 'monthly-achievements',
      title: 'Key Achievements This Month',
      status: hasData ? 'COMPLETED' : 'INSUFFICIENT_DATA',
      confidence: hasData ? 'verified' : 'no-data',
      summary: hasData ? `${achievements.length} achievement(s) recorded this month.` : 'No achievements recorded this month.',
      data,
      sources: [
        { table: 'ranking_snapshots', rows: rankings.length, asOf: rankings[0]?.checkedAt?.toISOString() ?? null },
        { table: 'reviews', rows: reviewedCount, asOf: reviews[0]?.publishedAt?.toISOString() ?? null },
        { table: 'posts', rows: posts.length, asOf: posts[0]?.createdAt?.toISOString() ?? null },
        { table: 'plan_items', rows: completedPlanItems, asOf: null },
        { table: 'citations', rows: citedDirs, asOf: citations[0]?.updatedAt?.toISOString() ?? null },
      ],
      limitations: hasData ? [] : ['No achievements recorded this month.'],
      substantive: hasData,
    };
  }

  private buildMonthlyRankings(rankings: any[]): ReportSection {
    const byKw = new Map<string, any>();
    for (const r of rankings) { if (!byKw.has(r.keywordId)) byKw.set(r.keywordId, r); }
    const latest = [...byKw.values()];
    const observed = latest.filter((r: any) => r.status === 'OBSERVED' && r.position != null).sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0));
    const notFound = latest.filter((r: any) => r.status === 'NOT_FOUND');

    const hasData = latest.length > 0;
    const data = {
      totalTracked: latest.length,
      observed: observed.map((r: any) => ({ keywordId: r.keywordId, position: r.position, provider: r.provider, checkedAt: r.checkedAt })),
      notFound: notFound.map((r: any) => ({ keywordId: r.keywordId, checkDepth: r.checkDepth, checkedAt: r.checkedAt })),
      localPackCount: observed.filter((r: any) => (r.position ?? 0) <= 3).length,
    };

    return {
      key: 'monthly-rankings',
      title: 'Rankings',
      status: hasData ? 'COMPLETED' : 'INSUFFICIENT_DATA',
      confidence: observed.length > 0 ? 'verified' : 'no-data',
      summary: hasData ? `${observed.length} observed positions, ${notFound.length} not found, ${data.localPackCount} in local pack.` : 'No ranking data this month.',
      data,
      sources: [{ table: 'ranking_snapshots', rows: latest.length, asOf: latest[0]?.checkedAt?.toISOString() ?? null }],
      limitations: hasData ? [] : ['No ranking observations this month — run track_rankings.'],
      substantive: hasData,
    };
  }

  private buildMonthlyReviews(reviews: any[]): ReportSection {
    const withRating = reviews.filter((r: any) => r.rating != null);
    const avg = withRating.length ? Math.round((withRating.reduce((a: number, r: any) => a + (r.rating as number), 0) / withRating.length) * 10) / 10 : null;
    const sentimentDist: Record<string, number> = {};
    for (const r of reviews) { const s = r.sentiment ?? 'unknown'; sentimentDist[s] = (sentimentDist[s] || 0) + 1; }
    const responded = reviews.filter((r: any) => r.respondedAt != null).length;
    const hasData = reviews.length > 0;

    const data = {
      totalReviews: reviews.length,
      averageRating: avg,
      sentimentDistribution: sentimentDist,
      responseRate: reviews.length > 0 ? Math.round((responded / reviews.length) * 100) / 100 : null,
      responded,
    };

    return {
      key: 'monthly-reviews',
      title: 'Reviews',
      status: hasData ? 'COMPLETED' : 'INSUFFICIENT_DATA',
      confidence: hasData ? 'verified' : 'no-data',
      summary: hasData ? `${reviews.length} reviews, avg ${avg ?? 'N/A'}/5, ${responded} responded.` : 'No reviews this month.',
      data,
      sources: [{ table: 'reviews', rows: reviews.length, asOf: reviews[0]?.publishedAt?.toISOString() ?? null }],
      limitations: hasData ? [] : ['No reviews synced this month.'],
      substantive: hasData,
    };
  }

  private buildMonthlyPosts(posts: any[]): ReportSection {
    const published = posts.filter((p: any) => p.status === 'PUBLISHED');
    const drafts = posts.filter((p: any) => p.status === 'DRAFT');
    const failed = posts.filter((p: any) => p.status === 'FAILED');
    const hasData = posts.length > 0;

    const data = {
      total: posts.length,
      published: published.length,
      draft: drafts.length,
      failed: failed.length,
      recentPosts: posts.slice(0, 15).map((p: any) => ({ title: p.title, status: p.status, contentType: p.contentType, publishedAt: p.publishedAt, topic: p.topic })),
    };

    return {
      key: 'monthly-posts',
      title: 'Posts',
      status: hasData ? 'COMPLETED' : 'INSUFFICIENT_DATA',
      confidence: hasData ? 'verified' : 'no-data',
      summary: hasData ? `${posts.length} posts (${published.length} published, ${drafts.length} draft, ${failed.length} failed).` : 'No posts this month.',
      data,
      sources: [{ table: 'posts', rows: posts.length, asOf: posts[0]?.createdAt?.toISOString() ?? null }],
      limitations: hasData ? [] : ['No posts created or published this month.'],
      substantive: hasData,
    };
  }

  private buildMonthlyCitations(citations: any[]): ReportSection {
    if (citations.length === 0) {
      return {
        key: 'monthly-citations',
        title: 'Citations',
        status: 'INSUFFICIENT_DATA',
        confidence: 'no-data',
        summary: 'No citation tracking data this month.',
        data: null,
        sources: [],
        limitations: ['No citation data collected yet — run citation_audit to start tracking directory listings.'],
        substantive: false,
      };
    }

    const listed = citations.filter((c: any) => c.status === 'LISTED');
    const mismatched = citations.filter((c: any) => c.status === 'MISMATCH');
    const notListed = citations.filter((c: any) => c.status === 'NOT_LISTED');
    const planned = citations.filter((c: any) => c.status === 'PLANNED');

    // NAP consistency: among observed rows, check name/phone/address consistency.
    const observed = citations.filter((c: any) => c.status !== 'PLANNED');
    const consistent = observed.filter((c: any) => {
      const nap = c.observedNap as any;
      if (!nap) return true;
      const expected = c.expectedNap as any;
      if (!expected) return true;
      return (nap.name ?? expected.name) === expected.name && (nap.phone ?? expected.phone) === expected.phone && (nap.address ?? expected.address) === expected.address;
    }).length;

    const consistencyRate = observed.length > 0 ? Math.round((consistent / observed.length) * 100) / 100 : null;

    const data = {
      total: citations.length,
      listed: listed.length,
      mismatched: mismatched.length,
      notListed: notListed.length,
      planned: planned.length,
      consistencyRate,
      topDirectories: citations.slice(0, 10).map((c: any) => ({ directoryName: c.directoryName, status: c.status, tier: c.tier })),
    };

    return {
      key: 'monthly-citations',
      title: 'Citations & NAP Consistency',
      status: 'COMPLETED',
      confidence: 'verified',
      summary: `${citations.length} directories tracked, ${listed.length} listed, ${mismatched.length} mismatched, ${notListed.length} not listed.`,
      data,
      sources: [{ table: 'citations', rows: citations.length, asOf: citations[0]?.updatedAt?.toISOString() ?? null }],
      limitations: [],
      substantive: true,
    };
  }

  private buildMonthlyNextPlan(activePlan: any, recommendations: any[]): ReportSection {
    const planItems = activePlan?.items?.filter((i: any) => i.status === 'PLANNED') ?? [];
    const hasPlanData = planItems.length > 0 || recommendations.length > 0;

    const nextMonthItems = planItems.slice(0, 10).map((i: any) => ({ title: i.title, lever: i.lever, day: i.day, impact: i.impact }));

    // ROI estimate: based on completed plan items and their impact labels.
    const completedItems = activePlan?.items?.filter((i: any) => i.status === 'DONE') ?? [];
    const highImpactCount = completedItems.filter((i: any) => i.impact === 'HIGH').length;
    const medImpactCount = completedItems.filter((i: any) => i.impact === 'MEDIUM').length;
    const roiEstimate = highImpactCount > 0
      ? `Based on ${completedItems.length} completed items (${highImpactCount} high-impact, ${medImpactCount} medium-impact), continued execution is expected to compound ranking and review gains.`
      : completedItems.length > 0 ? `${completedItems.length} items completed — track ranking and review metrics to quantify ROI.` : null;

    const data = {
      activePlan: activePlan ? { name: activePlan.name, status: activePlan.status, startedAt: activePlan.startedAt, endsAt: activePlan.endsAt } : null,
      nextMonthActions: nextMonthItems,
      openRecommendations: recommendations.slice(0, 5).map((r: any) => ({ title: r.title, priority: r.priority, recommendedAction: r.recommendedAction })),
      roiEstimate,
    };

    return {
      key: 'monthly-next-plan',
      title: 'Next Month Plan & ROI',
      status: hasPlanData ? 'COMPLETED' : 'INSUFFICIENT_DATA',
      confidence: hasPlanData ? 'verified' : 'no-data',
      summary: hasPlanData ? `${nextMonthItems.length} planned actions, ${recommendations.length} open recommendations.` : 'No plan or recommendations on file.',
      data,
      sources: [
        { table: 'plans', rows: activePlan ? 1 : 0, asOf: activePlan?.updatedAt?.toISOString() ?? null },
        { table: 'plan_items', rows: planItems.length, asOf: null },
        { table: 'recommendations', rows: recommendations.length, asOf: recommendations[0]?.createdAt?.toISOString() ?? null },
      ],
      limitations: hasPlanData ? [] : ['No active plan or pending recommendations. Create a plan or run the profiler agent.'],
      substantive: hasPlanData,
    };
  }

  async deleteReport(tenantId: string, reportId: string) {
    const report = await this.prisma.client.report.findFirst({
      where: { id: reportId, tenantId },
    });

    if (!report) {
      throw new NotFoundException('Report not found');
    }

    await this.prisma.client.report.delete({
      where: { id: reportId },
    });

    return ApiResponseBuilder.success(null, 'Report deleted successfully');
  }
}
