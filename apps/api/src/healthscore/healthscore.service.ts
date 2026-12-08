import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

export interface HealthWeights {
  profile: number;
  reviews: number;
  website: number;
  seo: number;
}

export const DEFAULT_HEALTH_WEIGHTS: HealthWeights = {
  profile: 0.3,
  reviews: 0.25,
  website: 0.25,
  seo: 0.2,
};

type ComponentStatus = 'COMPUTED' | 'INSUFFICIENT_DATA';

export interface Component {
  key: keyof HealthWeights;
  label: string;
  score: number | null;
  weight: number;
  status: ComponentStatus;
  detail: string;
}

/**
 * Business health score — a weighted composite of the four signals we can
 * actually measure for this business:
 *
 *   profile  — GBP profile completeness (from a persisted ProfileAudit)
 *   reviews  — review health (avg rating + reply rate, from persisted Reviews)
 *   website  — on-page SEO (from the latest WebsiteAudit)
 *   seo      — keyword rank health (from latest RankingSnapshots)
 *
 * Zero-fake rule: a component with no underlying data is marked
 * INSUFFICIENT_DATA and is EXCLUDED from the weighted average — it is never
 * back-filled with 0 or an invented number. If fewer than two components have
 * real data, the overall status is INSUFFICIENT_DATA and no overall score is
 * published.
 */
@Injectable()
export class HealthScoreService {
  constructor(private readonly prisma: PrismaService) {}

  async compute(tenantId: string, businessId: string, weights: Partial<HealthWeights> = {}) {
    const business = await this.prisma.client.business.findFirst({ where: { id: businessId, tenantId } });
    if (!business) throw new NotFoundException('Business not found');

    const w: HealthWeights = { ...DEFAULT_HEALTH_WEIGHTS, ...weights };
    const components = await Promise.all([
      this.profileComponent(tenantId, businessId, w.profile),
      this.reviewComponent(tenantId, businessId, w.reviews),
      this.websiteComponent(tenantId, businessId, w.website),
      this.seoComponent(tenantId, businessId, w.seo),
    ]);

    const computed = components.filter(c => c.status === 'COMPUTED');
    const weightSum = computed.reduce((s, c) => s + c.weight, 0);

    let overall: number | null = null;
    let status: ComponentStatus = 'INSUFFICIENT_DATA';
    let note: string;

    if (computed.length >= 2 && weightSum > 0) {
      overall = Math.round(computed.reduce((s, c) => s + (c.score! / 100) * c.weight, 0) / weightSum * 100);
      status = 'COMPUTED';
      const missing = components.filter(c => c.status !== 'COMPUTED').map(c => c.label);
      note =
        missing.length > 0
          ? `Scored from ${computed.length} of 4 signals. Missing: ${missing.join(', ')}.`
          : 'Scored from all 4 available signals.';
    } else {
      overall = null;
      note = 'Insufficient Data — fewer than two signals have real data for this business. No overall score is published.';
    }

    const record = await this.prisma.client.healthScore.create({
      data: {
        tenantId,
        businessId,
        overallScore: overall,
        status,
        weights: w as unknown as Prisma.InputJsonValue,
        breakdown: components as unknown as Prisma.InputJsonValue,
        note,
        dataAsOf: new Date(),
      },
    });

    return {
      overall: overall,
      status,
      note,
      components,
      weights: w,
      dataAsOf: record.dataAsOf,
    };
  }

  async latest(tenantId: string, businessId: string) {
    const record = await this.prisma.client.healthScore.findFirst({
      where: { tenantId, businessId },
      orderBy: { createdAt: 'desc' },
    });
    if (!record) {
      return { status: 'INSUFFICIENT_DATA', overall: null, note: 'No health score has been computed yet.' };
    }
    return record;
  }

