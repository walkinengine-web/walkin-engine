import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { PrismaService } from '../database/prisma.service';
import { ReviewCampaignService } from './review-campaign.service';
import { ReviewWritingService } from './review-writing.service';
import { UsageService } from '../usage/usage.service';

/**
 * Public (no-auth) customer surface for review QR campaigns.
 *
 * Security model (spec Phase 15):
 *   - Codes are 10-char random → unguessable; an unknown code is a plain
 *     404, never "campaign X doesn't exist" (no enumeration oracle).
 *   - Every event stores a SHA-256(ip + per-tenant salt) — raw IPs are not
 *     persisted. Device type is client-reported and only a coarse label.
 *   - No customer text is persisted (the AI polish request is metered; the
 *     draft lives in the customer's browser only).
 */
@Injectable()
export class ReviewPublicService {
  private readonly logger = new Logger(ReviewPublicService.name);
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly campaigns: ReviewCampaignService,
    private readonly writing: ReviewWritingService,
    private readonly usage: UsageService,
    config: ConfigService,
  ) {
    this.appUrl = (config.get('NEXT_PUBLIC_APP_URL') || config.get('APP_URL') || 'http://localhost:3000').replace(/\/$/, '');
  }

  private ipHash(tenantId: string, rawIp?: string): string | null {
    if (!rawIp) return null;
    // Strip the ::ffff/ prefix IPv4-mapped IPv6 addresses carry behind a proxy.
    const ip = rawIp.replace(/^::ffff:/i, '');
    return createHash('sha256').update(`${ip}:${tenantId}`).digest('hex');
  }

  /**
   * Resolve a public code → its public-safe payload. Records a LANDING event.
   * Returns null for unknown codes (the controller answers 404 — the same
   * shape as "no campaign", so codes can't be probed).
   */
  async meta(code: string, ip?: string, deviceType?: string, source?: string) {
    const campaign = await this.prisma.client.reviewCampaign.findUnique({
      where: { code },
      include: { business: true },
    });
    if (!campaign) return null;
    await this.record(campaign, 'LANDING', { ip, deviceType, source });
    return {
      ...this.campaigns.publicView(campaign),
      businessName: campaign.business.name,
      // A customer page must be able to distinguish "review destination" from
      // "no reliable destination" — both are handled by the UI honestly.
    };
  }

  /** Record a GOOGLE_CLICK / COPY / AI_POLISH from the customer page. */
  async record(
    campaign: { id: string; tenantId: string; businessId: string },
    type: 'SCAN' | 'LANDING' | 'GOOGLE_CLICK' | 'COPY' | 'AI_POLISH',
    meta: { ip?: string; deviceType?: string; source?: string } = {},
  ) {
    try {
      await this.prisma.client.reviewQrEvent.create({
        data: {
          tenantId: campaign.tenantId,
          businessId: campaign.businessId,
          campaignId: campaign.id,
          type,
          deviceType: meta.deviceType || null,
          source: meta.source || null,
          ipHash: this.ipHash(campaign.tenantId, meta.ip),
        },
      });
    } catch (e: any) {
      // Event recording is best-effort (never breaks the customer's redirect).
      this.logger.warn(`review event record failed (${type}): ${e?.message ?? e}`);
    }
  }

  /**
   * Public AI writing-assistant (spec Phase 6). Guardrails live in
   * ReviewWritingService (never invents, never flips sentiment, never adds
   * facts/keywords/rating). Metered via UsageService; the tenant's
   * aiWritingRequestsPerDay limit is enforced here, not the frontend.
   */
  async polish(
    code: string,
    input: { text: string; targetLanguage?: string; tone?: string; ip?: string; source?: string },
  ) {
    const campaign = await this.prisma.client.reviewCampaign.findUnique({ where: { code } });
    if (!campaign) return { ok: false, status: 'NOT_FOUND', text: null };
    const limits = await (async () => {
      const t = await this.prisma.client.tenant.findUnique({ where: { id: campaign.tenantId } });
      return ((t?.limits as Record<string, unknown> | null) || {}) as Record<string, unknown>;
    })();
    const cap = Number(limits.aiWritingRequestsPerDay ?? 0);
    if (cap > 0) {
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      const used = await this.prisma.client.reviewAiRequest.count({
        where: { tenantId: campaign.tenantId, purpose: 'POLISH', createdAt: { gte: today } },
      });
      if (used >= cap) {
        return {
          ok: false,
          status: 'QUOTA_EXCEEDED',
          text: null,
          note: `Daily AI writing limit (${cap}) reached for this business. You can still write your review in your own words — the button below opens Google Reviews either way.`,
        };
      }
    }

    const text = String(input.text || '').trim().slice(0, 2000);
    const result = await this.writing.polishReviewText(
      text,
      { targetLanguage: input.targetLanguage, tone: input.tone },
      campaign,
    );

    // Meter the request (never store the customer text — PII rule).
    await this.prisma.client.reviewAiRequest.create({
      data: {
        tenantId: campaign.tenantId,
        businessId: campaign.businessId,
        campaignId: campaign.id,
        purpose: 'POLISH',
        model: result.model ?? null,
        inputTokens: result.inputTokens ?? null,
        outputTokens: result.outputTokens ?? null,
        cost: result.cost ?? 0,
        status: result.ok ? 'OK' : result.reason === 'NO_PROVIDER' ? 'NO_PROVIDER' : 'ERROR',
      },
    });

    if (result.ok && result.text) {
      await this.record(campaign, 'AI_POLISH' as any, { ip: input.ip, source: input.source });
      return { ok: true, status: 'OK', text: result.text, note: 'Edited for clarity only — your words, your rating, your decision. Review and copy it into Google Reviews whenever you are ready.' };
    }
    return {
      ok: false,
      status: result.reason ?? 'ERROR',
      text: null,
      note: 'The AI polish is unavailable right now — your original text stays exactly as you wrote it. The Google Reviews button works either way.',
    };
  }
}
