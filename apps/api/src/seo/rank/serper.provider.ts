import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { BaseRankProvider, RankCheckResult } from './rank-provider.interface';

/**
 * Rank checks against Serper.dev's Google Search API (POST https://google.serper.dev/search).
 *
 * Serper returns the LIVE Google SERP for a query in a few seconds: a real
 * `organic[]` list (each item with a 1-based `position`) plus the `local_pack`
 * (Google Maps knowledge panel) items. We observe where `targetUrl` actually
 * lands in those lists — the same honesty contract as the DataForSEO provider,
 * never a fabricated rank:
 *
 *   - 401  → invalid/missing API key → API_ERROR "Provider Not Authorized".
 *   - 403  → account blocked / no credit for the requested depth → API_ERROR.
 *   - 429  → rate limited / credits exhausted → API_ERROR "Last Sync Failed (rate limit)".
 *   - 2xx with no organic/local-pack item matching targetUrl → NOT_FOUND.
 *   - timeout / transport error → API_ERROR.
 *
 * Billing is per-query pay-as-you-go, so `num` (depth) is clamped to a sane
 * default (20) — each extra row costs a few cents.
 */
@Injectable()
export class SerperProvider extends BaseRankProvider {
  readonly name = 'serper';
  private readonly apiKey: string;
  private readonly endpoint = 'https://google.serper.dev/search';

  constructor(private readonly configService: ConfigService) {
    super();
    this.apiKey = (this.configService.get('SERPER_API_KEY', '') || '').trim();
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  async checkRank(keyword: string, options: { country: string; device: string; targetUrl?: string; depth?: number }): Promise<RankCheckResult> {
    const requestedAt = new Date();
    if (!this.isConfigured()) {
      return {
        provider: this.name,
        status: 'API_ERROR',
        position: null,
        notFound: false,
        error: 'Provider Not Configured — SERPER_API_KEY is missing. No rank data is available.',
        requestedAt,
      };
    }

    const depth = Math.min(50, options.depth ?? 20);
    try {
      const response = await axios.post(
        this.endpoint,
        {
          q: keyword,
          gl: options.country || 'IN',
          hl: 'en',
          num: depth,
          ...(options.device === 'mobile' ? { mobile: true } : {}),
        },
        {
          headers: { 'X-API-KEY': this.apiKey, 'Content-Type': 'application/json' },
          timeout: 30000,
        },
      );

      const organic: any[] = Array.isArray(response.data?.organic) ? response.data.organic : [];
      const localPack: any[] = Array.isArray(response.data?.local_pack) ? response.data.local_pack : [];

      if (organic.length === 0 && localPack.length === 0 && !response.data) {
        // A 2xx with a genuinely empty body is a transport/account anomaly —
        // never a real "observed nothing" observation.
        return {
          provider: this.name,
          status: 'API_ERROR',
          position: null,
          notFound: false,
          checkDepth: depth,
          error: 'Last Sync Failed — Serper returned an empty response (check SERPER_API_KEY credit balance).',
          requestedAt,
        };
      }

      const target = options.targetUrl;
      if (target) {
        const match = this.findMatch(organic, localPack, urlNormalise(target));
        if (match) {
          return {
            provider: this.name,
            status: 'OBSERVED',
            position: match.position,
            url: match.link,
            notFound: false,
            checkDepth: depth,
            requestedAt,
          };
        }
      }

      // Searched within `depth`; the target (or no target) is not present in
      // the observed SERP → a genuine NOT_FOUND, not an error.
      return {
        provider: this.name,
        status: 'NOT_FOUND',
        position: null,
        notFound: true,
        checkDepth: depth,
        requestedAt,
      };
    } catch (error: any) {
      const httpStatus = error.response?.status;
      let msg: string;
      if (httpStatus === 401) {
        msg = 'Provider Not Authorized (HTTP 401) — the SERPER_API_KEY is missing or invalid.';
      } else if (httpStatus === 403) {
        msg = 'Provider Forbidden (HTTP 403) — the Serper account is blocked or lacks credit/permission for this query.';
      } else if (httpStatus === 429) {
        msg = 'Last Sync Failed (HTTP 429) — Serper rate limit or credit balance exhausted.';
      } else if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
        msg = 'Last Sync Failed — request timed out contacting Serper.';
      } else {
        msg = `Last Sync Failed — ${error.message}`;
      }
      this.logger.error(`Serper rank check for "${keyword}": ${msg}`);
      return {
        provider: this.name,
        status: 'API_ERROR',
        position: null,
        notFound: false,
        checkDepth: depth,
        error: msg,
        requestedAt,
      };
    }
  }

  /** Match the target by website host inside the observed SERP; ad slots never count. */
  private findMatch(organic: any[], localPack: any[], target: string): { position: number; link: string } | null {
    for (const it of [...organic, ...localPack]) {
      if (it.sponsored) continue;
      const link = it.link || it.website || '';
      if (it.position != null && urlNormalise(link) === target) {
        return { position: it.position, link };
      }
    }
    return null;
  }
}

function urlNormalise(url: string): string {
  return (url || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '').toLowerCase();
}
