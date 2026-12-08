import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { LLMProviderService } from '../llm/llm-provider.service';
import { classifyReviewSentiment } from '../reputation/review-sentiment';

export interface ReviewInsightRunResult {
  businessId: string;
  week: string;
  upserted: boolean;
  reviews: number;
  positive: number;
  negative: number;
  neutral: number;
  praised: string[];
  complained: string[];
  summaryGenerated: boolean;
}

/**
 * Weekly review intelligence (spec Phase 11B + Phase 12). Idempotent: one
 * `ReviewInsight` per business + ISO-week (the unique key), so a re-run the
 * same week UPDATES the row instead of duplicating it.
 *
 * Honesty: counts and sentiment come from the synced Google Review store and
 * the deterministic classifier (the same one the §2 loop uses). The LLM
 * summary is OPTIONAL — with no provider key the summary stays null and
 * `summaryGenerated:false`; we never invent one.
 */
@Injectable()
export class ReviewInsightsService {
  private readonly logger = new Logger(ReviewInsightsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LLMProviderService,
  ) {}

  /** Current ISO week key (yyyy-ww), local-timezone. */
  static isoWeekKey(d = new Date()): string {
    const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = date.getUTCDay() || 7;
    date.setUTCDate(date.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
    return `${date.getUTCFullYear()}-${String(week).padStart(2, '0')}`;
  }

  /** Run one business's weekly insight (idempotent upsert). */
  async runForBusiness(tenantId: string, businessId: string, weekKey?: string): Promise<ReviewInsightRunResult> {
    const week = weekKey ?? ReviewInsightsService.isoWeekKey();
    const weekAgo = new Date(Date.now() - 7 * 86_400_000);

    const reviews = await this.prisma.client.review.findMany({
      where: { tenantId, businessId, platform: 'GOOGLE', ...(reviewsWindowFilter(weekAgo)) },
      take: 200,
    });

    // Classify the week's text (deterministic — same engine the loop uses).
    let positive = 0;
    let negative = 0;
    let neutral = 0;
    const praised: string[] = [];
    const complained: string[] = [];
    for (const r of reviews) {
      const s = classifyReviewSentiment(r.text ?? '');
      if (s.sentiment === 'POSITIVE') positive++;
      else if (s.sentiment === 'NEGATIVE') negative++;
      else neutral++;
      // Topic extraction stays honest: word-frequency of the review text
      // itself (stopwords removed) — no claimed topic we didn't observe.
      for (const w of topicWords(r.text ?? '')) {
        const bucket = s.sentiment === 'NEGATIVE' ? complained : praised;
        if (!bucket.includes(w)) bucket.push(w);
      }
    }
    praised.sort((a, b) => countOf(a, reviews) - countOf(b, reviews)).slice(0, 8);
    complained.sort((a, b) => countOf(a, reviews) - countOf(b, reviews)).slice(0, 8);

    const avg = reviews.length ? Math.round((reviews.reduce((a, r) => a + (r.rating || 0), 0) / reviews.length) * 10) / 10 : null;
    const responded = reviews.filter((r) => r.response).length;

    const metrics = {
      windowDays: 7,
      week: weekKey ?? 'current',
      reviewCount: reviews.length,
      avgRating: avg,
      ratingDistribution: ratingDistribution(reviews),
      responseRate: reviews.length ? Math.round((responded / reviews.length) * 100) : null,
      qr: {
        // QR funnel snapshot for the insight (scans in the last 7 days, all campaigns).
        scans: await this.prisma.client.reviewQrEvent.count({
          where: { tenantId, businessId, type: 'SCAN', createdAt: { gte: weekAgo } },
        }),
        googleClicks: await this.prisma.client.reviewQrEvent.count({
          where: { tenantId, businessId, type: 'GOOGLE_CLICK', createdAt: { gte: weekAgo } },
        }),
        note: 'Clicks are link taps, not published reviews; confirmed reviews come from the synced Google store.',
      },
    };

    // Optional LLM weekly summary (honest: null when no provider).
    let summary: string | null = null;
    let aiGenerated = false;
    if (reviews.length > 0) {
      const gen = await this.llm.generateText({
        system:
          'Write a 2-3 sentence plain-English weekly review summary for a business owner, based ONLY on the data provided. Do not invent data, numbers, or causes. If a metric is missing, say so.',
        user: JSON.stringify({ week, reviewCount: reviews.length, avgRating: avg, positive, negative, neutral, praised: praised.slice(0, 6), complained: complained.slice(0, 6), responseRate: metrics.responseRate }),
        agentCode: 'REVIEW_INTEL',
        temperature: 0.3,
        maxTokens: 200,
      });
      if (gen.ok && gen.text) {
        summary = gen.text.trim();
        aiGenerated = true;
      }
    }

    await this.prisma.client.reviewInsight.upsert({
      where: { businessId_periodWeek: { businessId, periodWeek: week } },
      create: {
        tenantId,
        businessId,
        periodWeek: week,
        metrics: metrics as any,
        sentimentDistribution: { POSITIVE: positive, NEGATIVE: negative, NEUTRAL: neutral },
        topics: { praised: praised.slice(0, 8), complained: complained.slice(0, 8) } as any,
        summary,
        aiGenerated,
      },
      update: {
        metrics: metrics as any,
        sentimentDistribution: { POSITIVE: positive, NEGATIVE: negative, NEUTRAL: neutral } as any,
        topics: { praised: praised.slice(0, 8), complained: complained.slice(0, 8) } as any,
        summary,
        aiGenerated,
      },
    });

    this.logger.log(`Review insight for ${businessId} week ${week}: ${reviews.length} reviews (P${positive}/N${negative}/neutral${neutral}), summary=${aiGenerated ? 'yes' : 'no (honest null)'}`);
    return {
      businessId,
      week,
      upserted: true,
      reviews: reviews.length,
      positive,
      negative,
      neutral,
      praised: praised.slice(0, 8),
      complained: complained.slice(0, 8),
      summaryGenerated: aiGenerated,
    };
  }

  /** Latest published insights for a business (dashboard). */
  async list(tenantId: string, businessId: string, limit = 8) {
    return this.prisma.client.reviewInsight.findMany({
      where: { tenantId, businessId },
      orderBy: { periodWeek: 'desc' },
      take: Math.max(1, Math.min(limit, 52)),
    });
  }
}

function reviewsWindowFilter(since: Date): Record<string, unknown> {
  // Reviews within the window OR fetched this week (the store is sync-driven).
  return { OR: [{ publishedAt: { gte: since } }, { fetchedAt: { gte: since } }] };
}

const STOPWORDS = new Set(('the a an and or of to in for with is are was be at on it this that i you we they me my your our their as not no yes so but if then than very really just about').split(' '));

function topicWords(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z\s']/g, ' ').split(/\s+/).filter((w) => w.length > 3 && !STOPWORDS.has(w));
}

function countOf(word: string, reviews: { text: string | null }[]): number {
  let n = 0;
  for (const r of reviews) if (r.text && r.text.toLowerCase().includes(word)) n++;
  return n;
}

function ratingDistribution(reviews: { rating: number | null }[]): Record<string, number> {
  const d: Record<string, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of reviews) if (r.rating && d[String(r.rating)] !== undefined) d[String(r.rating)]++;
  return d;
}
