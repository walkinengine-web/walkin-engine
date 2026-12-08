import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import type { LocationAwareSerpProvider } from '../../gbpaudit/geo-grid.service';

/**
 * Licensed, location-aware rank provider for geo-grid heatmaps (DataForSEO
 * Google local-pack / maps module).
 *
 * WHY THIS EXISTS: the geo-grid service needs a provider that accepts a
 * lat/long and returns a *local* result list. The only other candidate in the
 * tree is the browser-based Google Maps scraper, which is disabled by default
 * (compliance: unauthorized scraping). This is the licensed, policy-compliant
 * path: it calls DataForSEO's location-aware SERP endpoint with the SAME
 * credentials the country-level `DataForSeoProvider` already uses, so there is
 * no new secret to manage — only a new endpoint.
 *
 * HONESTY RULES (identical to the rest of the rank stack, no fabricated ranks):
 *   - position is the target's 1-based index in the *observed* local list.
 *   - not found within the checked depth → NOT_FOUND (position null, notFound true).
 *   - 401 → the account is not authorized for the local/maps module → API_ERROR with a
 *     precise "Provider Not Authorized" note (this was the observed probe result).
 *   - 404 → module not on this account tier → API_ERROR "Provider Not Found".
 *   - timeout / transport error → API_ERROR "Last Sync Failed".
 *   - NEVER invent a position. Every non-observed outcome carries position=null.
 *
 * The call shape below is the documented DfS local endpoint; it is gated on
 * the same DATAFORSEO_LOGIN/PASSWORD and is not asserted live-verified on this
 * account tier (the last live sync returned 401 Not Authorized), so the
 * success path only ever fires on a genuine 2xx response.
 */
@Injectable()
export class DataForSeoLocalProvider implements LocationAwareSerpProvider {
  readonly name = 'dataforseo_local';
  private readonly logger = new Logger(DataForSeoLocalProvider.name);
  private readonly login: string;
  private readonly password: string;

  constructor(private readonly config: ConfigService) {
    this.login = this.config.get('DATAFORSEO_LOGIN', '');
    this.password = this.config.get('DATAFORSEO_PASSWORD', '');
  }

  /** Credentials present = configured. Does NOT prove module entitlement (401 possible). */
  isConfigured(): boolean {
    return Boolean(this.login && this.password);
  }

  /**
   * Location-aware check used by the geo grid: find the target's position in
   * the local result list observed at `point`.
   *
   * Returns a resolved result ONLY for genuine "observed" outcomes (target
   * found → position; searched & not found → position null, notFound true).
   * Every API/transport/authorization failure THROWS, so the caller marks the
   * cell ERROR — never a contradictory "observed-but-errored" cell, never a
   * fabricated position.
   */
  async checkAt(
    keyword: string,
    point: { latitude: number; longitude: number },
    opts: { targetUrl?: string; depth?: number; targetName?: string } = {},
  ): Promise<{ position: number | null; notFound: boolean; provider: string }> {
    const depth = opts.depth ?? 20;

    if (!this.isConfigured()) {
      throw new Error('Provider Not Configured — DataForSEO credentials are missing. No local rank data available.');
    }

    const params: Record<string, string> = {
      device: 'desktop',
      language_code: 'en',
      country_name: 'IN',
      latitude: String(point.latitude),
      longitude: String(point.longitude),
      depth: String(depth),
    };

    const url = `https://api.dataforseo.com/v3/serp/google/maps/advanced/${encodeURIComponent(keyword)}?${new URLSearchParams(params).toString()}`;
    const response = await axios.post(url, [{}], {
      auth: { username: this.login, password: this.password },
      headers: { 'Content-Type': 'application/json' },
      timeout: 30000,
    }).catch((error: any) => {
      const httpStatus = error?.response?.status;
      let msg: string;
      if (httpStatus === 401) {
        msg = 'Provider Not Authorized (HTTP 401) — the DataForSEO account lacks entitlement for the Google local/maps module. Enable it in the DfS dashboard, then re-run.';
      } else if (httpStatus === 404) {
        msg = 'Provider Not Found (HTTP 404) — this DfS local/maps module is not available on the current account tier. No local rank data available.';
      } else if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
        msg = 'Last Sync Failed — request timed out contacting DataForSEO.';
      } else {
        msg = `Last Sync Failed — ${error?.message ?? error}`;
      }
      this.logger.error(`DataForSEO local rank check for "${keyword}": ${msg}`);
      throw new Error(msg);
    });

    const item = response.data?.items?.[0];
    const status = item?.status_code ?? 0;

    if (status !== 200 && status !== 204) {
      const detail = item?.status_message ? ` — ${item.status_message}` : '';
      throw new Error(`Provider Not Authorized${detail} (DfS item status ${status}). No local rank data available.`);
    }

    const items = item?.result?.items ?? [];
    const match = this.findMatch(items, opts.targetName, opts.targetUrl);
    if (match != null) {
      return { position: match, notFound: false, provider: this.name };
    }
    // Searched within `depth`; target not present in the observed local list.
    return { position: null, notFound: true, provider: this.name };
  }

  /** Match the target by name or website host within the observed local list. */
  private findMatch(items: any[], targetName?: string, targetUrl?: string): number | null {
    const nameNorm = targetName && norm(targetName).length >= 3 ? norm(targetName) : null;
    const hostNorm = targetUrl ? hostOf(targetUrl) : null;
    let organic = 0;
    for (const it of items) {
      // Skip sponsored slots; they do not count as positions.
      if (it.item_type && it.item_type !== 'organic' && it.item_type !== 'maps') continue;
      organic++;
      const nameHit = nameNorm ? (norm(it.name || '') ? norm(it.name).includes(nameNorm) : false) : false;
      const hostHit = hostNorm ? (it.website || it.url || '').toLowerCase().includes(hostNorm) : false;
      if (nameHit || hostHit) return it.rank_absolute ?? it.rank ?? organic;
    }
    return null;
  }
}

function norm(s: string): string {
  return (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function hostOf(url: string): string | null {
  try {
    const h = new URL(url.startsWith('http') ? url : `https://${url}`).hostname;
    return h.replace(/^www\./i, '').toLowerCase() || null;
  } catch {
    return null;
  }
}
