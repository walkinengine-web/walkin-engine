import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import type { LocationAwareSerpProvider } from '../../gbpaudit/geo-grid.service';

/**
 * Licensed, location-aware rank provider for geo-grid heatmaps using
 * Serper.dev's Google local-pack endpoint.
 *
 * WHY THIS EXISTS: the geo-grid service needs a provider that accepts a
 * lat/long and returns a *local* result list. Serper's `local_pack` (the
 * Google Maps knowledge panel) is exactly that: for a query centred on a
 * point it returns the real local listings with a 1-based `position`, so we
 * can observe where the tracked business's listing lands at each grid cell.
 *
 * HONESTY RULES (identical to the rest of the rank stack, no fabricated ranks):
 *   - position is the target's 1-based index in the *observed* local list.
 *   - not found within the checked depth → NOT_FOUND (position null, notFound true).
 *   - 401 → the SERPER_API_KEY is missing/invalid → THROWS "Provider Not Authorized".
 *   - 403 → account blocked / no credit → THROWS "Provider Forbidden".
 *   - 429 → rate limit / credits exhausted → THROWS "Last Sync Failed (rate limit)".
 *   - timeout / transport error → THROWS.
 *   - NEVER invent a position. Every API/transport/authorization failure throws
 *     so the caller marks the cell ERROR — not a contradictory observed-but-errored
 *     cell, and never a fabricated position.
 *
 * The call is gated on SERPER_API_KEY (a single key covers both the organic
 * rank provider and this local one), so there is no new secret to manage.
 */
@Injectable()
export class SerperLocalProvider implements LocationAwareSerpProvider {
  readonly name = 'serper_local';
  private readonly logger = new Logger(SerperLocalProvider.name);
  private readonly apiKey: string;
  private readonly endpoint = 'https://google.serper.dev/search';

  constructor(private readonly config: ConfigService) {
    this.apiKey = (this.config.get('SERPER_API_KEY', '') || '').trim();
  }

  /** Credentials present = configured. Does NOT prove credit balance (402/403 possible). */
  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  /**
   * Location-aware check used by the geo grid: find the target's position in
   * the local (maps) result list observed at `point`.
   *
   * Returns a resolved result ONLY for genuine "observed" outcomes (target
   * found → position; searched & not found → position null, notFound true).
   * Every API/transport/authorization failure THROWS, so the caller marks
   * the cell ERROR — never a fabricated position.
   */
  async checkAt(
    keyword: string,
    point: { latitude: number; longitude: number },
    opts: { targetUrl?: string; depth?: number; targetName?: string; area?: string } = {},
  ): Promise<{ position: number | null; notFound: boolean; provider: string; error?: string }> {
    const depth = Math.min(50, opts.depth ?? 20);

    if (!this.isConfigured()) {
      throw new Error('Provider Not Configured — SERPER_API_KEY is missing. No local rank data available.');
    }

    // Centering strategy (probe-verified): Serper's `location`/`near`
    // coordinate params are unreliable — the SAME request returned listings
    // from US/Canada/Mexico for identical India coordinates. What DOES
    // reliably center the places results is a named area embedded in the
    // query text ("pet grooming in delhi" → Delhi listings). So we append
    // the caller's `area` (the business's city/area label) to the query and
    // omit coordinate params entirely. Without an area the query stays
    // plain and `gl` biases the result set to India.
    const q = opts.area ? `${keyword} in ${opts.area}` : keyword;

    const response = await axios.post(
      this.endpoint,
      {
        q,
        // Places lookups live under type:"places" (the response carries a
        // `places` array). A plain web search returns `local_pack`/`organic`
        // instead, so we must request the places shape explicitly.
        type: 'places',
        gl: 'IN',
        hl: 'en',
        num: depth,
      },
      {
        headers: { 'X-API-KEY': this.apiKey, 'Content-Type': 'application/json' },
        timeout: 30000,
      },
    ).catch((error: any) => {
      const httpStatus = error?.response?.status;
      let msg: string;
      if (httpStatus === 401) {
        msg = 'Provider Not Authorized (HTTP 401) — the SERPER_API_KEY is missing or invalid.';
      } else if (httpStatus === 403) {
        msg = 'Provider Forbidden (HTTP 403) — the Serper account is blocked or lacks credit/permission for this query.';
      } else if (httpStatus === 429) {
        msg = 'Last Sync Failed (HTTP 429) — Serper rate limit or credit balance exhausted.';
      } else if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
        msg = 'Last Sync Failed — request timed out contacting Serper.';
      } else {
        msg = `Last Sync Failed — ${error?.message ?? error}`;
      }
      this.logger.error(`Serper local rank check for "${keyword}": ${msg}`);
      throw new Error(msg);
    });

    // Serper returns the local knowledge panel under `local_pack`; some query
    // shapes surface it under `places` instead. Read whichever is present.
    const items: any[] = Array.isArray(response.data?.local_pack)
      ? response.data.local_pack
      : Array.isArray(response.data?.places)
        ? response.data.places
        : [];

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
    for (const it of items) {
      // Skip sponsored slots; they do not count as positions.
      if (it.sponsored) continue;
      const nameHit = nameNorm ? (norm(it.title || it.name || '') ? norm(it.title || it.name || '').includes(nameNorm) : false) : false;
      const hostHit = hostNorm ? (it.website || it.link || '').toLowerCase().includes(hostNorm) : false;
      if (nameHit || hostHit) return it.position ?? it.rank ?? null;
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
