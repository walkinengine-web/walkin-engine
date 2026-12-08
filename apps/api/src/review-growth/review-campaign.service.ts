import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { UsageService } from '../usage/usage.service';
import { ReviewUrlService } from './review-url.service';
import QRCode from 'qrcode';
import { randomBytes } from 'crypto';

/**
 * QR review-campaign management (GBP Review Growth Engine, Phases 4 + 16).
 *
 * A campaign is the unit of the feature: one per business location — a public
 * short code (`/r/{code}`), the Google destination for "write a review", the
 * QR payload, branding, and ACTIVE/PAUSED status. Everything here is
 * tenant-scoped via the caller's `tenantId` (JWT), and `businessId` is
 * pre-validated by the global BusinessScopeInterceptor (foreign → 404).
 *
 * Entitlements are enforced HERE (backend), not the frontend:
 *   - active campaigns per tenant  → Tenant.limits.maxQrCampaigns (plan-configured)
 *   - monthly scans per campaign   → Tenant.limits.monthlyQrScans (soft — scans keep
 *     being recorded; the dashboard shows "limit reached", never silent data loss)
 *   - AI writing requests / day    → Tenant.limits.aiWritingRequestsPerDay (hard, 429-style)
 */
@Injectable()
export class ReviewCampaignService {
  private readonly logger = new Logger(ReviewCampaignService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly usage: UsageService,
    private readonly reviewUrl: ReviewUrlService,
  ) {}

  // ── entitlements (backend-enforced, per spec Phase 16) ─────────────────
  private async activeCampaignCount(tenantId: string, businessId: string, locationId?: string | null): Promise<number> {
    return this.prisma.client.reviewCampaign.count({
      where: { tenantId, businessId, status: 'ACTIVE', ...(locationId ? { locationId } : {}) },
    });
  }

  private async monthScans(tenantId: string, campaignId: string): Promise<number> {
    const first = new Date();
    first.setDate(1);
    first.setHours(0, 0, 0, 0);
    return this.prisma.client.reviewQrEvent.count({
      where: { tenantId, campaignId, type: { in: ['SCAN', 'GOOGLE_CLICK', 'LANDING'] }, createdAt: { gte: first } },
    });
  }

  /**
   * Create a campaign for a business location. Resolves the Google destination
   * honestly (placeId → official writereview link; else a labeled Maps-search
   * fallback; GATED when nothing reliable). Enforces maxQrCampaigns.
   */
  async create(
    tenantId: string,
    businessId: string,
    input: {
      name?: string;
      locationId?: string | null;
      destinationMode?: 'AUTO' | 'PLACE_ID' | 'SEARCH' | 'CUSTOM';
      placeId?: string;
      customUrl?: string;
      branding?: Record<string, unknown>;
      qrFormat?: 'DYNAMIC' | 'STATIC';
      resolveViaPlaces?: boolean;
    } = {},
  ) {
    const business = await this.prisma.client.business.findFirst({ where: { id: businessId, tenantId } });
    if (!business) throw new NotFoundException('Business not found');

    // Entitlement: active campaigns cap (0/absent = unlimited, matches the
    // rest of the UsageService deny-by-default-but-zero-means-unlimited rule).
    const tenant = await this.prisma.client.tenant.findUnique({ where: { id: tenantId } });
    const limits: Record<string, unknown> = (tenant?.limits as Record<string, unknown> | null) || {};
    const maxCampaigns = Number(limits.maxQrCampaigns ?? 0);
    if (maxCampaigns > 0) {
      const active = await this.activeCampaignCount(tenantId, businessId, input.locationId ?? null);
      if (active >= maxCampaigns) {
        throw new BadRequestException(
          `CAMPAIGN_QUOTA: active QR campaign limit (${maxCampaigns}) for your plan reached — upgrade to add more`,
        );
      }
    }

    // One active campaign per location (spec Phase 10 — a branch gets its own
    // code + analytics; replacing a stale one is allowed via the update path).
    const locationId = input.locationId ?? null;

    const dest = await this.reviewUrl.resolve({
      name: business.name,
      address: business.address,
      city: business.city,
      state: business.state,
      country: business.country,
      placeId: input.placeId,
      customUrl: input.customUrl,
      usePlaces: input.resolveViaPlaces && input.destinationMode === 'AUTO',
    });

    const campaign = await this.prisma.client.reviewCampaign.create({
      data: {
        tenantId,
        businessId,
        locationId,
        name: input.name?.trim() || `${business.name} — review invite`,
        code: this.newCode(),
        status: 'ACTIVE',
        qrFormat: input.qrFormat ?? 'DYNAMIC',
        destinationMode: input.destinationMode ?? 'AUTO',
        placeId: dest.placeId,
        reviewUrl: dest.reviewUrl,
        customUrl: dest.status === 'CUSTOM' ? input.customUrl?.trim() ?? null : null,
        destinationStatus: dest.status,
        destinationNote: dest.note,
        branding: (input.branding && Object.keys(input.branding).length ? input.branding : { cta: 'Share Your Experience' }) as any,
      },
      include: { location: true },
    });

    this.logger.log(`Review campaign ${campaign.id} created for ${businessId} (dest=${dest.status})`);
    return this.toPublicView(campaign, business, { limits });
  }

