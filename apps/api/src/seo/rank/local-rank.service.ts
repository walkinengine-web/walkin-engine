import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { GoogleMapsBrowserProvider, MapsRankItem } from './google-maps-browser.provider';
import { BrowserPool } from './browser-pool';

export interface LocalRankCheckInput {
  /** Explicit search term. Omit to derive "<category> <city>" from the business. */
  term?: string;
  /** Depth of the organic list to observe (default 20, max 50). */
  depth?: number;
  /** Explicit search center; falls back to keyword → location → business coordinates. */
  center?: { latitude: number; longitude: number };
  /** Extra names to match beyond the business name (e.g. the GBP place title). */
  targetNames?: string[];
  /** Keyword to tie the observation to. Omit to auto-create/find a keyword for the term. */
  keywordId?: string;
}

export interface LocalRankCheckResult {
  businessId: string;
  keywordId: string;
  searchQuery: string;
  center: { latitude: number; longitude: number } | null | undefined;
  status: 'OBSERVED' | 'NOT_FOUND' | 'API_ERROR';
  /** The business's real position in the organic list, or null when not found. */
  position: number | null;
  matchedName: string | null;
  matchedUrl: string | null;
  /** Every real place observed in the live organic list (sponsored excluded). */
  results: MapsRankItem[];
  checkDepth: number;
  checkedAt: string;
  provider: string;
  snapshotId: string;
  error?: string;
}

/**
 * Local (Google Maps) rank checking for a business's Google Business Profile.
 *
 * Produces REAL local-search positions: opens an actual Google Maps search in
 * a headless Chrome/Edge (playwright-core), reads the live organic result
 * list, and reports where the tracked business lands. Every observation is
 * persisted as a RankingSnapshot (provider = 'google_maps_browser') and the
 * keyword's sync state is updated — so health score, keyword visibility, and
 * history all consume genuinely observed data, never a fabricated number.
 */
@Injectable()
export class LocalRankService {
  private readonly logger = new Logger(LocalRankService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mapsProvider: GoogleMapsBrowserProvider,
    private readonly pool: BrowserPool,
  ) {}

  /** Configure whether the local-rank browser source is available. */
  getProviderStatus() {
    const configured = this.mapsProvider.isConfigured();
    return {
      provider: 'google_maps_browser',
      configured,
      executablePath: this.pool.executablePath,
      note: configured
        ? 'Local rank checks run against live Google Maps via the installed browser (opt-in dev mode). Positions are observed, never fabricated; sponsored listings are excluded and not-found-within-depth is reported as NOT_FOUND.'
        : 'Browser-based Google Maps rank checks are disabled by default (compliance: unauthorized scraping). Use a licensed rank provider for geo-grid tracking. Opt-in for dev only: LOCAL_RANK_BROWSER_OPT_IN=true + LOCAL_RANK_BROWSER_EXECUTABLE.',
    };
  }

