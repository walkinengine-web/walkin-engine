import { Injectable, NotFoundException, Logger, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { DataForSeoProvider } from './dataforseo.provider';
import { DataForSeoLocalProvider } from './dataforseo-local.provider';
import { SerperProvider } from './serper.provider';
import { SerperLocalProvider } from './serper-local.provider';
import { parseMapsUrl, ParsedMapsUrl } from './maps-url.parser';
import { RankCheckResult } from './rank-provider.interface';
import { UsageService } from '../../usage/usage.service';

export type GbpRankStatus =
  | 'OBSERVED'
  | 'NOT_FOUND'
  | 'PROVIDER_ERROR'
  | 'PROVIDER_UNAVAILABLE'
  | 'NEEDS_DETAILS'
  | 'UNRESOLVED_LOCATION';

export interface GbpRankResult {
  status: GbpRankStatus;
  term: string;
  placeName: string | null;
  center: { latitude: number; longitude: number } | null;
  area: string | null;
  position: number | null;
  provider: string | null;
  depth: number;
  message: string;
  checkedAt: string;
  /** Set when the observation was tied to a tracked keyword (persisted snapshot). */
  keywordId: string | null;
  snapshotId: string | null;
}

/**
 * Runs a real rank check through a configured provider and persists the result
 * as a RankingSnapshot + keyword lastSyncStatus. Never invents a position:
 * NOT_FOUND and API_ERROR are stored with null position + a precise status so
 * the UI can show honest "Data Unavailable / Last Sync Failed" states.
 *
 * Provider preference (resolved per request so a key added at runtime is
 * picked up without a restart):
 *   1. Serper — when SERPER_API_KEY is set (fast, pay-per-query).
 *   2. DataForSEO — when its login/password are set (legacy licensed path).
 * Both degrade honestly: an unconfigured/failed provider reports API_ERROR,
 * a searched-but-absent target reports NOT_FOUND — never a fabricated rank.
 */
@Injectable()
export class RankCheckService {
  private readonly logger = new Logger(RankCheckService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly dfseo: DataForSeoProvider,
    private readonly dfseoLocal: DataForSeoLocalProvider,
    private readonly serper: SerperProvider,
    private readonly serperLocal: SerperLocalProvider,
    private readonly usage: UsageService,
  ) {}

  /**
   * Check one keyword. `targetUrl` (optional) is the URL we expect to see in the
   * SERP (the business website). If absent, we record the top organic result's
   * position as the "competitor landscape" observation and mark notFound=true
   * rather than fabricating a rank for the business.
   */
  async checkKeywordRank(tenantId: string, businessId: string, keywordId: string, options: { country?: string; device?: string; targetUrl?: string; depth?: number } = {}): Promise<{ result: RankCheckResult; snapshotId: string }> {
    const keyword = await this.prisma.client.keyword.findFirst({
      where: { id: keywordId, tenantId, businessId },
      include: { _count: { select: { rankings: true } } },
    });
    if (!keyword) throw new NotFoundException('Keyword not found');

    // B6 — daily API-call quota for rank checks (deny before provider spend).
    const quota = await this.usage.checkQuota(tenantId, 'API_CALL');
    if (!quota.allowed) {
      throw new BadRequestException(quota.reason);
    }

    const business = await this.prisma.client.business.findFirst({ where: { id: businessId, tenantId } });

    // Use the keyword's own coordinates/website when present, else the business's.
    const targetUrl = options.targetUrl ?? business?.website ?? undefined;

    // Resolve the active rank provider per request: Serper when its key is
    // set (the fast pay-per-query path), else the DataForSEO licensed path.
    const active = this.resolveProvider();

    const result = await active.checkRank(keyword.term, {
      country: options.country ?? 'IN',
      device: options.device ?? 'desktop',
      targetUrl,
      depth: options.depth ?? 20,
    });

    const snapshot = await this.prisma.client.rankingSnapshot.create({
      data: {
        tenantId,
        businessId,
        keywordId,
        provider: result.provider,
        status: result.status,
        position: result.position,
        notFound: result.notFound,
        url: result.url ?? null,
        checkDepth: result.checkDepth ?? null,
        latitude: keyword.latitude,
        longitude: keyword.longitude,
        checkedAt: result.requestedAt,
        metadata: result.error ? { error: result.error } : {},
      },
    });

    const prevPosition = result.status === 'OBSERVED' ? keyword.position : null;
    const change = result.status === 'OBSERVED' && prevPosition != null ? prevPosition - (result.position ?? 0) : null;

    await this.prisma.client.keyword.update({
      where: { id: keywordId },
      data: {
        lastSyncStatus: result.status === 'OBSERVED' ? 'SUCCESS' : result.status === 'NOT_FOUND' ? 'NOT_FOUND' : 'ERROR',
        lastSyncError: result.error ?? null,
        lastCheckedAt: result.requestedAt,
        ...(result.status === 'OBSERVED' ? { position: result.position, previousPosition: prevPosition, change } : {}),
      },
    });

    // B6 — meter the provider call.
    this.usage
      .record('RANK_CHECK', tenantId, {
        businessId,
        resourceId: keywordId,
        amount: 1,
        metadata: { status: result.status, provider: result.provider },
      })
      .catch(() => undefined);

    return { result, snapshotId: snapshot.id };
  }

  /**
   * Bulk-check every tracked keyword for a business. Each call is independent;
   * one API error does not stop the rest. Summary counts are returned so the
   * UI can show "X observed, Y not found, Z provider errors" honestly.
   */
  async checkAllTracked(tenantId: string, businessId: string, options: { country?: string; device?: string; depth?: number; maxKeywords?: number } = {}): Promise<{ total: number; observed: number; notFound: number; errors: number; results: Array<{ keywordId: string; term: string; status: string; position: number | null; error?: string }> }> {
    const max = options.maxKeywords ?? 24;
    const keywords = await this.prisma.client.keyword.findMany({
      where: { tenantId, businessId, isTracked: true },
      orderBy: { createdAt: 'asc' },
      take: max,
    });

    let observed = 0;
    let notFound = 0;
    let errors = 0;
    const results: Array<{ keywordId: string; term: string; status: string; position: number | null; error?: string }> = [];

    for (const kw of keywords) {
      const { result } = await this.checkKeywordRank(tenantId, businessId, kw.id, options);
      if (result.status === 'OBSERVED') observed++;
      else if (result.status === 'NOT_FOUND') notFound++;
      else errors++;
      results.push({ keywordId: kw.id, term: kw.term, status: result.status, position: result.position, error: result.error });
    }

    return { total: keywords.length, observed, notFound, errors, results };
  }

  /** Per-request provider resolution: Serper first (when keyed), else DataForSEO. */
  private resolveProvider() {
    if (this.serper.isConfigured()) return this.serper;
    return this.dfseo;
  }

  /** The licensed location-aware (local/maps) provider: Serper first, else DataForSEO. */
  private resolveLocalProvider() {
    if (this.serperLocal.isConfigured()) return this.serperLocal;
    if (this.dfseoLocal.isConfigured()) return this.dfseoLocal;
    return null;
  }

  /**
   * Customer-initiated "check my live local rank" — the tenant mirror of the
   * public /public/rank/check funnel: the customer pastes their Google Maps /
   * GBP link (or just a search term), we observe where their place lands in
   * the live local results, and we PERSIST the observation (keyword + snapshot
   * + metering) so it feeds the dashboard like every other rank check.
   *
   * Honesty contract identical to the rest of the stack: a position is
   * returned ONLY from a genuine provider observation. Missing details, an
   * unresolvable link, or an unavailable provider each get their own named
   * status — never a fabricated rank.
   */
  async checkGbpRank(
    tenantId: string,
    businessId: string,
    input: { url?: string; name?: string; term?: string; area?: string; depth?: number } = {},
  ): Promise<GbpRankResult> {
    const checkedAt = new Date();
    const business = await this.prisma.client.business.findFirst({ where: { id: businessId, tenantId } });
    if (!business) throw new NotFoundException('Business not found');

    const parsed: ParsedMapsUrl = input.url?.trim() ? parseMapsUrl(input.url.trim()) : { kind: 'no_url' };
    const term = input.term?.trim() || [business.category, business.city].filter(Boolean).join(' ').trim() || '';
    const name =
      input.name?.trim() || parsed.name || business.gbpAccountName || business.name || '';
    const area = input.area?.trim() || (await this.getBusinessCity(tenantId, businessId)) || null;
    const center =
      parsed.center ??
      (business.latitude != null && business.longitude != null
        ? { latitude: business.latitude, longitude: business.longitude }
        : null);
    const depth = Math.min(50, input.depth ?? 20);

    const base: Omit<GbpRankResult, 'status' | 'message'> = {
      term,
      placeName: name || null,
      center,
      area,
      position: null,
      provider: null,
      depth,
      checkedAt: checkedAt.toISOString(),
      keywordId: null,
      snapshotId: null,
    };

    if (!term) {
      return { ...base, status: 'NEEDS_DETAILS', message: 'No search term available. Tell us what your customers search — or add a category/city to your business profile.' };
    }
    if (!name) {
      return { ...base, status: 'NEEDS_DETAILS', message: 'No business name available to match inside the live results. Add your business name (the one shown on Google) or pass it in the check.' };
    }
    if (!center && !area) {
      return {
        ...base,
        status: 'UNRESOLVED_LOCATION',
        message: 'No location available. Share your Google Maps place link (it carries the coordinates), or add a city to your business profile so the check can be centred.',
      };
    }

    // B6 — daily API-call quota gate before provider spend.
    const quota = await this.usage.checkQuota(tenantId, 'API_CALL');
    if (!quota.allowed) {
      throw new BadRequestException(quota.reason);
    }

    const provider = this.resolveLocalProvider();
    if (!provider) {
      return {
        ...base,
        status: 'PROVIDER_UNAVAILABLE',
        message: 'No live local rank source is configured in this environment, so we cannot observe a real position — and we will not invent one. Connect a licensed rank provider (SERPER_API_KEY preferred) and this check will return a genuine number.',
      };
    }

    // Tie the observation to a real tracked keyword (auto-upsert by term,
    // same pattern as LocalRankService), so the snapshot + dashboard follow
    // the existing rank-tracking data model.
    const keyword = await this.prisma.client.keyword.upsert({
      where: { tenantId_businessId_term: { tenantId, businessId, term } },
      update: center ? { latitude: center.latitude, longitude: center.longitude } : {},
      create: {
        tenantId,
        businessId,
        term,
        isTracked: true,
        ...(center ? { latitude: center.latitude, longitude: center.longitude } : {}),
      },
    });

    let observed: { position: number | null; notFound: boolean; provider: string };
    try {
      const point = center ?? { latitude: 0, longitude: 0 };
      observed = await provider.checkAt(term, point, { targetName: name, depth, area: area ?? undefined });
    } catch (e: any) {
      return {
        ...base,
        status: 'PROVIDER_ERROR',
        provider: provider.name,
        keywordId: keyword.id,
        message: e?.message || 'The rank provider failed this check — no position is available for this run.',
      };
    }

    // Persist an honest snapshot + keyword sync state (same semantics as the
    // national path: NOT_FOUND is a genuine observation, not an error).
    const status = observed.position != null ? 'OBSERVED' : 'NOT_FOUND';
    const snapshot = await this.prisma.client.rankingSnapshot.create({
      data: {
        tenantId,
        businessId,
        keywordId: keyword.id,
        provider: observed.provider,
        status,
        position: observed.position,
        notFound: observed.notFound,
        url: null,
        checkDepth: depth,
        latitude: center?.latitude ?? null,
        longitude: center?.longitude ?? null,
        metadata: { source: 'check_gbp', targetName: name, area } ,
        checkedAt: new Date(base.checkedAt),
      },
    });

    const prevPosition = status === 'OBSERVED' ? keyword.position : null;
    const change = status === 'OBSERVED' && prevPosition != null && observed.position != null ? prevPosition - observed.position : null;
    await this.prisma.client.keyword.update({
      where: { id: keyword.id },
      data: {
        lastSyncStatus: status === 'OBSERVED' ? 'SUCCESS' : 'NOT_FOUND',
        lastSyncError: null,
        lastCheckedAt: new Date(base.checkedAt),
        ...(status === 'OBSERVED' ? { position: observed.position, previousPosition: prevPosition, change } : {}),
      },
    });

    this.usage
      .record('RANK_CHECK', tenantId, {
        businessId,
        resourceId: keyword.id,
        amount: 1,
        metadata: { status, provider: observed.provider, source: 'check_gbp' },
      })
      .catch(() => undefined);

    return {
      ...base,
      status,
      position: observed.position,
      provider: observed.provider,
      keywordId: keyword.id,
      snapshotId: snapshot.id,
      message:
        status === 'OBSERVED'
          ? `We found "${name}" at position #${observed.position} for "${term}" (top ${depth} local results observed just now).`
          : `"${name}" was not in the top ${depth} local results for "${term}" — that itself is the observation, and it tells us where to work.`,
    };
  }

  async getProviderStatus() {
    const dfseoConfigured = this.dfseo.isConfigured();
    const serperConfigured = this.serper.isConfigured();
    const local = serperConfigured ? this.serperLocal : this.dfseoLocal;
    const localConfigured = local.isConfigured();
    return {
      active: {
        provider: serperConfigured ? this.serper.name : this.dfseo.name,
        note: serperConfigured
          ? 'Serper.dev is the active rank source (SERPER_API_KEY set). A check reports its own honest status — observed / not found / provider error — and no rank is fabricated.'
          : dfseoConfigured
            ? 'DataForSEO is the active rank source. "Configured" only means credentials exist — it does NOT prove the account is authorized for the SERP module (last sync returned HTTP 404 Not Authorized). No rank data is produced until a successful sync.'
            : 'No rank provider is configured. Set SERPER_API_KEY (preferred) or DATAFORSEO_LOGIN/DATAFORSEO_PASSWORD to enable live rank checks.',
      },
      dataforseo: {
        configured: dfseoConfigured,
        // "configured" only means credentials exist — it does NOT prove the
        // account is authorized for the SERP module (404 in probe).
        authorized: false,
        note: dfseoConfigured
          ? 'Credentials present. Entitlement for the Google Keyword SERP module has not been confirmed live (last sync returned HTTP 404 Not Found). No rank data is produced until a successful sync.'
          : 'Provider Not Configured — DataForSEO login/password are missing.',
      },
      serper: {
        configured: serperConfigured,
        note: serperConfigured
          ? 'Serper.dev API key is set. Pay-per-query billing applies; a check reports its own honest status (401/403/429 map to a named provider error).'
          : 'Provider Not Configured — SERPER_API_KEY is missing. Get a key at serper.dev (free credit on signup) to use it as the active rank source.',
      },
      geoGrid: {
        available: localConfigured,
        provider: local.name,
        note: localConfigured
          ? `Licensed location-aware provider "${local.name}" is configured for geo-grid tracking. Live credit/entitlement is unconfirmed — a failed call reports ERROR, never a rank.`
          : 'No location-aware rank provider is configured. Set SERPER_API_KEY (preferred) or DATAFORSEO_LOGIN / DATAFORSEO_PASSWORD to enable geo-grid heatmaps. The non-compliant browser scraper stays off by default.',
      },
    };
  }

  /** Tenant-scoped keyword lookup for geo-grid / rank endpoints. */
  async getKeywordForGeoGrid(tenantId: string, businessId: string, keywordId?: string) {
    return this.prisma.client.keyword.findFirst({ where: { id: keywordId, tenantId, businessId } });
  }

  /**
   * The business's city label — the location-aware provider (Serper places)
   * centres on a named area embedded in the query, not on raw coordinates,
   * so callers pass this through as `area`. Falls back to state when no
   * city is recorded.
   */
  async getBusinessCity(tenantId: string, businessId: string): Promise<string | null> {
    const b = await this.prisma.client.business.findFirst({
      where: { id: businessId, tenantId },
      select: { city: true, state: true, serviceArea: true },
    });
    return b?.city ?? b?.serviceArea ?? b?.state ?? null;
  }
}
