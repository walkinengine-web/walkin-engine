import { Injectable, Logger } from '@nestjs/common';

/**
 * Live on-page audit of the business's own website.
 *
 * Fetches the homepage (and, when a URL is supplied, that page) over HTTPS and
 * extracts real, verifiable on-page SEO signals:
 *   - title / meta description (presence + length)
 *   - H1 count and text
 *   - canonical, Open Graph / Twitter cards, viewport
 *   - image alt coverage, internal vs external links
 *   - structured data (JSON-LD) and schema.org types
 *   - word count, robots meta, favicon
 *   - page weight and HTTPS
 *
 * Every signal is read straight from the served HTML — nothing is fabricated.
 * If the site cannot be reached, it reports that honestly instead of guessing.
 */
export interface SiteAudit {
  url: string;
  reachable: boolean;
  httpStatus?: number;
  https: boolean;
  loadMs?: number;
  pageWeightKb?: number;
  title?: string;
  titleOk: boolean;
  metaDescription?: string;
  descriptionOk: boolean;
  h1Count: number;
  h1?: string;
  h1Ok: boolean;
  canonical?: string;
  ogTags: string[];
  viewportOk: boolean;
  images: number;
  imagesMissingAlt: number;
  altCoverage: number;
  internalLinks: number;
  externalLinks: number;
  jsonLdBlocks: number;
  schemaTypes: string[];
  wordCount: number;
  robotsMeta?: string;
  faviconOk: boolean;
  score: number;
  scoreBreakdown: { label: string; weight: number; ok: boolean }[];
  recommendations: string[];
  disclaimers: string[];
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const FETCH_TIMEOUT_MS = 15000;

@Injectable()
export class WebsiteAuditService {
  private readonly logger = new Logger(WebsiteAuditService.name);
  private readonly cache = new Map<string, { at: number; value: SiteAudit }>();
  private static readonly TTL_MS = 30 * 60 * 1000;
  /** Bounded LRU — cap on in-memory entries; when full, the least-recently-set entry is evicted. */
  private static readonly MAX_CACHE_ENTRIES = 256;

  /** Audit a specific URL, or (when url is empty) the connected business's website. */
  async auditSite(url: string | undefined, businessWebsite?: string): Promise<SiteAudit> {
    const target = this.normalize(url || businessWebsite);
    if (!target) {
      return this.unavailable('No website URL to audit. Connect a Google Business Profile with a website, or pass a url.', '');
    }

    const cacheKey = target;
    const hit = this.cache.get(cacheKey);
    if (hit && Date.now() - hit.at < WebsiteAuditService.TTL_MS) return hit.value;

    const audit = await this.audit(target);
    this.setCache(cacheKey, audit);
    this.logger.log(`SiteAudit ${target}: reachable=${audit.reachable} score=${audit.score}`);
    return audit;
  }

  /**
   * Bounded LRU write. Map iteration order is recency order, so when the
   * cache is at capacity the first (least-recently-set) key is evicted.
   * Map.set() on an existing key does NOT refresh recency — delete first.
   * TTL-on-read (auditSite) is unchanged: an expired entry is a miss.
   */
  private setCache(key: string, value: SiteAudit): void {
    this.cache.delete(key);
    if (this.cache.size >= WebsiteAuditService.MAX_CACHE_ENTRIES) {
      this.cache.delete(this.cache.keys().next().value);
    }
    this.cache.set(key, { at: Date.now(), value });
  }

  private normalize(u?: string): string | null {
    if (!u) return null;
    let s = u.trim();
    if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
    try {
      return new URL(s).toString();
    } catch {
      return null;
    }
  }

  unavailable(note: string, url: string): SiteAudit {
    return {
      url,
      reachable: false,
      https: false,
      titleOk: false,
      descriptionOk: false,
      h1Count: 0,
      h1Ok: false,
      ogTags: [],
      viewportOk: false,
      images: 0,
      imagesMissingAlt: 0,
      altCoverage: 0,
      internalLinks: 0,
      externalLinks: 0,
      jsonLdBlocks: 0,
      schemaTypes: [],
      wordCount: 0,
      faviconOk: false,
      score: 0,
      scoreBreakdown: [],
      recommendations: [note],
      disclaimers: ['Site could not be reached — the audit reflects that, it does not fabricate results.'],
    };
  }

