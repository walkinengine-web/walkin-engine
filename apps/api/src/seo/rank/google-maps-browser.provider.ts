import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { LocationAwareSerpProvider } from '../../gbpaudit/geo-grid.service';
import { BrowserPool } from './browser-pool';

/**
 * Browser-based local (Google Maps) rank provider.
 *
 * This is the ONLY rank source in this app that returns REAL local-search
 * positions today: the Google Maps API keys are not authorized for
 * local/Places lookups and the DataForSEO account is not entitled for its
 * local/maps modules. So we drive the user's installed Chrome/Edge with
 * playwright-core, open a real Google Maps search, read the live organic
 * result list, and match the tracked business inside it.
 *
 * Honesty rules (identical to the rest of the rank stack):
 *  - position is the business's 1-based index in the organic result list
 *    (sponsored/ad slots are excluded and never counted).
 *  - not found within the checked depth  → status NOT_FOUND, position null
 *    (never 0 or 101).
 *  - browser missing / Google blocked us (CAPTCHA, "unusual traffic") /
 *    timeout → status API_ERROR with a precise reason. We never invent a rank.
 *  - Every result row is a real place observed on Google Maps at request time.
 */

export interface MapsRankItem {
  /** 1-based position in the organic list. */
  rank: number;
  name: string;
  rating: number | null;
  reviewCount: number | null;
  url: string;
}

export interface BrowserLocalRankResult {
  provider: string;
  status: 'OBSERVED' | 'NOT_FOUND' | 'API_ERROR';
  position: number | null;
  notFound: boolean;
  /** The live organic results actually observed (sponsored excluded). */
  results: MapsRankItem[];
  matchedName: string | null;
  matchedUrl: string | null;
  searchQuery: string;
  center: { latitude: number; longitude: number } | null;
  checkDepth: number;
  error?: string;
  requestedAt: Date;
}

export interface BrowserRankOptions {
  /** Names to match against the result list (business name, GBP place title, …). */
  targetNames?: string[];
  /** Websites whose host may appear in a result's Maps place URL. */
  targetUrls?: string[];
  center?: { latitude: number; longitude: number };
  depth?: number;
  locale?: string;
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

@Injectable()
export class GoogleMapsBrowserProvider implements LocationAwareSerpProvider {
  readonly name = 'google_maps_browser';
  private readonly logger = new Logger(GoogleMapsBrowserProvider.name);

  constructor(
    private readonly pool: BrowserPool,
    private readonly config: ConfigService,
  ) {}

  /**
   * Browser-based Maps scraping is DISABLED by default (compliance: scraping
   * Google Maps is unauthorized — use a licensed rank provider). It is
   * opt-in only via LOCAL_RANK_BROWSER_OPT_IN=true, which must also supply a
   * valid executable path.
   */
  isConfigured(): boolean {
    return this.pool.isConfigured() && this.config.get('LOCAL_RANK_BROWSER_OPT_IN') === 'true';
  }

  get executablePath(): string | null {
    return this.pool.executablePath;
  }

  /** Location-aware check (LocationAwareSerpProvider) — used by the geo grid. */
  async checkAt(
    keyword: string,
    point: { latitude: number; longitude: number },
    opts: { targetUrl?: string; depth?: number; targetName?: string } = {},
  ) {
    const targetNames = opts.targetName ? [opts.targetName] : [];
    const targetUrls = opts.targetUrl && !opts.targetName ? [opts.targetUrl] : [];
    const r = await this.checkLocalRank(keyword, {
      center: point,
      depth: opts.depth,
      targetNames,
      targetUrls,
    });
    return {
      position: r.position,
      notFound: r.status === 'NOT_FOUND' || r.position === null,
      provider: this.name,
      error: r.error,
    };
  }