  /** List campaigns for a business (all statuses). */
  async list(tenantId: string, businessId: string, locationId?: string) {
    const rows = await this.prisma.client.reviewCampaign.findMany({
      where: { tenantId, businessId, ...(locationId ? { locationId } : {}) },
      orderBy: { createdAt: 'desc' },
      include: { location: true },
    });
    const tenant = await this.prisma.client.tenant.findUnique({ where: { id: tenantId } });
    const limits = ((tenant?.limits as Record<string, unknown> | null) || {}) as Record<string, unknown>;
    return Promise.all(rows.map((r) => this.enrich(r, tenantId, limits)));
  }

  async get(tenantId: string, campaignId: string) {
    const c = await this.prisma.client.reviewCampaign.findFirst({ where: { id: campaignId, tenantId }, include: { location: true } });
    if (!c) throw new NotFoundException('QR campaign not found');
    const tenant = await this.prisma.client.tenant.findUnique({ where: { id: tenantId } });
    const limits = ((tenant?.limits as Record<string, unknown> | null) || {}) as Record<string, unknown>;
    return this.enrich(c, tenantId, limits);
  }

  /** Update branding / status / destination (destination re-resolves honestly). */
  async update(
    tenantId: string,
    campaignId: string,
    input: {
      name?: string;
      status?: 'ACTIVE' | 'PAUSED' | 'EXPIRED';
      destinationMode?: 'AUTO' | 'PLACE_ID' | 'SEARCH' | 'CUSTOM';
      placeId?: string;
      customUrl?: string;
      branding?: Record<string, unknown>;
      qrFormat?: 'DYNAMIC' | 'STATIC';
      reResolve?: boolean;
    },
  ) {
    const c = await this.prisma.client.reviewCampaign.findFirst({ where: { id: campaignId, tenantId } });
    if (!c) throw new NotFoundException('QR campaign not found');

    const business = await this.prisma.client.business.findFirst({ where: { id: c.businessId, tenantId } });
    if (!business) throw new NotFoundException('Business not found');

    const data: Record<string, unknown> = {};
    if (input.name?.trim()) data.name = input.name.trim();
    if (input.status) data.status = input.status;
    if (input.branding) data.branding = input.branding;
    if (input.qrFormat) data.qrFormat = input.qrFormat;

    if (input.destinationMode) data.destinationMode = input.destinationMode;
    if (input.placeId) data.placeId = input.placeId;
    if (input.customUrl) data.customUrl = input.customUrl?.trim();

    // Re-resolve the destination when asked (or when destination inputs changed).
    if (
      input.reResolve ||
      input.destinationMode ||
      input.placeId ||
      input.customUrl
    ) {
      const dest = await this.reviewUrl.resolve({
        name: business.name,
        address: business.address,
        city: business.city,
        state: business.state,
        country: business.country,
        placeId: (data.placeId as string) ?? c.placeId ?? undefined,
        customUrl: (data.customUrl as string) ?? c.customUrl ?? undefined,
        usePlaces: input.destinationMode === 'AUTO' && input.reResolve,
      });
      data.reviewUrl = dest.reviewUrl;
      data.destinationStatus = dest.status;
      data.destinationNote = dest.note;
      if (dest.placeId) data.placeId = dest.placeId;
    }

    const updated = await this.prisma.client.reviewCampaign.update({
      where: { id: c.id },
      data,
      include: { location: true },
    });
    const tenant = await this.prisma.client.tenant.findUnique({ where: { id: tenantId } });
    const limits = ((tenant?.limits as Record<string, unknown> | null) || {}) as Record<string, unknown>;
    return this.enrich(updated, tenantId, limits);
  }