  private async audit(target: string): Promise<SiteAudit> {
    const started = Date.now();
    let res: Response;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
      res = await fetch(target, {
        redirect: 'follow',
        signal: ctrl.signal,
        headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.9' },
      });
      clearTimeout(timer);
    } catch (e: any) {
      this.logger.warn(`Site fetch failed for ${target}: ${e?.message}`);
      return this.unavailable(`Could not reach ${target} (${e?.message}). Check the URL is live, then re-run the audit.`, target);
    }

    const loadMs = Date.now() - started;
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('html')) {
      return {
        ...this.unavailable(`Site returned HTTP ${res.status} (not a viewable page).`, target),
        httpStatus: res.status,
        https: target.startsWith('https'),
        loadMs,
      };
    }

    const html = await res.text();
    const load2 = Date.now() - started;
    const pageWeightKb = Math.round(Buffer.byteLength(html, 'utf8') / 1024);
    const finalUrl = res.url || target;

    // ── parse signals ────────────────────────────────────────────────────
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? decodeEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : '';
    const titleOk = title.length >= 10 && title.length <= 65;

    const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([\s\S]*?)["']/i) ||
      html.match(/<meta[^>]+content=["']([\s\S]*?)["'][^>]*name=["']description["']/i);
    const metaDescription = descMatch ? decodeEntities(descMatch[1].replace(/\s+/g, ' ').trim()) : undefined;
    const descriptionOk = !!metaDescription && metaDescription.length >= 40 && metaDescription.length <= 160;

    const h1s = [...html.matchAll(/<h1[\s>][\s\S]*?<\/h1>/gi)];
    const h1 = h1s[0] ? decodeEntities(h1s[0][0].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()) : '';
    const h1Ok = h1s.length === 1 && h1.length > 0;

    const canonical = (html.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i) ||
      html.match(/<link[^>]+href=["']([^"']+)["'][^>]*rel=["']canonical["']/i) || [])[1] || undefined;

    const og = new Set<string>();
    for (const m of html.matchAll(/property=["'](og|twitter):([a-z_]+)/gi)) og.add(`${m[1].toLowerCase()}:${m[2]}`);
    const ogTags = [...og];

    const viewportOk = /<meta[^>]+name=["']viewport["']/i.test(html);

    const images = (html.match(/<img\b/gi) || []).length;
    const imgTags = [...html.matchAll(/<img\b[\s\S]*?>/gi)];
    const imagesMissingAlt = imgTags.filter((t) => !/alt=["'][^"']+/i.test(t[0])).length;
    const altCoverage = images ? Math.round(((images - imagesMissingAlt) / images) * 100) : 100;

    const host = new URL(finalUrl).host;
    const hrefs = [...html.matchAll(/<a\b[^>]*href=["']([^"']+)["']/gi)].map((m) => m[1]).filter(Boolean);
    let internalLinks = 0;
    let externalLinks = 0;
    for (const h of hrefs) {
      if (/^mailto:|^tel:|^javascript:|^#|^data:/i.test(h)) continue;
      let host2 = host;
      try {
        host2 = new URL(h.startsWith('http') ? h : `https://${h}`).host;
      } catch {
        host2 = '';
      }
      if (!host2) continue;
      if (host2 === host || host2.endsWith('.' + host)) internalLinks++;
      else externalLinks++;
    }

    const jsonLd = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
    const jsonLdBlocks = jsonLd.length;
    const schemaTypes: string[] = [];
    for (const block of jsonLd) {
      try {
        const parsed = JSON.parse(block[1]);
        const collect = (o: any) => {
          if (!o) return;
          if (Array.isArray(o)) return o.forEach(collect);
          if (typeof o === 'object') {
            if (o['@type']) schemaTypes.push(String(o['@type']));
            if (o['@graph']) collect(o['@graph']);
          }
        };
        collect(parsed);
      } catch {
        /* non-JSON-LD — ignore */
      }
    }
    const bodyText = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
    const wordCount = (bodyText.match(/\b\w+\b/g) || []).length;

    const robotsMatch = html.match(/<meta[^>]+name=["']robots["'][^>]*content=["']([^"']+)["']/i);
    const robotsMeta = robotsMatch ? robotsMatch[1] : undefined;

    const faviconOk = /<link[^>]+rel=["'][^"']*icon[^"']*["']/i.test(html);

    // ── score (0-100, weighted on-page levers) ───────────────────────────
    const scoreBreakdown: SiteAudit['scoreBreakdown'] = [
      { label: 'Title present & 10–65 chars', weight: 15, ok: titleOk },
      { label: 'Meta description 40–160 chars', weight: 15, ok: descriptionOk },
      { label: 'Exactly one H1', weight: 10, ok: h1Ok },
      { label: 'Canonical set', weight: 10, ok: !!canonical },
      { label: 'Open Graph / Twitter tags', weight: 10, ok: ogTags.length >= 2 },
      { label: 'Responsive viewport tag', weight: 5, ok: viewportOk },
      { label: 'Images have alt text', weight: 10, ok: altCoverage >= 80 },
      { label: 'Structured data (JSON-LD)', weight: 10, ok: jsonLdBlocks > 0 },
      { label: 'Served over HTTPS', weight: 10, ok: finalUrl.startsWith('https') },
      { label: 'Favicon declared', weight: 5, ok: faviconOk },
    ];
    const score = scoreBreakdown.reduce((s, f) => s + (f.ok ? f.weight : 0), 0);

    // ── actionable recommendations ───────────────────────────────────────
    const recommendations: string[] = [];
    if (!titleOk) recommendations.push(`Add an SEO title between 10 and 65 characters (current: ${title ? `${title.length} chars` : 'missing'}).`);
    if (!descriptionOk) recommendations.push(`Add a meta description of 40–160 characters${metaDescription ? ` (current: ${metaDescription.length})` : ' (none found)'}.`);
    if (h1s.length === 0) recommendations.push('Add a single, descriptive H1 heading to the page.');
    else if (h1s.length > 1) recommendations.push(`Reduce to one H1 (found ${h1s.length}).`);
    if (!canonical) recommendations.push('Set a canonical URL to avoid duplicate-content signals.');
    if (ogTags.length < 2) recommendations.push('Add Open Graph (og:title, og:description, og:image) and Twitter card tags for better social sharing.');
    if (!viewportOk) recommendations.push('Add a viewport meta tag for mobile responsiveness.');
    if (altCoverage < 80) recommendations.push(`Add alt text to images (${imagesMissingAlt} of ${images} are missing it).`);
    if (jsonLdBlocks === 0) recommendations.push('Add JSON-LD structured data (e.g. LocalBusiness with name, address, geo) so search engines understand the business.');
    if (internalLinks === 0 && externalLinks === 0) recommendations.push('Add internal links to key pages and one or two authoritative external links.');
    if (wordCount < 300) recommendations.push(`The page is thin (${wordCount} words) — expand it with useful, keyword-relevant content.`);
    if (finalUrl.startsWith('http://')) recommendations.push('Serve the site over HTTPS.');
    if (!recommendations.length) recommendations.push('On-page fundamentals look solid — keep refreshing content, add fresh photos, and monitor rankings.');

    const disclaimers: string[] = [];
    if (robotsMeta && /noindex/i.test(robotsMeta)) disclaimers.push('The page has robots meta that may exclude it from search — verify this is intended.');
    disclaimers.push('On-page audit of the homepage only; off-page (backlinks, citations, reviews) is not included.');

    const result: SiteAudit = {
      url: finalUrl,
      reachable: true,
      httpStatus: res.status,
      https: finalUrl.startsWith('https'),
      loadMs: load2,
      pageWeightKb,
      title,
      titleOk,
      metaDescription,
      descriptionOk,
      h1Count: h1s.length,
      h1,
      h1Ok,
      canonical,
      ogTags,
      viewportOk,
      images,
      imagesMissingAlt,
      altCoverage,
      internalLinks,
      externalLinks,
      jsonLdBlocks,
      schemaTypes: [...new Set(schemaTypes)],
      wordCount,
      robotsMeta,
      faviconOk,
      score,
      scoreBreakdown,
      recommendations,
      disclaimers,
    };
    return result;
  }
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
}
