import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { SiteAudit } from '../gbpreport/website-audit.service';

/**
 * Website Audit Store (Module C persistence layer)
 *
 * Persists the verified on-page SiteAudit (from gbpreport) into the
 * WebsiteAudit Prisma model. Sub-scores are derived from the scoreBreakdown
 * groups where possible; when a group isn't covered, its sub-score is null
 * and is excluded from the overall average (no fabricated sub-scores).
 */

@Injectable()
export class WebsiteAuditStoreService {
  private readonly logger = new Logger(WebsiteAuditStoreService.name);

  constructor(private readonly prisma: PrismaService) {}

  async persist(
    tenantId: string,
    businessId: string,
    audit: SiteAudit,
  ): Promise<{ id: string; status: string; overallScore: number | null }> {
    // The verified service's scoreBreakdown covers on-page levers only.
    // We map the available groups to the 4 sub-score columns.
    const groups: Record<string, { weight: number; ok: boolean }[]> = {};
    for (const item of audit.scoreBreakdown) {
      const g = this.toGroup(item.label);
      (groups[g] = groups[g] || []).push({ weight: item.weight, ok: item.ok });
    }

    const subScore = (group: string): number | null => {
      const items = groups[group];
      if (!items?.length) return null;
      const total = items.reduce((s, i) => s + i.weight, 0);
      const passed = items.filter((i) => i.ok).reduce((s, i) => s + i.weight, 0);
      return total > 0 ? Math.round((passed / total) * 100) : null;
    };

    const technicalScore = subScore('TECHNICAL');
    const onpageScore = subScore('ONPAGE');
    const localSeoScore = subScore('LOCAL_SEO');
    const schemaScore = subScore('SCHEMA');

    // Overall: average of the sub-scores that are not null
    const subScores = [technicalScore, onpageScore, localSeoScore, schemaScore].filter(
      (s): s is number => s !== null,
    );
    const overallScore =
      subScores.length > 0
        ? Math.round(subScores.reduce((s, v) => s + v, 0) / subScores.length)
        : audit.reachable
          ? audit.score // fall back to the verified 0-100 score
          : null;

    const checks = audit.scoreBreakdown.map((c) => ({
      name: c.label,
      passed: c.ok,
      weight: c.weight,
    }));

    const row = await this.prisma.client.websiteAudit.create({
      data: {
        tenantId,
        businessId,
        url: audit.url,
        overallScore,
        technicalScore,
        onpageScore,
        localSeoScore,
        schemaScore,
        checks: checks as any,
        status: audit.reachable ? 'COMPLETED' : 'FAILED',
        provider: 'walkin-internal',
        dataAsOf: new Date(),
        error: audit.reachable ? null : audit.recommendations?.[0] ?? 'Site unreachable',
      },
    });

    this.logger.log(
      `WebsiteAudit ${row.id} tenant=${tenantId} biz=${businessId} score=${overallScore ?? 'n/a'} status=${row.status}`,
    );

    return { id: row.id, status: row.status, overallScore };
  }

  async getLatest(tenantId: string, businessId: string) {
    return this.prisma.client.websiteAudit.findFirst({
      where: { tenantId, businessId },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Map a scoreBreakdown label to one of the 4 groups.
   *  The verified service's breakdown is on-page + technical only;
   *  LOCAL_SEO and SCHEMA are not covered → null sub-scores. */
  private toGroup(label: string): string {
    const l = label.toLowerCase();
    if (l.includes('https') || l.includes('robots') || l.includes('sitemap') || l.includes('load') || l.includes('200'))
      return 'TECHNICAL';
    if (l.includes('json-ld') || l.includes('structured data') || l.includes('schema'))
      return 'SCHEMA';
    if (l.includes('local') || l.includes('nap') || l.includes('address') || l.includes('phone') || l.includes('hours') || l.includes('service area'))
      return 'LOCAL_SEO';
    return 'ONPAGE';
  }
}