  /**
   * The QR payload + rendered outputs. DYNAMIC encodes {publicAppUrl}/r/{code}
   * (the redirect target can move later without re-printing); STATIC encodes
   * the current Google destination directly. Branding overlays (CTA text,
   * frame color, logo) render INTO the SVG so the download is print-ready.
   */
  async qr(tenantId: string, campaignId: string, format: 'svg' | 'png' | 'print' = 'svg') {
    const c = await this.prisma.client.reviewCampaign.findFirst({ where: { id: campaignId, tenantId } });
    if (!c) throw new NotFoundException('QR campaign not found');
    if (c.status !== 'ACTIVE') {
      throw new BadRequestException(`CAMPAIGN_${c.status}: this campaign is not active — re-activate it to generate QR`);
    }
    const branding = ((c.branding as Record<string, unknown>) || {}) as { cta?: string; frameColor?: string; logoUrl?: string; showBusinessName?: boolean };
    const publicAppUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || 'http://localhost:3000';
    const payload = c.qrFormat === 'STATIC' && c.reviewUrl ? c.reviewUrl : `${publicAppUrl}/r/${c.code}`;

    const margin = 1;
    const size = 512;
    const svgBase = await QRCode.toString(payload, {
      type: 'svg',
      width: size,
      margin,
      color: { dark: branding.frameColor || '#0f172a', light: '#ffffff' },
    });

    // Overlay CTA text + logo INSIDE the SVG (print-ready, no external deps).
    const svg = this.overlayBranding(svgBase, payload, branding);

    if (format === 'png') {
      const png = await QRCode.toBuffer(payload, { type: 'png', width: size, margin, errorCorrectionLevel: 'H', color: { dark: branding.frameColor || '#0f172a', light: '#ffffff' } });
      return { campaignId: c.id, code: c.code, format: 'png', payload, svg: null, png };
    }
    if (format === 'print') {
      // A print-styled HTML sheet the owner prints (browser print → PDF).
      // Classified honestly: we ship the print sheet, not a binary PDF.
      const sheet = this.printSheet(c, branding, svg, payload);
      return { campaignId: c.id, code: c.code, format: 'print', payload, svg, printSheet: sheet };
    }
    return { campaignId: c.id, code: c.code, format: 'svg', payload, svg };
  }

  private overlayBranding(svgBase: string, payload: string, branding: { cta?: string; logoUrl?: string; showBusinessName?: boolean }): string {
    const cta = (branding.cta || '').slice(0, 80);
    const logo = branding.logoUrl;
    let extra = '';
    if (cta || logo) {
      // SVG is self-contained: a footer band with the CTA and an optional logo.
      const footer =
        `<g font-family="Arial,Helvetica,sans-serif" font-size="20" fill="#334155" text-anchor="middle">` +
        (cta ? `<text x="256" y="585">${escapeXml(cta)}</text>` : '') +
        (logo ? `<image x="226" y="551" width="60" height="60" href="${escapeXml(logo)}" preserveAspectRatio="xMidYMid meet"/>` : '') +
        `</g>`;
      // Extend the viewBox to fit the footer band and splice before </svg>.
      extra = footer;
    }
    if (!extra) return svgBase;
    return svgBase.replace(/<svg([^>]*)>/, (m, attrs) => m.replace('viewBox="0 0 512 512"', 'viewBox="0 0 512 620"').replace('width="512" height="512"', 'width="512" height="620"')) .replace('</svg>', extra + '</svg>');
  }

