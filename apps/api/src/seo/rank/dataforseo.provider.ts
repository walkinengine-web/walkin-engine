import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { BaseRankProvider, RankCheckResult } from './rank-provider.interface';

/**
 * Rank checks against DataForSEO's Google Keyword SERP endpoints.
 *
 * Two endpoints are attempted, in order:
 *   1. serp/google/keywords/{keyword}   (live-verified, broad SERP)
 *   2. keywords_data/google/track_search/live (dedicated rank-tracker; requires
 *      a separate "Rank Tracker" module entitlement on the DfS account)
 *
 * Both use HTTP Basic auth (login:password). Honest status handling — no
 * fabricated positions:
 *   - HTTP 401  → the account is not authorized for the module.
 *   - HTTP 404  → module not found on this account tier.
 *   - 2xx with no organic result matching targetUrl → NOT_FOUND (not 0/101).
 *   - timeout / transport error → API_ERROR.
 */
@Injectable()
export class DataForSeoProvider extends BaseRankProvider {
  readonly name = 'dataforseo';
  private readonly login: string;
  private readonly password: string;

  constructor(private readonly configService: ConfigService) {
    super();
    this.login = this.configService.get('DATAFORSEO_LOGIN', '');
    this.password = this.configService.get('DATAFORSEO_PASSWORD', '');
  }

  isConfigured(): boolean {
    return Boolean(this.login && this.password);
  }

  async checkRank(keyword: string, options: { country: string; device: string; targetUrl?: string; depth?: number }): Promise<RankCheckResult> {
    const requestedAt = new Date();
    if (!this.isConfigured()) {
      return {
        provider: this.name,
        status: 'API_ERROR',
        position: null,
        notFound: false,
        error: 'Provider Not Configured — DataForSEO credentials are missing. No rank data is available.',
        requestedAt,
      };
    }

    // Try the dedicated rank-tracker endpoint first (cleaner response shape),
    // then fall back to the broader SERP endpoint.
    const trackResult = await this.checkTrackSearch(keyword, options, requestedAt);
    if (trackResult.status !== 'API_ERROR') return trackResult;
    return this.checkSerpKeywords(keyword, options, requestedAt);
  }

