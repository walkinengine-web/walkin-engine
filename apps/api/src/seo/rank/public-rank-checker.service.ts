import { Injectable } from '@nestjs/common';
import { DataForSeoLocalProvider } from './dataforseo-local.provider';
import { SerperLocalProvider } from './serper-local.provider';
import { GoogleMapsBrowserProvider, MapsRankItem } from './google-maps-browser.provider';
import type { LocationAwareSerpProvider } from '../../gbpaudit/geo-grid.service';
import { parseMapsUrl, ParsedMapsUrl } from './maps-url.parser';

export type PublicRankStatus =
  | 'OBSERVED'
  | 'NOT_FOUND'
  | 'PROVIDER_ERROR'
  | 'PROVIDER_UNAVAILABLE'
  | 'NEEDS_DETAILS'
  | 'UNRESOLVED_LOCATION';

export interface PublicRankResult {
  status: PublicRankStatus;
  term: string;
  placeName: string | null;
  center: { latitude: number; longitude: number } | null;
  position: number | null;
  topResults: MapsRankItem[];
  provider: string | null;
  depth: number;
  message: string;
  checkedAt: string;
}

/**
 * Public "Check my Google local rank" — no account, no tenant. The visitor
 * pastes a Google Maps / GBP link + a search term; we observe where their
 * place lands in the live local results.
 *
 * Honesty contract (same as the licensed rank stack): a position is returned
 * ONLY from a genuine provider observation. Every other outcome — missing
 * details, an unresolvable link, an unauthorized/unavailable provider — is
 * reported as its own named status. We never invent a rank.
 */
@Injectable()
export class PublicRankCheckerService {
  constructor(
    private readonly dfseoLocal: DataForSeoLocalProvider,
    private readonly serperLocal: SerperLocalProvider,
    private readonly mapsProvider: GoogleMapsBrowserProvider,
  ) {}

  /** The licensed location-aware provider to use for a check: Serper first, then DataForSEO. */
  private licensed(): { provider: LocationAwareSerpProvider; configured: boolean } {
    if (this.serperLocal.isConfigured()) return { provider: this.serperLocal, configured: true };
    if (this.dfseoLocal.isConfigured()) return { provider: this.dfseoLocal, configured: true };
    return { provider: this.serperLocal, configured: false };
  }

  /** Delegates to the shared pure parser so the public funnel and the tenant
   *  check-gbp endpoint extract identical data from a pasted Maps/GBP link. */
  parseMapsUrl(raw: string) {
    return parseMapsUrl(raw);
  }

  async check(input: { url?: string; name?: string; term?: string; depth?: number; area?: string }): Promise<PublicRankResult> {
    const checkedAt = new Date().toISOString();
    const parsed: ParsedMapsUrl = input.url ? this.parseMapsUrl(input.url) : { kind: 'no_url' };
    const term = input.term?.trim() || '';
    const name = input.name?.trim() || parsed.name;
    const center = parsed.center ?? null;
    const area = input.area?.trim() || null;
    const depth = Math.max(5, Math.min(50, input.depth ?? 20));

    const base: Omit<PublicRankResult, 'status' | 'message'> = {
      term,
      placeName: name || null,
      center,
      position: null,
      topResults: [],
      provider: null,
      depth,
      checkedAt,
    };

    if (!term) {
      return {
        ...base,
        status: 'NEEDS_DETAILS',
        message: 'Tell us what customers search — for example "pet shop near me" or "salon in Andheri" — and we will look for your place in those live local results.',
      };
    }
    if (!center && !area) {
      return {
        ...base,
        status: 'UNRESOLVED_LOCATION',
        message:
          parsed.kind === 'short_link' || parsed.kind === 'cid_link' || parsed.kind === 'invalid_url' || parsed.kind === 'unsupported_host'
            ? 'We could not read your location from that link. Please share the Google Maps place link (google.com/maps/place/…) — copy it from the address bar on your phone or desktop. Short links and profile links do not carry coordinates.'
            : 'No location available. A Google Maps place link (google.com/maps/place/…) carries the coordinates we search from — share that link, or provide one that does.',
      };
    }
    if (!name) {
      return {
        ...base,
        status: 'NEEDS_DETAILS',
        message: 'Add your business name (the one shown on Google) so we can match it inside the live result list. Without it we cannot tell which result is you.',
      };
    }

    // Licensed provider first (Serper local pack, else DataForSEO local/maps) — the compliant source.
    const licensed = this.licensed();
    if (licensed.configured) {
      try {
        // Centerless-but-area checks (e.g. a public "salon in Andheri" with no
        // Maps link): the Serper places provider centres on the named area
        // embedded in the query, so a zero point is harmless when `area` is set.
        const point = center ?? { latitude: 0, longitude: 0 };
        const r = await licensed.provider.checkAt(term, point, { targetName: name, depth, area });
        const found = r.position != null;
        return {
          ...base,
          status: found ? 'OBSERVED' : 'NOT_FOUND',
          position: found ? (r.position as number) : null,
          provider: r.provider,
          message: found
            ? `We found “${name}” at position #${r.position} for “${term}” (top ${depth} local results observed just now).`
            : `“${name}” was not in the top ${depth} local results for “${term}” — that itself is the observation, and it tells us where to work.`,
        };
      } catch (e: any) {
        return {
          ...base,
          status: 'PROVIDER_ERROR',
          provider: licensed.provider.name,
          message: e?.message || 'The rank provider failed this check — no position is available for this run. Try again shortly.',
        };
      }
    }

    // Dev-only browser observation (compliance: disabled unless explicitly opted in).
    if (this.mapsProvider.isConfigured()) {
      const r = await this.mapsProvider.checkLocalRank(term, { center, depth, targetNames: [name] });
      const status: PublicRankStatus = r.status === 'OBSERVED' ? 'OBSERVED' : r.status === 'NOT_FOUND' ? 'NOT_FOUND' : 'PROVIDER_ERROR';
      return {
        ...base,
        status,
        position: r.position,
        provider: r.provider,
        topResults: r.results.slice(0, 10),
        message:
          status === 'OBSERVED'
            ? `We found “${name}” at position #${r.position} for “${term}”.`
            : status === 'NOT_FOUND'
              ? `“${name}” was not observed in the top ${r.checkDepth} results for “${term}”.`
              : r.error || 'The live rank source failed this check — no position is available for this run. Try again shortly.',
      };
    }

    return {
      ...base,
      status: 'PROVIDER_UNAVAILABLE',
      provider: 'none',
      message:
        'A live rank source is not configured in this environment, so we cannot observe a real position — and we will not invent one. Connect a licensed rank provider (or contact us) and this check will return a genuine number.',
    };
  }

  /** What rank source, if any, can actually answer checks right now. */
  providerStatus() {
    const licensed = this.licensed();
    const br = this.mapsProvider.isConfigured();
    return {
      licensedProvider: licensed.configured ? licensed.provider.name : null,
      licensedNote: licensed.configured
        ? `Licensed local rank source "${licensed.provider.name}" is configured. "Configured" does not prove live credit/entitlement — a check reports its own honest status (observed / not found / provider error).`
        : 'No licensed rank provider is configured. Checks return an honest PROVIDER_UNAVAILABLE instead of a made-up position. Set SERPER_API_KEY (preferred) or DATAFORSEO_LOGIN/DATAFORSEO_PASSWORD to enable one.',
      browserProvider: br ? this.mapsProvider.name : null,
      browserNote: br
        ? 'Dev-only browser observation enabled.'
        : 'Browser-based Google Maps checks are disabled by default (compliance — no unauthorized scraping).',
    };
  }
}
