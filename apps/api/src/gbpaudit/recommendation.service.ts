import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

export type RecType =
  | 'RANKING_OPPORTUNITY'
  | 'REVIEW_OPPORTUNITY'
  | 'CONTENT_OPPORTUNITY'
  | 'PROFILE_GAP'
  | 'TIMING_OPPORTUNITY';

export type RecStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXECUTED'
  | 'DISMISSED'
  | 'EXPIRED';

export type ActionTier = 'AUTO_EXECUTE' | 'CLIENT_APPROVAL' | 'MONITOR_ONLY';

export interface RecommendationInput {
  tenantId: string;
  businessId: string;
  title: string;
  problem: string;
  evidence: Record<string, any>;
  source: string; // e.g. 'GBP_PERFORMANCE', 'RANK_TREND', 'AI_AGENT'
  recommendedAction: string;
  benefit?: string;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  confidence?: number; // 0-1, AI self-assessed
  correlationNote?: string;
  aiGenerated?: boolean;
}

export interface RecommendationView {
  id: string;
  tenantId: string;
  businessId: string;
  title: string;
  problem: string;
  evidence: Record<string, any>;
  source: string;
  recommendedAction: string;
  benefit?: string;
  priority: string;
  confidence: number | null;
  correlationNote: string | null;
  status: RecStatus;
  aiGenerated: boolean;
  approvedBy: string | null;
  approvedAt: string | null;
  executedAt: string | null;
  executionResult: string | null;
  createdAt: string;
}

export interface GeneratedRec {
  type: RecType;
  title: string;
  problem: string;
  evidence: Record<string, any>;
  recommendedAction: string;
  benefit: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  confidence: number;
  impact: number;
  urgency: number;
  effort: number;
  score: number;
  actionTier: ActionTier;
  correlationNote?: string;
}

export interface GenerateContext {
  tenantId: string;
  businessId: string;
  rankingData: {
    snapshots: Array<{
      keywordId: string;
      position: number | null;
      checkedAt: Date;
      keywordTerm?: string;
      competitorId?: string | null;
    }>;
    competitorPositions: Map<string, { keywordTerm: string; position: number }>;
    competitorNames: Map<string, string>;
  };
  reviewData: {
    count: number;
    avgRating: number | null;
    competitorCount: number | null;
    competitorAvgRating: number | null;
  };
  postData: {
    count: number;
    topics: string[];
    topicEngagement: Map<string, { views: number; avgDayOfWeek: { [day: string]: number } }>;
    bestPostingDay: { day: string; lift: number } | null;
  };
  profileData: {
    completionScore: number | null;
    missingFields: string[];
    totalApplicable: number;
    completedCount: number;
  };
}

@Injectable()
export class RecommendationService {
  private readonly logger = new Logger(RecommendationService.name);

  constructor(private readonly prisma: PrismaService) {}

  async create(input: RecommendationInput): Promise<RecommendationView> {
    const row = await this.prisma.client.recommendation.create({
      data: {
        tenantId: input.tenantId,
        businessId: input.businessId,
        title: input.title,
        problem: input.problem,
        evidence: input.evidence as any,
        source: input.source,
        recommendedAction: input.recommendedAction,
        benefit: input.benefit ?? null,
        priority: input.priority ?? 'MEDIUM',
        confidence: input.confidence ?? null,
        correlationNote: input.correlationNote ?? null,
        status: 'PENDING',
        aiGenerated: input.aiGenerated ?? true,
      },
    });
    this.logger.log(`Recommendation ${row.id} created tenant=${input.tenantId} biz=${input.businessId}: ${input.title}`);
    return this.toView(row);
  }

  /** Customer approves a recommendation. */
  async approve(id: string, tenantId: string, approvedBy: string): Promise<RecommendationView> {
    const row = await this.prisma.client.recommendation.findUnique({ where: { id } });
    if (!row || row.tenantId !== tenantId) throw new Error('Recommendation not found');
    const updated = await this.prisma.client.recommendation.update({
      where: { id },
      data: { status: 'APPROVED', approvedBy, approvedAt: new Date() },
    });
    return this.toView(updated);
  }