  /**
   * DataForSEO "Rank Tracker" endpoint:
   *   POST https://api.dataforseo.com/v3/keywords_data/google/track_search/live
   *   body: [{ "keyword": "..." }]
   *   auth: Basic (login:password)
   *
   * Returns { items[0].result.items[] } with rank_absolute + search_volume.
   * Requires the "Rank Tracker" module entitlement (often separate from SERP).
   */
  private async checkTrackSearch(
    keyword: string,
    options: { country: string; device: string; targetUrl?: string; depth?: number },
    requestedAt: Date,
  ): Promise<RankCheckResult> {
    const depth = options.depth ?? 20;
    try {
      const response = await axios.post(
        'https://api.dataforseo.com/v3/keywords_data/google/track_search/live',
        [{ keyword, depth }],
        {
          auth: { username: this.login, password: this.password },
          headers: { 'Content-Type': 'application/json' },
          timeout: 30000,
        },
      );

      const item = response.data?.items?.[0];
      const status = item?.status_code ?? 0;

      if (status === 200 || status === 204) {
        const organic = item?.result?.items ?? [];
        const target = options.targetUrl;
        const match = target ? this.findMatch(organic, urlNormalise(target)) : null;

        // Extract searchVolume from the first tracked item.
        const searchVolume = organic[0]?.search_volume ?? null;

        if (match) {
          return {
            provider: this.name,
            status: 'OBSERVED',
            position: match.position,
            url: match.url,
            notFound: false,
            checkDepth: depth,
            searchVolume,
            requestedAt,
          };
        }
        return {
          provider: this.name,
          status: 'NOT_FOUND',
          position: null,
          notFound: true,
          checkDepth: depth,
          searchVolume,
          requestedAt,
        };
      }

      // 401/404 or other non-2xx from DfS — fall through to SERP endpoint.
      return {
        provider: this.name,
        status: 'API_ERROR',
        position: null,
        notFound: false,
        checkDepth: depth,
        error: `Provider Not Authorized (DfS track_search status ${status})`,
        requestedAt,
      };
    } catch (error: any) {
      const httpStatus = error.response?.status;
      // 401/404 on track_search likely means module entitlement missing —
      // fall through to SERP rather than failing hard.
      if (httpStatus === 401 || httpStatus === 404) {
        return {
          provider: this.name,
          status: 'API_ERROR',
          position: null,
          notFound: false,
          checkDepth: depth,
          error: `Provider Not Authorized for track_search (HTTP ${httpStatus}). Falling back to SERP endpoint.`,
          requestedAt,
        };
      }
      if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
        return {
          provider: this.name,
          status: 'API_ERROR',
          position: null,
          notFound: false,
          checkDepth: depth,
          error: 'Last Sync Failed — request timed out contacting DataForSEO.',
          requestedAt,
        };
      }
      return {
        provider: this.name,
        status: 'API_ERROR',
        position: null,
        notFound: false,
        checkDepth: depth,
        error: `Last Sync Failed — ${error.message}`,
        requestedAt,
      };
    }
  }

  /**
   * DataForSEO "SERP organic" endpoint (live-verified):
   *   POST https://api.dataforseo.com/v3/serp/google/keywords/{keyword}
   *   body: [{}]
   */
  private async checkSerpKeywords(
    keyword: string,
    options: { country: string; device: string; targetUrl?: string; depth?: number },
    requestedAt: Date,
  ): Promise<RankCheckResult> {
    const depth = options.depth ?? 20;
    const params: Record<string, string> = {
      device: options.device || 'desktop',
      language_code: 'en',
      country_name: options.country || 'IN',
      depth: String(depth),
    };

    try {
      const url = `https://api.dataforseo.com/v3/serp/google/keywords/${encodeURIComponent(keyword)}?${new URLSearchParams(params).toString()}`;
      const response = await axios.post(
        url,
        [{}],
        {
          auth: { username: this.login, password: this.password },
          headers: { 'Content-Type': 'application/json' },
          timeout: 30000,
        },
      );

      const item = response.data?.items?.[0];
      const status = item?.status_code ?? 0;

      if (status === 200 || status === 204) {
        const organic = item?.result?.items ?? [];
        const target = options.targetUrl;
        const match = target ? this.findMatch(organic, urlNormalise(target)) : null;

        const searchVolume = organic[0]?.search_volume ?? null;

        if (match) {
          return {
            provider: this.name,
            status: 'OBSERVED',
            position: match.position,
            url: match.url,
            notFound: false,
            checkDepth: depth,
            searchVolume,
            requestedAt,
          };
        }
        return {
          provider: this.name,
          status: 'NOT_FOUND',
          position: null,
          notFound: true,
          checkDepth: depth,
          searchVolume,
          requestedAt,
        };
      }

      const detail = item?.status_message ? ` — ${item.status_message}` : '';
      return {
        provider: this.name,
        status: 'API_ERROR',
        position: null,
        notFound: false,
        checkDepth: depth,
        error: `Provider Not Authorized${detail} (DfS item status ${status}). Rank data unavailable.`,
        requestedAt,
      };
    } catch (error: any) {
      const httpStatus = error.response?.status;
      let msg: string;
      if (httpStatus === 401) {
        msg = 'Provider Not Authorized (HTTP 401) — the DataForSEO account lacks entitlement for the Google Keyword SERP module. Enable it in the DfS dashboard, then re-run.';
      } else if (httpStatus === 404) {
        msg = 'Provider Not Found (HTTP 404) — this DfS module is not available on the current account tier. No rank data is available.';
      } else if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
        msg = 'Last Sync Failed — request timed out contacting DataForSEO.';
      } else {
        msg = `Last Sync Failed — ${error.message}`;
      }
      this.logger.error(`DataForSEO rank check for "${keyword}": ${msg}`);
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

  private findMatch(items: Array<{ rank_absolute?: number; url?: string; rank?: number; item_type?: string }>, target: string) {
    for (const it of items) {
      if (it.item_type === 'organic' || it.item_type === undefined) {
        if (urlNormalise(it.url || '') === target) {
          return { position: it.rank_absolute ?? it.rank ?? null, url: it.url };
        }
      }
    }
    return null;
  }
}

function urlNormalise(url: string): string {
  return (url || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '').toLowerCase();
}