  private async profileComponent(tenantId: string, businessId: string, weight: number): Promise<Component> {
    const audit = await this.prisma.client.profileAudit.findFirst({
      where: { tenantId, businessId },
      orderBy: { createdAt: 'desc' },
    });
    if (!audit || audit.completionScore == null) {
      return {
        key: 'profile',
        label: 'Profile completeness',
        score: null,
        weight,
        status: 'INSUFFICIENT_DATA',
        detail: 'No GBP profile audit has been persisted yet. Run a profile sync first.',
      };
    }
    return {
      key: 'profile',
      label: 'Profile completeness',
      score: audit.completionScore,
      weight,
      status: 'COMPUTED',
      detail: `Profile audit ${audit.status} — ${audit.completionScore}%.`,
    };
  }

  private async reviewComponent(tenantId: string, businessId: string, weight: number): Promise<Component> {
    const reviews = await this.prisma.client.review.findMany({
      where: { tenantId, businessId },
      select: { rating: true, respondedAt: true },
    });
    if (reviews.length === 0) {
      return {
        key: 'reviews',
        label: 'Review health',
        score: null,
        weight,
        status: 'INSUFFICIENT_DATA',
        detail: 'No reviews on record. Review sync has not produced data yet.',
      };
    }
    const avg = reviews.reduce((s, r) => s + r.rating, 0) / reviews.length;
    const replied = reviews.filter(r => r.respondedAt).length;
    const replyRate = replied / reviews.length;
    // 0–100: rating contributes 60%, reply-rate contributes 40%.
    const score = Math.round((avg / 5) * 60 + replyRate * 40);
    return {
      key: 'reviews',
      label: 'Review health',
      score,
      weight,
      status: 'COMPUTED',
      detail: `Avg ${avg.toFixed(1)}/5 across ${reviews.length} reviews; ${Math.round(replyRate * 100)}% replied.`,
    };
  }

  private async websiteComponent(tenantId: string, businessId: string, weight: number): Promise<Component> {
    const audit = await this.prisma.client.websiteAudit.findFirst({
      where: { tenantId, businessId },
      orderBy: { createdAt: 'desc' },
    });
    if (!audit || audit.overallScore == null || audit.status === 'FAILED' || audit.status === 'PROVIDER_UNAVAILABLE' || audit.status === 'NO_CREDENTIALS') {
      return {
        key: 'website',
        label: 'Website SEO',
        score: null,
        weight,
        status: 'INSUFFICIENT_DATA',
        detail: audit ? `Website audit status is ${audit.status} — no usable score.` : 'No website audit has been run yet.',
      };
    }
    return {
      key: 'website',
      label: 'Website SEO',
      score: audit.overallScore,
      weight,
      status: 'COMPUTED',
      detail: `Website audit ${audit.overallScore}/100 (${audit.status}).`,
    };
  }

  private async seoComponent(tenantId: string, businessId: string, weight: number): Promise<Component> {
    const observed = await this.prisma.client.rankingSnapshot.findMany({
      where: { tenantId, businessId, status: 'OBSERVED', position: { gt: 0 } },
      orderBy: { checkedAt: 'desc' },
      take: 100,
    });
    if (observed.length === 0) {
      return {
        key: 'seo',
        label: 'Rank health',
        score: null,
        weight,
        status: 'INSUFFICIENT_DATA',
        detail: 'No observed keyword positions yet. Rank tracking has not produced data (provider not authorized).',
      };
    }
    const avgPos = observed.reduce((s, r) => s + (r.position ?? 0), 0) / observed.length;
    // rank 1 → 100, rank 10 → 50, rank 20+ → 0 (linear, floored).
    const score = Math.max(0, Math.min(100, Math.round(100 - ((avgPos - 1) / 19) * 100)));
    return {
      key: 'seo',
      label: 'Rank health',
      score,
      weight,
      status: 'COMPUTED',
      detail: `Average observed position ${avgPos.toFixed(1)} across ${observed.length} snapshots.`,
    };
  }
}