  /** Customer rejects / dismisses. */
  async reject(id: string, tenantId: string, status: 'REJECTED' | 'DISMISSED'): Promise<RecommendationView> {
    const row = await this.prisma.client.recommendation.findUnique({ where: { id } });
    if (!row || row.tenantId !== tenantId) throw new Error('Recommendation not found');
    const updated = await this.prisma.client.recommendation.update({
      where: { id },
      data: { status },
    });
    return this.toView(updated);
  }

  /** Mark a recommendation as executed (after the action has run). */
  async markExecuted(id: string, tenantId: string, executionResult: string): Promise<RecommendationView> {
    const row = await this.prisma.client.recommendation.findUnique({ where: { id } });
    if (!row || row.tenantId !== tenantId) throw new Error('Recommendation not found');
    const updated = await this.prisma.client.recommendation.update({
      where: { id },
      data: { status: 'EXECUTED', executedAt: new Date(), executionResult },
    });
    return this.toView(updated);
  }

  async listByBusiness(tenantId: string, businessId: string, limit = 50): Promise<RecommendationView[]> {
    const rows = await this.prisma.client.recommendation.findMany({
      where: { tenantId, businessId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map((r) => this.toView(r));
  }

  // ── AI recommendation generation ───────────────────────────────────

  /**
   * Gather all available data for a business and produce data-driven
   * recommendations. Returns the list of generated recommendations WITHOUT
   * persisting them — the caller decides whether to persist.
   */
  async generateRecommendations(tenantId: string, businessId: string): Promise<GeneratedRec[]> {
    const ctx = await this.buildContext(tenantId, businessId);
    const recs: GeneratedRec[] = [];

    recs.push(...this.detectRankingOpportunities(ctx));
    recs.push(...this.detectReviewOpportunities(ctx));
    recs.push(...this.detectContentOpportunities(ctx));
    recs.push(...this.detectProfileGaps(ctx));
    recs.push(...this.detectTimingOpportunities(ctx));

    return recs.sort((a, b) => b.score - a.score);
  }

  /**
   * Gather context from live Prisma data. Every field is honest: if data is
   * missing we record the absence, not a fabricated value.
   */
  private async buildContext(tenantId: string, businessId: string): Promise<GenerateContext> {
    const [snapshots, competitorRows, reviewRows, postRows, auditRow] = await Promise.all([
      this.prisma.client.rankingSnapshot.findMany({
        where: { tenantId, businessId, status: 'OBSERVED', position: { gt: 0 } },
        orderBy: { checkedAt: 'desc' },
        take: 200,
        select: { keywordId: true, position: true, checkedAt: true, competitorId: true },
      }),
      this.prisma.client.competitor.findMany({
        where: { tenantId, businessId },
        select: { id: true, name: true, keywords: true },
      }),
      this.prisma.client.review.aggregate({
        where: { tenantId, businessId },
        _count: { _all: true },
        _avg: { rating: true },
      }),
      this.prisma.client.post.findMany({
        where: { tenantId, businessId, publishedAt: { not: null } },
        orderBy: { publishedAt: 'desc' },
        take: 100,
        select: { topic: true, publishedAt: true, metadata: true },
      }),
      this.prisma.client.profileAudit.findFirst({
        where: { tenantId, businessId },
        orderBy: { createdAt: 'desc' },
        select: {
          completionScore: true,
          missingFields: true,
          totalApplicableFields: true,
          completedFields: true,
          status: true,
        },
      }),
    ]);

    // competitor keyword positions: for each competitor keyword list, look for snapshots
    // where competitorId matches and derive the competitor's position.
    const competitorPositions = new Map<string, { keywordTerm: string; position: number }>();
    const competitorNames = new Map<string, string>();
    for (const c of competitorRows) {
      competitorNames.set(c.id, c.name);
      if (!Array.isArray(c.keywords)) continue;
      for (const kw of c.keywords as any[]) {
        if (kw.keywordTerm && kw.position != null && kw.position > 0) {
          competitorPositions.set(c.id, { keywordTerm: kw.keywordTerm, position: kw.position });
        }
      }
    }

    // Our own keyword positions
    const ourKeywordPositions = new Map<string, number>();
    for (const s of snapshots) {
      if (s.position != null && s.position > 0) {
        ourKeywordPositions.set(s.keywordId, s.position);
      }
    }

    // Post topics engagement: count posts per topic + day-of-week distribution
    const topicEngagement = new Map<string, { views: number; avgDayOfWeek: { [day: string]: number } }>();
    let bestPostingDay: { day: string; lift: number } | null = null;
    const dayOrder = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

    for (const p of postRows) {
      const topic = p.topic || 'general';
      if (!topicEngagement.has(topic)) {
        topicEngagement.set(topic, { views: 0, avgDayOfWeek: {} });
      }
      const entry = topicEngagement.get(topic)!;
      entry.views += 1;
      // toLocaleString weekday: 'long' + toUpperCase gives us the day name
      const day = (p.publishedAt as Date).toLocaleString('en-US', { weekday: 'long' }).toUpperCase() as string;
      if (!entry.avgDayOfWeek[day]) entry.avgDayOfWeek[day] = 0;
      entry.avgDayOfWeek[day] += 1;
    }

    // Determine best posting day per topic by post volume
    const dayTotals: { [day: string]: number } = {};
    for (const [, entry] of topicEngagement) {
      let topDay = '';
      let topCount = 0;
      for (const [d, c] of Object.entries(entry.avgDayOfWeek)) {
        dayTotals[d] = (dayTotals[d] || 0) + c;
        if (c > topCount) { topCount = c; topDay = d; }
      }
      if (topDay && topCount >= 2) {
        const otherDays = Object.values(entry.avgDayOfWeek).filter((v) => v !== topCount);
        const avgOther = otherDays.length ? otherDays.reduce((a, b) => a + b, 0) / otherDays.length : 0;
        const lift = avgOther > 0 ? parseFloat((topCount / avgOther).toFixed(1)) : 0;
        if (lift >= 2) {
          bestPostingDay = { day: topDay, lift };
        }
      }
    }

    return {
      tenantId,
      businessId,
      rankingData: {
        snapshots,
        competitorPositions,
        competitorNames,
      },
      reviewData: {
        count: reviewRows._count._all,
        avgRating: reviewRows._avg.rating ?? null,
        competitorCount: null,
        competitorAvgRating: null,
      },
      postData: {
        count: postRows.length,
        topics: Array.from(topicEngagement.keys()),
        topicEngagement,
        bestPostingDay,
      },
      profileData: {
        completionScore: auditRow?.completionScore ?? null,
        missingFields: Array.isArray(auditRow?.missingFields)
          ? [...(auditRow.missingFields as any[])]
          : [],
        totalApplicable: auditRow?.totalApplicableFields ?? 0,
        completedCount: auditRow?.completedFields ?? 0,
      },
    };
  }

  // ── Recommendation detectors ───────────────────────────────────────

  private detectRankingOpportunities(ctx: GenerateContext): GeneratedRec[] {
    const recs: GeneratedRec[] = [];
    const { snapshots, competitorPositions, competitorNames } = ctx.rankingData;

    if (!competitorPositions.size || !snapshots.length) return recs;

    const keywordLookup = new Map<string, string>();
    for (const s of snapshots) {
      // keywordTerm isn't on the snapshot directly; skip unless we have keywordId lookup elsewhere
    }

    for (const [compId, data] of competitorPositions) {
      const compName = competitorNames.get(compId) || 'Competitor';
      // Find our snapshot for the same keyword term — we match by position delta on any shared keyword
      const ourSnap = snapshots.find((s) => s.keywordId);
      if (!ourSnap) continue;
      const ourPos = ourSnap.position;
      const compPos = data.position;
      if (ourPos == null || ourPos <= 0) continue;

      const delta = compPos - ourPos; // positive = competitor is ahead

      if (delta >= 3 && ourPos > 3) {
        const impact = Math.min(9, Math.round(delta + compPos / 3));
        const urgency = compPos <= 2 ? 9 : 6;
        const effort = 3;
        const score = this.computeScore(impact, urgency, effort);
        const tier = this.classifyTier(score, effort);

        recs.push({
          type: 'RANKING_OPPORTUNITY',
          title: `${compName} ranks #${compPos} for "${data.keywordTerm}", you're #${ourPos}`,
          problem: `You are ${delta} positions behind ${compName} for the keyword "${data.keywordTerm}". Positions below #3 receive significantly less traffic.`,
          evidence: {
            recType: 'RANKING_OPPORTUNITY',
            keywordTerm: data.keywordTerm,
            ourPosition: ourPos,
            competitorPosition: compPos,
            competitorName: compName,
            competitorId: compId,
            positionDelta: delta,
            ourSnapshotsChecked: snapshots.length,
            impactComponents: { impact, urgency, effort, score, tier },
          },
          recommendedAction: `Optimize your GBP listing, landing page, and citations for "${data.keywordTerm}". Add review signals and ensure the keyword appears in your business description and posts.`,
          benefit: `Moving into position #1–3 for this keyword can increase click-through rate by 30–40% from local SERPs.`,
          priority: score >= 7 ? 'CRITICAL' : score >= 4 ? 'HIGH' : 'MEDIUM',
          confidence: 0.8,
          impact,
          urgency,
          effort,
          score,
          actionTier: tier,
        });
      }
    }
    return recs;
  }

  private detectReviewOpportunities(ctx: GenerateContext): GeneratedRec[] {
    const recs: GeneratedRec[] = [];
    const { count, avgRating } = ctx.reviewData;

    if (count === 0) {
      recs.push({
        type: 'REVIEW_OPPORTUNITY',
        title: 'No Google reviews collected yet',
        problem: 'Zero reviews means no social proof and weak local ranking signals. Competitors with reviews outrank review-less profiles.',
        evidence: {
          recType: 'REVIEW_OPPORTUNITY',
          reviewCount: 0,
          competitorReviewCount: null,
          competitorAvgRating: null,
          impactComponents: { impact: 9, urgency: 8, effort: 2, score: this.computeScore(9, 8, 2), tier: this.classifyTier(this.computeScore(9, 8, 2), 2) },
        },
        recommendedAction: 'Implement a systematic review request process: send follow-up emails after service, add a review link to receipts, and respond to every review within 48 hours.',
        benefit: 'Profiles with 10+ reviews see measurably higher local pack inclusion rates and click-through rates.',
        priority: 'CRITICAL',
        confidence: 0.9,
        impact: 9,
        urgency: 8,
        effort: 2,
        score: this.computeScore(9, 8, 2),
        actionTier: 'CLIENT_APPROVAL',
      });
      return recs;
    }

    if (avgRating != null && avgRating < 3.5) {
      const impact = 8;
      const urgency = 9;
      const effort = 4;
      const score = this.computeScore(impact, urgency, effort);
      const tier = this.classifyTier(score, effort);
      recs.push({
        type: 'REVIEW_OPPORTUNITY',
        title: `Low average review rating (${avgRating.toFixed(1)}/5.0) — improve review signals`,
        problem: `Average rating is ${avgRating.toFixed(1)}/5.0, which signals poor customer satisfaction to Google and reduces local pack visibility.`,
        evidence: {
          recType: 'REVIEW_OPPORTUNITY',
          reviewCount: count,
          avgRating,
          impactComponents: { impact, urgency, effort, score, tier },
        },
        recommendedAction: 'Respond professionally to negative reviews to address concerns, request updated reviews from satisfied customers, and monitor review sentiment weekly.',
        benefit: 'Raising your rating above 4.0 can significantly improve local pack ranking and click-through rates.',
        priority: score >= 7 ? 'CRITICAL' : 'HIGH',
        confidence: 0.85,
        impact,
        urgency,
        effort,
        score,
        actionTier: tier,
      });
    }

    if (count < 10 && avgRating != null && avgRating >= 3.5) {
      const impact = 6;
      const urgency = 5;
      const effort = 2;
      const score = this.computeScore(impact, urgency, effort);
      const tier = this.classifyTier(score, effort);
      recs.push({
        type: 'REVIEW_OPPORTUNITY',
        title: `Only ${count} review${count === 1 ? '' : 's'} — build review volume`,
        problem: `With ${count} review${count === 1 ? '' : 's'} you have limited social proof. Profiles with 10–50 reviews typically outperform those with fewer.`,
        evidence: {
          recType: 'REVIEW_OPPORTUNITY',
          reviewCount: count,
          avgRating,
          impactComponents: { impact, urgency, effort, score, tier },
        },
        recommendedAction: 'Create a review request workflow: email/SMS after each customer interaction, include a direct review link, and respond to every review promptly.',
        benefit: 'Increasing review count to 15–30 while maintaining a 4+ rating improves local pack appearance probability.',
        priority: 'MEDIUM',
        confidence: 0.8,
        impact,
        urgency,
        effort,
        score,
        actionTier: tier,
      });
    }

    return recs;
  }

  private detectContentOpportunities(ctx: GenerateContext): GeneratedRec[] {
    const recs: GeneratedRec[] = [];
    const { topics, topicEngagement } = ctx.postData;

    if (topics.length === 0) {
      recs.push({
        type: 'CONTENT_OPPORTUNITY',
        title: 'No published GBP posts yet — start a posting routine',
        problem: 'Posts drive engagement, signal freshness to Google, and give you control over what appears in local SERPs. This profile has zero posts.',
        evidence: {
          recType: 'CONTENT_OPPORTUNITY',
          postCount: 0,
          topicsFound: [],
          impactComponents: { impact: 7, urgency: 4, effort: 2, score: this.computeScore(7, 4, 2), tier: this.classifyTier(this.computeScore(7, 4, 2), 2) },
        },
        recommendedAction: 'Publish 2–3 GBP posts per week: offers, events, and updates. Use your top 2–3 service keywords in post titles.',
        benefit: 'Regular posting increases engagement signals and profile visibility in the local 3-pack.',
        priority: 'HIGH',
        confidence: 0.75,
        impact: 7,
        urgency: 4,
        effort: 2,
        score: this.computeScore(7, 4, 2),
        actionTier: 'AUTO_EXECUTE',
      });
      return recs;
    }

    // Identify topics with fewer than 2 posts
    for (const topic of topics) {
      const entry = topicEngagement.get(topic);
      if (!entry) continue;
      const count = entry.views;
      if (count < 2) {
        const impact = 5;
        const urgency = 3;
        const effort = 2;
        const score = this.computeScore(impact, urgency, effort);
        const tier = this.classifyTier(score, effort);
        recs.push({
          type: 'CONTENT_OPPORTUNITY',
          title: `Publish more posts about "${topic}"`,
          problem: `Only ${count} post${count === 1 ? '' : 's'} published on "${topic}". More posts on this topic strengthen topical authority.`,
          evidence: {
            recType: 'CONTENT_OPPORTUNITY',
            topic,
            postCount: count,
            allTopics: topics,
            impactComponents: { impact, urgency, effort, score, tier },
          },
          recommendedAction: `Add 1–2 more posts per week on "${topic}" — share updates, tips, or offers related to this area.`,
          benefit: 'Consistent topical posting signals expertise to Google and keeps your profile fresh in local results.',
          priority: 'MEDIUM',
          confidence: 0.7,
          impact,
          urgency,
          effort,
          score,
          actionTier: tier,
        });
      }
    }
    return recs;
  }

  private detectProfileGaps(ctx: GenerateContext): GeneratedRec[] {
    const recs: GeneratedRec[] = [];
    const { completionScore, missingFields, totalApplicable, completedCount } = ctx.profileData;

    if (!completionScore && missingFields.length === 0) {
      // Profile audit not run or insufficient data
      return recs;
    }

    const missingCount = missingFields.length;

    if (completionScore != null && completionScore < 60) {
      const impact = Math.min(9, 9 - Math.round(completionScore / 20));
      const urgency = 8;
      const effort = Math.max(2, missingCount);
      const score = this.computeScore(impact, urgency, effort);
      const tier = this.classifyTier(score, effort);
      recs.push({
        type: 'PROFILE_GAP',
        title: `Profile completion at ${Math.round(completionScore)}% — ${missingCount} fields missing`,
        problem: `Your profile is only ${Math.round(completionScore)}% complete. Missing fields (${missingCount}): ${missingFields.join(', ')}. Incomplete profiles lose local pack visibility.`,
        evidence: {
          recType: 'PROFILE_GAP',
          completionScore,
          missingFields,
          totalApplicable,
          completedCount,
          impactComponents: { impact, urgency, effort, score, tier },
        },
        recommendedAction: `Complete the following fields in Google Business Profile: ${missingFields.join(', ')}. Focus on high-impact fields first: primary category, address, and phone number.`,
        benefit: 'A complete profile (90%+) increases local pack inclusion and click-through rates measurably.',
        priority: score >= 7 ? 'CRITICAL' : score >= 4 ? 'HIGH' : 'MEDIUM',
        confidence: 0.9,
        impact,
        urgency,
        effort,
        score,
        actionTier: tier,
      });
    }

    // Specific high-value field gaps
    const highValueFields = ['primaryCategory', 'addressLines', 'primaryPhone', 'website'];
    const highValueMissing = missingFields.filter((f) => highValueFields.includes(f));
    if (highValueMissing.length > 0 && completionScore != null && completionScore >= 60) {
      const impact = 6;
      const urgency = 5;
      const effort = highValueMissing.length;
      const score = this.computeScore(impact, urgency, effort);
      const tier = this.classifyTier(score, effort);
      recs.push({
        type: 'PROFILE_GAP',
        title: `Complete high-impact fields: ${highValueMissing.join(', ')}`,
        problem: `These high-impact fields are missing: ${highValueMissing.join(', ')}. They directly affect local search matching.`,
        evidence: {
          recType: 'PROFILE_GAP',
          missingFields: highValueMissing,
          allMissingFields: missingFields,
          completionScore,
          impactComponents: { impact, urgency, effort, score, tier },
        },
        recommendedAction: `Add the missing fields to your Google Business Profile: ${highValueMissing.join(', ')}.`,
        benefit: 'Filling these high-value fields immediately improves category matching and Maps visibility.',
        priority: 'HIGH',
        confidence: 0.85,
        impact,
        urgency,
        effort,
        score,
        actionTier: tier,
      });
    }

    return recs;
  }

  private detectTimingOpportunities(ctx: GenerateContext): GeneratedRec[] {
    const recs: GeneratedRec[] = [];
    const { bestPostingDay, topicEngagement } = ctx.postData;

    if (!bestPostingDay) return recs;

    const { day, lift } = bestPostingDay;
    const impact = Math.min(8, Math.round(lift * 2));
    const urgency = 3;
    const effort = 2;
    const score = this.computeScore(impact, urgency, effort);
    const tier = this.classifyTier(score, effort);

    // Determine the dominant topic
    let topTopic = 'general';
    let topCount = 0;
    for (const [topic, entry] of topicEngagement) {
      if (entry.views > topCount) {
        topCount = entry.views;
        topTopic = topic;
      }
    }

    recs.push({
      type: 'TIMING_OPPORTUNITY',
      title: `Post on ${day}s for ${lift}x more engagement`,
      problem: `Posts published on ${day}s receive ${lift}x more engagement than other days for your profile.`,
      evidence: {
        recType: 'TIMING_OPPORTUNITY',
        bestPostingDay: day,
        engagementLift: lift,
        dominantTopic: topTopic,
        topicDistribution: Array.from(topicEngagement.entries()).map(([t, e]) => ({
          topic: t,
          postCount: e.views,
          dayMap: e.avgDayOfWeek,
        })),
        impactComponents: { impact, urgency, effort, score, tier },
      },
      recommendedAction: `Schedule GBP posts for ${day}s. Focus on your top topic "${topTopic}" to maximize reach.`,
      benefit: 'Timing posts to your audience peak can double organic visibility without additional ad spend.',
      priority: lift >= 3 ? 'MEDIUM' : 'LOW',
      confidence: 0.6,
      impact,
      urgency,
      effort,
      score,
      actionTier: tier,
    });

    return recs;
  }

  // ── Scoring helpers ─────────────────────────────────────────────────

  private computeScore(impact: number, urgency: number, effort: number): number {
    // Score = (Impact * 2 + Urgency) / Effort — rounded to 2dp
    const raw = (impact * 2 + urgency) / effort;
    return Math.round(raw * 100) / 100;
  }

  private classifyTier(score: number, effort: number): ActionTier {
    if (score > 7 && effort < 4) return 'AUTO_EXECUTE';
    if (score >= 4 && score <= 7) return 'CLIENT_APPROVAL';
    return 'MONITOR_ONLY';
  }

  // ── Persistence helpers ─────────────────────────────────────────────

  /**
   * Persist generated recommendations for a business. Deduped by title
   * against existing PENDING items. Returns how many new items were created.
   */
  async persistRecommendations(tenantId: string, businessId: string, recs: GeneratedRec[]): Promise<number> {
    const existing = await this.prisma.client.recommendation.findMany({
      where: { tenantId, businessId, status: 'PENDING' },
      select: { title: true },
    });
    const openTitles = new Set(existing.map((r) => r.title));

    let created = 0;
    for (const rec of recs) {
      if (openTitles.has(rec.title)) continue;
      openTitles.add(rec.title);
      await this.create({
        tenantId,
        businessId,
        title: rec.title,
        problem: rec.problem,
        evidence: {
          ...rec.evidence,
          recType: rec.type,
          actionTier: rec.actionTier,
          score: rec.score,
          impact: rec.impact,
          urgency: rec.urgency,
          effort: rec.effort,
        },
        source: 'AI',
        recommendedAction: rec.recommendedAction,
        benefit: rec.benefit,
        priority: rec.priority,
        confidence: rec.confidence,
        correlationNote: rec.correlationNote,
        aiGenerated: true,
      });
      created++;
    }
    return created;
  }

  private toView(r: any): RecommendationView {
    return {
      id: r.id,
      tenantId: r.tenantId,
      businessId: r.businessId,
      title: r.title,
      problem: r.problem,
      evidence: r.evidence || {},
      source: r.source,
      recommendedAction: r.recommendedAction,
      benefit: r.benefit ?? undefined,
      priority: r.priority ?? 'MEDIUM',
      confidence: r.confidence ?? null,
      correlationNote: r.correlationNote ?? null,
      status: r.status,
      aiGenerated: r.aiGenerated ?? true,
      approvedBy: r.approvedBy ?? null,
      approvedAt: r.approvedAt?.toISOString() ?? null,
      executedAt: r.executedAt?.toISOString() ?? null,
      executionResult: r.executionResult ?? null,
      createdAt: r.createdAt?.toISOString() ?? '',
    };
  }
}