  /**
   * Check one business's local rank for a search term. The term defaults to
   * "<category> <city>" when not supplied; the center defaults to
   * keyword → primary location → business coordinates so results are
   * location-aware. The observation is tied to a Keyword (upserted by term)
   * and persisted as a real RankingSnapshot.
   */
  async checkLocalRank(
    tenantId: string,
    businessId: string,
    input: LocalRankCheckInput = {},
  ): Promise<LocalRankCheckResult> {
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, tenantId },
      include: { locations: { where: { isPrimary: true }, take: 1 } },
    });
    if (!business) throw new NotFoundException('Business not found');

    // Search center: explicit > primary location > business coords.
    let center = input.center ?? null;
    if (!center && business.locations?.[0]?.latitude != null && business.locations[0].longitude != null) {
      center = { latitude: business.locations[0].latitude, longitude: business.locations[0].longitude };
    }
    if (!center && business.latitude != null && business.longitude != null) {
      center = { latitude: business.latitude, longitude: business.longitude };
    }

    // The term: explicit > "<category> <city>" > business name.
    const term =
      input.term?.trim() ||
      [business.category, business.city, business.state].filter(Boolean).join(' ').trim() ||
      business.name;

    // Tie the observation to a real keyword (auto-create when new).
    let keyword = input.keywordId
      ? await this.prisma.client.keyword.findFirst({ where: { id: input.keywordId, tenantId, businessId } })
      : null;
    if (!keyword) {
      keyword = await this.prisma.client.keyword.upsert({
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
      // Re-read when an explicit keywordId was given but not found.
      if (input.keywordId) throw new NotFoundException('Keyword not found');
    }

    // What we're looking for inside the live result list.
    const targetNames = [business.name, business.gbpAccountName, ...(input.targetNames || [])]
      .filter(Boolean)
      .map((s) => String(s));
    const targetUrls = business.website ? [business.website] : [];

    const observed = await this.mapsProvider.checkLocalRank(term, {
      ...(center ? { center } : {}),
      depth: input.depth,
      targetNames,
      targetUrls,
    });

    const checkedAt = observed.requestedAt;

    // Persist a real snapshot (honest status, real position or null).
    const snapshot = await this.prisma.client.rankingSnapshot.create({
      data: {
        tenantId,
        businessId,
        keywordId: keyword.id,
        provider: observed.provider,
        status: observed.status,
        position: observed.position,
        notFound: observed.notFound,
        url: observed.matchedUrl ?? null,
        checkDepth: observed.checkDepth,
        latitude: center?.latitude ?? null,
        longitude: center?.longitude ?? null,
        // `as any`: Prisma's strict InputJsonValue typing rejects the
        // MapsRankItem[] array (interface without an index signature).
        metadata: {
          source: 'google_maps_browser',
          searchQuery: observed.searchQuery,
          matchedName: observed.matchedName,
          results: observed.results.slice(0, 50),
          ...(observed.error ? { error: observed.error } : {}),
        } as any,
        checkedAt,
      },
    });

    // Update keyword sync state (same honest semantics as the DataForSEO path).
    const prevPosition = observed.status === 'OBSERVED' ? keyword.position : null;
    const change =
      observed.status === 'OBSERVED' && prevPosition != null && observed.position != null
        ? prevPosition - observed.position
        : null;
    await this.prisma.client.keyword.update({
      where: { id: keyword.id },
      data: {
        lastSyncStatus: observed.status === 'OBSERVED' ? 'SUCCESS' : observed.status === 'NOT_FOUND' ? 'NOT_FOUND' : 'ERROR',
        lastSyncError: observed.error ?? null,
        lastCheckedAt: checkedAt,
        ...(observed.status === 'OBSERVED'
          ? { position: observed.position, previousPosition: prevPosition, change }
          : {}),
      },
    });

    this.logger.log(
      `Local rank ${businessId} "${term}": ${observed.status} position=${observed.position} depth=${observed.checkDepth}`,
    );

    return {
      businessId,
      keywordId: keyword.id,
      searchQuery: observed.searchQuery,
      center,
      status: observed.status,
      position: observed.position,
      matchedName: observed.matchedName,
      matchedUrl: observed.matchedUrl,
      results: observed.results,
      checkDepth: observed.checkDepth,
      checkedAt: new Date(checkedAt).toISOString(),
      provider: observed.provider,
      snapshotId: snapshot.id,
      error: observed.error,
    };
  }

  /**
   * Run the local check for every tracked keyword of a business (bounded),
   * each observed independently — one blocked/failed search never stops the
   * rest. Returns honest per-keyword statuses + counts.
   */
  async checkAllTracked(
    tenantId: string,
    businessId: string,
    options: { depth?: number; maxKeywords?: number } = {},
  ) {
    const business = await this.prisma.client.business.findFirst({ where: { id: businessId, tenantId } });
    if (!business) throw new NotFoundException('Business not found');

    const max = options.maxKeywords ?? 8;
    const keywords = await this.prisma.client.keyword.findMany({
      where: { tenantId, businessId, isTracked: true },
      orderBy: { createdAt: 'asc' },
      take: max,
    });

    let observed = 0;
    let notFound = 0;
    let errors = 0;
    const results: LocalRankCheckResult[] = [];

    for (const kw of keywords) {
      const center =
        kw.latitude != null && kw.longitude != null
          ? { latitude: kw.latitude, longitude: kw.longitude }
          : undefined;
      try {
        const r = await this.checkLocalRank(tenantId, businessId, {
          term: kw.term,
          keywordId: kw.id,
          depth: options.depth,
          center,
        });
        if (r.status === 'OBSERVED') observed++;
        else if (r.status === 'NOT_FOUND') notFound++;
        else errors++;
        results.push(r);
      } catch (e: any) {
        errors++;
        results.push({
          businessId,
          keywordId: kw.id,
          searchQuery: kw.term,
          center,
          status: 'API_ERROR',
          position: null,
          matchedName: null,
          matchedUrl: null,
          results: [],
          checkDepth: 0,
          checkedAt: new Date().toISOString(),
          provider: this.mapsProvider.name,
          snapshotId: '',
          error: `Local rank check failed — ${e?.message ?? e}`,
        });
      }
    }

    return { total: keywords.length, observed, notFound, errors, results };
  }
}