  /**
   * Open a real Google Maps search for `keyword`, observe the live organic
   * result list, and report where any of `targetNames`/`targetUrls` sits.
   */
  async checkLocalRank(keyword: string, options: BrowserRankOptions = {}): Promise<BrowserLocalRankResult> {
    const requestedAt = new Date();
    if (!this.isConfigured()) {
      return {
        provider: this.name,
        status: 'API_ERROR',
        position: null,
        notFound: false,
        results: [],
        matchedName: null,
        matchedUrl: null,
        searchQuery: keyword,
        center: options.center ?? null,
        checkDepth: 0,
        error:
          'Rank data unavailable: browser-based Google Maps checks are disabled by default (unauthorized scraping — compliance). Use a licensed rank provider (DataForSEO local, Semrush, Moz) for geo-grid rank tracking. Opt-in for dev only via LOCAL_RANK_BROWSER_OPT_IN=true + LOCAL_RANK_BROWSER_EXECUTABLE.',
        requestedAt,
      };
    }

    const depth = Math.max(1, Math.min(options.depth ?? parseInt(this.config.get('LOCAL_RANK_MAX_RESULTS', '20'), 10), 50));
    const c = options.center;
    const base = `https://www.google.com/maps/search/${encodeURIComponent(keyword)}`;
    const url = c ? `${base}/${c.latitude},${c.longitude},14z` : base;

    let context;
    let pageHandle;
    try {
      context = await this.pool.newContext({ locale: options.locale });
      pageHandle = await context.newPage();

      await pageHandle.goto(url, { waitUntil: 'domcontentloaded', timeout: this.pool.timeout });

      // Some regions show a cookie-consent page before Maps renders.
      try {
        const consent = pageHandle.locator('button:has-text("Accept all")').first();
        if (await consent.isVisible({ timeout: 2500 })) await consent.click();
      } catch {
        /* no consent wall */
      }

      // Wait for the results feed.
      await pageHandle.waitForSelector('a[href*="/maps/place/"]', { timeout: 25000 }).catch(() => {});
      await pageHandle.waitForTimeout(3000);

      // Scroll the results panel to load more organic results (depth > first batch).
      const panel = pageHandle.locator('[role="main"]').first();
      const box = await panel.boundingBox().catch(() => null);
      const maxPasses = Math.max(1, Math.ceil(depth / 8));
      for (let pass = 0; pass < maxPasses; pass++) {
        const count = await pageHandle
          .locator('[role="article"] a[href*="/maps/place/"]')
          .count()
          .catch(() => 0);
        if (count >= depth) break;
        if (box) await pageHandle.mouse.move(box.x + 150, box.y + 250).catch(() => {});
        await pageHandle.mouse.wheel(0, 1500);
        await pageHandle.waitForTimeout(2000);
      }

      // Runs in the browser page context; kept loosely typed because the app
      // tsconfig has no DOM lib (the callback executes in the page, not Node).
      const raw = (await pageHandle.evaluate(() => {
        const doc = (globalThis as any).document;
        const anchors = Array.from(doc.querySelectorAll('[role="article"] a[href*="/maps/place/"]'));
        const seen = new Set();
        const items: Array<{ name: string; rating: number | null; reviewCount: number | null; url: string; sponsored: boolean }> = [];
        for (const a of anchors as any[]) {
          const art = (a.closest('[role="article"]') || a) as any;
          const name = ((a.getAttribute('aria-label') || '').trim() as string);
          if (!name || seen.has(name)) continue;
          seen.add(name);
          const text = art.textContent || '';
          const m = text.match(/(\d(?:\.\d)?)\s*\(([\d,]+)\)/);
          items.push({
            name,
            rating: m ? Number(m[1]) : null,
            reviewCount: m ? Number(m[2].replace(/,/g, '')) : null,
            url: a.getAttribute('href') || '',
            sponsored: /\bSponsored\b|\bAd\b/.test(
              ((art.querySelector('[class*="a2Krd"], [data-attr="ad"]') || {}) as any).textContent || '',
            ),
          });
        }
        const bodyText = (((doc.body && doc.body.innerText) || '') as string).slice(0, 3000);
        const blocked = /unusual traffic|reCAPTCHA|sorry\.|enable cookies/i.test(bodyText);
        return { items, blocked };
      })) as { items: Array<{ name: string; rating: number | null; reviewCount: number | null; url: string; sponsored: boolean }>; blocked: boolean };

      if (raw.blocked || !raw.items.length) {
        const reason = raw.blocked
          ? 'Google blocked the automated search (CAPTCHA / "unusual traffic" page). No rank data available this time — retry later.'
          : 'Google Maps returned no place results for this query. No rank data available.';
        await context.close().catch(() => {});
        return {
          provider: this.name,
          status: 'API_ERROR',
          position: null,
          notFound: false,
          results: [],
          matchedName: null,
          matchedUrl: null,
          searchQuery: keyword,
          center: c ?? null,
          checkDepth: 0,
          error: reason,
          requestedAt,
        };
      }

      // Organic ranks: sponsored slots do not count as positions.
      let organic = 0;
      const results: MapsRankItem[] = [];
      for (const it of raw.items) {
        if (it.sponsored) continue;
        organic++;
        results.push({ rank: organic, name: it.name, rating: it.rating, reviewCount: it.reviewCount, url: it.url });
        if (results.length >= depth) break;
      }

      const targetNames = (options.targetNames || []).map(norm).filter((t) => t.length >= 3);
      const targetHosts = (options.targetUrls || []).map(hostOf).filter((h) => Boolean(h));

      let matched: MapsRankItem | null = null;
      for (const it of results) {
        const name = norm(it.name);
        const hostHit = targetHosts.some((h) => h && it.url.toLowerCase().includes(h));
        if (targetNames.some((t) => name.includes(t)) || hostHit) {
          matched = it;
          break;
        }
      }

      await context.close().catch(() => {});

      if (matched) {
        this.logger.log(`Local rank "${keyword}": target found at #${matched.rank} (${matched.name})`);
        return {
          provider: this.name,
          status: 'OBSERVED',
          position: matched.rank,
          notFound: false,
          results,
          matchedName: matched.name,
          matchedUrl: matched.url,
          searchQuery: keyword,
          center: c ?? null,
          checkDepth: results.length,
          requestedAt,
        };
      }

      this.logger.log(`Local rank "${keyword}": target NOT found in top ${results.length}`);
      return {
        provider: this.name,
        status: 'NOT_FOUND',
        position: null,
        notFound: true,
        results,
        matchedName: null,
        matchedUrl: null,
        searchQuery: keyword,
        center: c ?? null,
        checkDepth: results.length,
        requestedAt,
      };
    } catch (err: any) {
      await context?.close().catch(() => {});
      this.logger.error(`Local rank "${keyword}" failed: ${err?.message}`);
      return {
        provider: this.name,
        status: 'API_ERROR',
        position: null,
        notFound: false,
        results: [],
        matchedName: null,
        matchedUrl: null,
        searchQuery: keyword,
        center: c ?? null,
        checkDepth: 0,
        error: `Local rank check failed — ${err?.message ?? err} (browser/Maps error, no rank data available).`,
        requestedAt,
      };
    }
  }
}
