import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * Health Score Service (Module H)
 *
 * Aggregates multiple real data signals into a documented composite "Local
 * Business Health Score" (0-100). Each sub-score has a configurable weight.
 *
 * Formula:
 *   overallScore = Σ (subScore_i × weight_i) / Σ weight_i
 *
 * If a sub-score is unavailable (e.g., no GBP connected, no keyword data),
 * its weight is excluded from the denominator and the row is marked
 * status=INSUFFICIENT_DATA when fewer than 2 sub-scores are available.
 * We NEVER show a number derived from a single source as if it were
 * comprehensive.
 */

export interface HealthScoreInput {
  tenantId: string;
  businessId: string;
  locationId?: string;
  profileCompletion: number | null; // 0-100, null = not available
  reviewScore: number | null; // 0-100 (avg rating × 20), null = not available
  performanceScore: number | null; // 0-100 (views/calls trend), null = not available
  keywordVisibilityScore: number | null; // 0-100, null = no rank data
  websiteScore: number | null; // 0-100, null = no website / not audited
}

export interface HealthScoreWeights {
  profile: number;
  reviews: number;
  performance: number;
  keywords: number;
  website: number;
}

export const DEFAULT_WEIGHTS: HealthScoreWeights = {
  profile: 30,
  reviews: 25,
  performance: 20,
  keywords: 15,
  website: 10,
};

export interface HealthScoreResult {
  id: string;
  overallScore: number | null;
  status: 'COMPUTED' | 'INSUFFICIENT_DATA';
  breakdown: Record<string, { score: number | null; weight: number; weighted: number }>;
  weightsUsed: HealthScoreWeights;
  dataAsOf: string;
  note: string;
}

@Injectable()
export class HealthScoreService {
  private readonly logger = new Logger(HealthScoreService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Gather the sub-scores a health score can honestly compute from persisted
   * data. Each is null when no real source exists:
   *  - profile   ← latest ProfileAudit.completionScore
   *  - website   ← latest WebsiteAudit.overallScore
   *  - keywords  ← average of tracked keyword positions (1-based; lower=better)
   *  - reviews / performance ← null (GBP does not expose reviews for this
   *    project; performance not yet wired) — never fabricated.
   */
  async buildAndPersist(
    tenantId: string,
    businessId: string,
    weights: HealthScoreWeights = DEFAULT_WEIGHTS,
  ): Promise<HealthScoreResult> {
    const [profile, website, kwRows] = await Promise.all([
      this.prisma.client.profileAudit.findFirst({ where: { tenantId, businessId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.client.websiteAudit.findFirst({ where: { tenantId, businessId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.client.keyword.findMany({ where: { tenantId, businessId, isTracked: true } }),
    ]);

    // Keyword visibility: convert average position (1..depth) to 0-100 where a
    // top-3 position is strong. Only counts keywords that actually have a
    // recorded position (not null / not-found). No fabricated visibility.
    let keywordVisibilityScore: number | null = null;
    const withPosition = kwRows.filter((k) => k.position != null) as Array<{ position: number }>;
    if (withPosition.length > 0) {
      const avgPos = withPosition.reduce((s, k) => s + (k.position as number), 0) / withPosition.length;
      // position 1 → 100, position 10 → 80, position 20 → 60, beyond → floor 40
      keywordVisibilityScore = Math.max(40, Math.round(100 - (avgPos - 1) * 2));
    }

    const input: HealthScoreInput = {
      tenantId,
      businessId,
      profileCompletion: profile?.completionScore ?? null,
      reviewScore: null,
      performanceScore: null,
      keywordVisibilityScore,
      websiteScore: website?.overallScore ?? null,
    };

    return this.computeAndPersist(input, weights);
  }

  async computeAndPersist(
    input: HealthScoreInput,
    weights: HealthScoreWeights = DEFAULT_WEIGHTS,
  ): Promise<HealthScoreResult> {
    const { tenantId, businessId, locationId } = input;

    // Each sub-score is 0-100. null means we don't have the data.
    const subScores: { key: string; score: number | null; weight: number }[] = [
      { key: 'profile', score: input.profileCompletion, weight: weights.profile },
      { key: 'reviews', score: input.reviewScore, weight: weights.reviews },
      { key: 'performance', score: input.performanceScore, weight: weights.performance },
      { key: 'keywords', score: input.keywordVisibilityScore, weight: weights.keywords },
      { key: 'website', score: input.websiteScore, weight: weights.website },
    ];

    const available = subScores.filter((s) => s.score !== null && !Number.isNaN(s.score));
    const availableWeight = available.reduce((sum, s) => sum + s.weight, 0);
    const weightedSum = available.reduce((sum, s) => sum + (s.score as number) * s.weight, 0);

    const hasEnoughData = available.length >= 2;
    const overallScore = hasEnoughData && availableWeight > 0
      ? Math.round((weightedSum / availableWeight) * 100) / 100
      : null;

    const status: 'COMPUTED' | 'INSUFFICIENT_DATA' = hasEnoughData ? 'COMPUTED' : 'INSUFFICIENT_DATA';

    const breakdown: HealthScoreResult['breakdown'] = {};
    for (const s of subScores) {
      breakdown[s.key] = {
        score: s.score,
        weight: s.weight,
        weighted: s.score !== null ? Math.round((s.score * s.weight) / 100) / 100 : 0,
      };
    }

    const note = hasEnoughData
      ? `Computed from ${available.length}/${subScores.length} data sources.`
      : `Insufficient data: only ${available.length}/${subScores.length} sources available. Need at least 2 to compute a meaningful score.`;

    const row = await this.prisma.client.healthScore.create({
      data: {
        tenantId,
        businessId,
        locationId,
        overallScore,
        breakdown: breakdown as any,
        weights: weights as any,
        status,
        dataAsOf: new Date(),
        note,
      },
    });

    this.logger.log(`HealthScore ${row.id} tenant=${tenantId} biz=${businessId} status=${status} score=${overallScore ?? 'n/a'}`);

    return {
      id: row.id,
      overallScore,
      status,
      breakdown,
      weightsUsed: weights,
      dataAsOf: row.dataAsOf?.toISOString() || new Date().toISOString(),
      note,
    };
  }

  async getLatest(tenantId: string, businessId: string): Promise<HealthScoreResult | null> {
    const row = await this.prisma.client.healthScore.findFirst({
      where: { tenantId, businessId },
      orderBy: { createdAt: 'desc' },
    });
    if (!row) return null;
    return {
      id: row.id,
      overallScore: row.overallScore,
      status: row.status as 'COMPUTED' | 'INSUFFICIENT_DATA',
      breakdown: (row.breakdown as any) || {},
      weightsUsed: (row.weights as any) || DEFAULT_WEIGHTS,
      dataAsOf: row.dataAsOf?.toISOString() || '',
      note: row.note || '',
    };
  }

  async getHistory(tenantId: string, businessId: string, limit = 10): Promise<HealthScoreResult[]> {
    const rows = await this.prisma.client.healthScore.findMany({
      where: { tenantId, businessId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map((r) => ({
      id: r.id,
      overallScore: r.overallScore,
      status: r.status as 'COMPUTED' | 'INSUFFICIENT_DATA',
      breakdown: (r.breakdown as any) || {},
      weightsUsed: (r.weights as any) || DEFAULT_WEIGHTS,
      dataAsOf: r.dataAsOf?.toISOString() || '',
      note: r.note || '',
    }));
  }
}