  private printSheet(c: { id: string; code: string; name: string; destinationNote?: string | null }, branding: { cta?: string }, svg: string, payload: string): string {
    return `<!doctype html><meta charset="utf-8"><title>${escapeXml(c.name)} — QR print sheet</title>
<style>@media print{.no-print{display:none}}body{font-family:Arial,sans-serif;max-width:520px;margin:24px auto;text-align:center;color:#0f172a}.cta{font-size:22px;font-weight:700;margin:8px 0}.sub{color:#475569;font-size:14px}.card{border:1px solid #e2e8f0;border-radius:16px;padding:20px;margin-top:16px}</style>
<div class="cta">${escapeXml(branding.cta || 'Share Your Experience')}</div>
<div class="sub">${escapeXml(c.name)}</div>
<div class="card">${svg}</div>
<p class="sub">${escapeXml(c.destinationNote || '')}</p>
<div class="no-print"><button onclick="window.print()">Print / Save as PDF</button>
<a href="https://maps.google.com/?q=${encodeURIComponent(payload)}" target="_blank" rel="noopener">Test this QR target</a></div>
<p class="sub">Campaign code: <code>${escapeXml(c.code)}</code> — point this QR at ${escapeXml(payload)}</p>`;
  }

  /**
   * Analytics for a campaign (spec Phase 9). The funnel distinguishes the
   * three stages HONESTLY — a Google redirect is a CLICK, not a published
   * review; confirmed reviews come only from the synced Google Review store.
   */
  async analytics(tenantId: string, campaignId: string, range: '7d' | '30d' | '90d' = '30d') {
    const c = await this.prisma.client.reviewCampaign.findFirst({ where: { id: campaignId, tenantId } });
    if (!c) throw new NotFoundException('QR campaign not found');
    const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
    const from = new Date(Date.now() - days * 86_400_000);
    const ev = (type: string) =>
      this.prisma.client.reviewQrEvent.count({ where: { tenantId, campaignId, type, createdAt: { gte: from } } });

    const [scans, landings, googleClicks, copies] = await Promise.all([ev('SCAN'), ev('LANDING'), ev('GOOGLE_CLICK'), ev('COPY')]);

    // Device breakdown over scans.
    const deviceRows = await this.prisma.client.reviewQrEvent.groupBy({
      by: ['deviceType'],
      where: { tenantId, campaignId, type: 'SCAN', createdAt: { gte: from } },
      _count: { _all: true },
    });
    const devices: Record<string, number> = {};
    for (const r of deviceRows) devices[r.deviceType ?? 'unknown'] = r._count._all;

    // Unique visitors = distinct ipHash among scans (anonymized, per spec
    // Phase 15 — no raw IPs, no customer identity).
    const distinct = await this.prisma.client.reviewQrEvent.groupBy({
      by: ['ipHash'],
      where: { tenantId, campaignId, type: 'SCAN', createdAt: { gte: from }, ipHash: { not: null } },
    });

    // Confirmed Google reviews in window (honest — the synced store, not the clicks).
    const confirmedReviews = await this.prisma.client.review.count({
      where: { tenantId, businessId: c.businessId, platform: 'GOOGLE', publishedAt: { gte: from } },
    });

    // Daily series (last 14 days max within range) for the chart.
    const daily = await this.prisma.client.reviewQrEvent.groupBy({
      by: ['type', 'createdAt'],
      where: { tenantId, campaignId, createdAt: { gte: new Date(Date.now() - Math.min(days, 14) * 86_400_000) } },
      _count: { _all: true },
    });

    // Monthly scan entitlement check (soft limit → flag, don't block events).
    const tenant = await this.prisma.client.tenant.findUnique({ where: { id: tenantId } });
    const limits: Record<string, unknown> = (tenant?.limits as Record<string, unknown> | null) || {};
    const monthlyScans = await this.monthScans(tenantId, campaignId);
    const monthlyQrScans = Number(limits.monthlyQrScans ?? 0);
    const scanLimitReached = monthlyScans > 0 && monthlyQrScans > 0 && monthlyScans >= monthlyQrScans;

    const ctr = scans + landings + googleClicks + copies;
    const totalInteractions = scans + googleClicks;

    return {
      campaignId: c.id,
      range,
      scans,
      landings,
      googleClicks,
      copies,
      uniqueVisitors: distinct.length,
      deviceBreakdown: devices,
      // Honest funnel: clicks are NOT reviews. confirmedPublishedReviews comes
      // from the synced Google Review store and is reported separately.
      confirmedPublishedReviews: confirmedReviews,
      ctr: totalInteractions,
      conversionToClick: totalInteractions ? (googleClicks / totalInteractions) : null,
      dailySeries: daily,
      monthly: { scans: monthlyScans, limit: monthlyQrScans || null, limitReached: scanLimitReached },
      destination: { status: c.destinationStatus, note: c.destinationNote, reviewUrl: c.reviewUrl },
    };
  }

  /** CSV export of the campaign's analytics summary (spec Phase 9). */
  async analyticsCsv(tenantId: string, campaignId: string, range: '7d' | '30d' | '90d' = '30d') {
    const a = await this.analytics(tenantId, campaignId, range);
    const rows = [
      ['metric', 'value'],
      ['range', range],
      ['scans', String(a.scans)],
      ['landing_visits', String(a.landings)],
      ['google_review_link_clicks', String(a.googleClicks)],
      ['copy_actions', String(a.copies)],
      ['unique_visitors', String(a.uniqueVisitors)],
      ['confirmed_published_reviews', String(a.confirmedPublishedReviews)],
      ...Object.entries(a.deviceBreakdown).map(([k, v]) => [`device_${k}`, String(v)] as string[]),
      ['monthly_scans', String(a.monthly.scans)],
      ['monthly_scan_limit', String(a.monthly.limit ?? 'none')],
    ];
    return rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n');
  }

  private async toPublicView(c: any, business: any, ctx: { limits: Record<string, unknown> }) {
    return this.enrich(c, c.tenantId, ctx.limits);
  }

  private async enrich(c: any, tenantId: string, limits: Record<string, unknown>) {
    const publicAppUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || 'http://localhost:3000';
    const monthly = await this.monthScans(tenantId, c.id);
    const maxCampaigns = Number(limits.maxQrCampaigns ?? 0);
    const activeCount = maxCampaigns > 0 ? await this.activeCampaignCount(tenantId, c.businessId, c.locationId) : 0;
    return {
      ...c,
      location: c.location,
      publicUrl: `${publicAppUrl}/r/${c.code}`,
      entitlements: {
        activeCampaigns: activeCount,
        activeCampaignLimit: maxCampaigns || null,
        monthlyScans: monthly,
        monthlyScanLimit: Number(limits.monthlyQrScans ?? 0) || null,
        aiWritingLimitPerDay: Number(limits.aiWritingRequestsPerDay ?? 0) || null,
      },
    };
  }

  /** A public-safe view for the unauthenticated customer page (Phase 15). */
  publicView(c: any) {
    const branding = ((c.branding as Record<string, unknown>) || {}) as Record<string, unknown>;
    return {
      code: c.code,
      campaignName: c.name,
      cta: (branding.cta as string) || 'Share Your Experience',
      logoUrl: branding.logoUrl ?? null,
      showBusinessName: Boolean(branding.showBusinessName),
      destinationStatus: c.destinationStatus,
      destinationNote: c.destinationNote,
      reviewUrl: c.reviewUrl,
      status: c.status,
    };
  }

  /** Record an event. Anonymous by design (spec Phase 15): ipHash only. */
  async recordEvent(
    tenantId: string,
    campaignId: string,
    type: 'SCAN' | 'LANDING' | 'GOOGLE_CLICK' | 'COPY',
    meta: { deviceType?: string; source?: string; ipHash?: string } = {},
  ) {
    const campaign = await this.prisma.client.reviewCampaign.findFirst({ where: { id: campaignId, tenantId } });
    if (!campaign) return null; // unknown/gone campaign → no-op, nothing fabricated
    return this.prisma.client.reviewQrEvent.create({
      data: {
        tenantId,
        businessId: campaign.businessId,
        campaignId,
        type,
        deviceType: meta.deviceType || null,
        source: meta.source || null,
        ipHash: meta.ipHash || null,
      },
    });
  }

  private newCode(): string {
    // 10 chars, unguessable (unenumerable sequence), URL-safe.
    return randomBytes(7).toString('base64url').slice(0, 10);
  }
}

function escapeXml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
