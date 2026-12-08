import { Injectable, Logger } from '@nestjs/common';
import { CredentialCipher } from '../common/crypto/credential-cipher.service';

/**
 * Builds an enriched Google Business Profile report from LIVE Google data.
 *
 * For a connected GBP it returns, in addition to raw performance numbers:
 *  - optimizationScore (0-100)  — profile completeness across every field the
 *    GBP API can actually verify, with a per-field checklist.
 *  - seoScore (0-100)          — on-profile SEO levers GBP supports (website,
 *    phone, categories, address, name) weighted 0-100.
 *  - missingKeywords[]        — recommended local keywords to target, derived
 *    from the business's own categories, services and town.
 *  - businessSummary          — one line describing what the business is.
 *
 * Every number is computed from real Google data (the live location object) —
 * nothing here is fabricated. Where the GBP API cannot expose a field
 * (description, photos, posts, reviews), the checklist flags it as "review in
 * dashboard" and it is excluded from the scored totals so the scores stay
 * honest.
 *
 * Note: we deliberately do NOT attempt to list "nearby competitors". The
 * Google Business APIs enabled here expose no map-pack / competitors data, and
 * a plain web search cannot reliably return small local shops (most have no
 * site that ranks) — attempts to scrape one just returned unrelated national
 * results, which was misleading. We surface what we can verify instead.
 */
export interface GbpChecklistItem {
  label: string;
  /** true = present, false = missing (verifiable), null = not exposed by API */
  ok: boolean | null;
  detail?: string;
}

export interface GbpReport {
  businessName: string;
  locality?: string;
  region?: string;
  website?: string;
  primaryCategory?: string;
  categories: string[];
  optimizationScore: number;
  optimizationChecklist: GbpChecklistItem[];
  seoScore: number;
  seoFactors: { label: string; weight: number; present: boolean }[];
  missingKeywords: { keyword: string; intent: string }[];
  /** One-line, human summary of what this business actually is (category + area). */
  businessSummary: string;
  generatedAt: string;
  disclaimers: string[];
}

const GBP_BIZINFO = 'https://mybusinessbusinessinformation.googleapis.com/v1';
const OAUTH_TOKEN = 'https://oauth2.googleapis.com/token';

@Injectable()
export class GbpReportService {
  private readonly logger = new Logger(GbpReportService.name);
  private readonly cache = new Map<string, { at: number; value: GbpReport }>();
  private static readonly TTL_MS = 30 * 60 * 1000;
  /** Bounded LRU — cap on in-memory entries; when full, the least-recently-set entry is evicted. */
  private static readonly MAX_CACHE_ENTRIES = 256;

  constructor(private readonly cipher: CredentialCipher) {}

  /** P0.3 — decrypt stored OAuth secrets (idempotent + legacy-safe) up front. */
  private plain(creds: Record<string, unknown>): Record<string, unknown> {
    return this.cipher.decryptCredentials(creds);
  }

  async generateReport(credentials: Record<string, unknown>): Promise<GbpReport | null> {
    const creds = this.plain(credentials);
    const locationId = creds.locationId as string | undefined;
    if (!locationId) return null;

    const cacheKey = locationId;
    const hit = this.cache.get(cacheKey);
    if (hit && Date.now() - hit.at < GbpReportService.TTL_MS) return hit.value;

    const report = await this.buildReport(creds, locationId);
    this.setCache(cacheKey, report);
    return report;
  }

  /**
   * Bounded LRU write. Map iteration order is recency order, so when the
   * cache is at capacity the first (least-recently-set) key is evicted.
   * Map.set() on an existing key does NOT refresh recency — delete first.
   * TTL-on-read (generateReport) is unchanged: an expired entry is a miss.
   */
  private setCache(key: string, value: GbpReport): void {
    this.cache.delete(key);
    if (this.cache.size >= GbpReportService.MAX_CACHE_ENTRIES) {
      this.cache.delete(this.cache.keys().next().value);
    }
    this.cache.set(key, { at: Date.now(), value });
  }

  /** Fetch the raw GBP location object (no caching) so callers can persist audits. */
  async fetchRawLocation(credentials: Record<string, unknown>): Promise<Record<string, any> | null> {
    const creds = this.plain(credentials);
    const locationId = creds.locationId as string | undefined;
    if (!locationId) return null;
    const token = await this.resolveAccessToken(creds);
    return this.fetchLocation(token, locationId);
  }

  private async buildReport(credentials: Record<string, unknown>, locationId: string): Promise<GbpReport> {
    const token = await this.resolveAccessToken(credentials);
    const location = await this.fetchLocation(token, locationId);

    const primary = location.categories?.primaryCategory?.displayName as string | undefined;
    const additional = ((location.categories?.additionalCategories as any[] | undefined) ?? []).map(
      (c) => c.displayName as string,
    );
    const services: string[] = [
      ...((location.categories?.additionalCategories as any[] | undefined) ?? [])
        .map((c) => c.serviceTypes as any[] | undefined)
        .filter(Boolean)
        .flat()
        .map((s: any) => s.displayName as string),
    ];
    const sf = location.storefrontAddress as any | undefined;
    const categories = [primary, ...additional].filter(Boolean) as string[];

    // ── verifiable optimization checklist ────────────────────────────────
    const hasWebsite = Boolean(location.websiteUri);
    const hasPhone = Boolean(location.phoneNumbers?.primaryPhone);
    const hasPrimaryCat = Boolean(primary);
    const hasAddlCats = additional.length > 0;
    const hasLocal = Boolean(sf?.locality);
    const hasPostal = Boolean(sf?.postalCode);
    const hasLines = Boolean(sf?.addressLines?.length);
    const hasName = Boolean(location.title || location.name);
    const regHours: any[] = Array.isArray(location.regularHours) ? location.regularHours : [];
    const hasHours = regHours.length > 0;
    const specialHours: any[] = Array.isArray(location.specialHours) ? location.specialHours : [];
    const hasLatLng = Boolean(location.latlng?.latitude && location.latlng?.longitude);
    const hasServiceArea = Boolean(location.serviceArea);

    const hoursDetail = hasHours
      ? `${regHours.length} weekly schedule${regHours[0]?.weekNumber === 1 ? '' : ` (week ${regHours[0]?.weekNumber})`}`
      : undefined;

    const checklist: GbpChecklistItem[] = [
      { label: 'Website linked', ok: hasWebsite, detail: location.websiteUri || undefined },
      { label: 'Primary phone number', ok: hasPhone, detail: location.phoneNumbers?.primaryPhone },
      { label: 'Primary category', ok: hasPrimaryCat, detail: primary },
      { label: 'Additional categories', ok: hasAddlCats, detail: additional.join(', ') },
      { label: 'Service types listed', ok: services.length > 0 ? true : hasAddlCats ? false : null, detail: services.slice(0, 6).join(', ') || undefined },
      { label: 'Address has town (locality)', ok: hasLocal, detail: sf?.locality },
      { label: 'Address has postal code', ok: hasPostal, detail: sf?.postalCode },
      { label: 'Address has street lines', ok: hasLines },
      { label: 'Business name set', ok: hasName, detail: location.title || location.name },
      { label: 'Business hours listed', ok: hasHours, detail: hoursDetail },
      { label: 'Store location pinned on map', ok: hasLatLng, detail: hasLatLng ? `${location.latlng.latitude?.toFixed(5)}, ${location.latlng.longitude?.toFixed(5)}` : 'No coordinates set — add them so customers can find you on Maps.' },
      { label: 'Service area / special hours / attributes', ok: hasServiceArea || specialHours.length > 0 ? true : null, detail: specialHours.length ? `${specialHours.length} special hour(s) set.` : hasServiceArea ? 'Service area configured.' : 'Set only if relevant (delivery areas, holiday hours, amenities) in the Google dashboard — not visible as missing.' },
    ];
    // Fields the GBP API does not expose — flagged for manual review, not scored.
    checklist.push(
      { label: 'Business description', ok: null, detail: 'Not exposed by the GBP API — add a keyword-rich description in the Google dashboard.' },
      { label: 'Photos / logo', ok: null, detail: 'Not exposed by the GBP API — verify recent photos in the Google dashboard.' },
      { label: 'Products / services & posts', ok: null, detail: 'Not exposed by the GBP API — add posts/products in the Google dashboard.' },
    );

    const scored = checklist.filter((c) => c.ok !== null);
    const scoredOk = scored.filter((c) => c.ok === true).length;
    const optimizationScore = scored.length ? Math.round((scoredOk / scored.length) * 100) : 0;

    // ── SEO score (weighted on-profile levers) ───────────────────────────
    const seoFactors = [
      { label: 'Website URL present', weight: 20, present: hasWebsite },
      { label: 'Phone number present', weight: 10, present: hasPhone },
      { label: 'Primary category set', weight: 12, present: hasPrimaryCat },
      { label: 'Multiple categories / services', weight: 8, present: hasAddlCats || services.length > 0 },
      { label: 'Full address (town + pin)', weight: 14, present: hasLocal && hasPostal },
      { label: 'Distinct business name', weight: 8, present: hasName },
      { label: 'Street-level address', weight: 8, present: hasLines },
      { label: 'Business hours listed', weight: 8, present: hasHours },
      { label: 'Store location pinned (coordinates)', weight: 8, present: hasLatLng },
      { label: 'Service area / special hours set', weight: 4, present: hasServiceArea || specialHours.length > 0 },
    ];
    const seoScore = seoFactors.reduce((sum, f) => sum + (f.present ? f.weight : 0), 0);

    // ── missing / recommended local keywords ─────────────────────────────
    const missingKeywords = this.buildKeywords(categories, services, sf?.locality, sf?.administrativeArea);

    // ── one-line summary of what the business actually is ────────────────
    const catLine = categories.slice(0, 3).join(', ');
    const areaLine = [sf?.locality, sf?.administrativeArea].filter(Boolean).join(', ');
    const businessSummary =
      (primary ? `${primary} in ${areaLine || 'your area'}`.trim() : areaLine) +
      (catLine ? ` — also listed under: ${catLine}` : '');

    const disclaimers: string[] = [];
    disclaimers.push(
      'Neighbouring local competitors are not listed: the Google Business APIs enabled here do not expose map-pack or competitor data, and a plain web search cannot reliably return small local shops (most have no website that ranks).',
    );
    disclaimers.push('SEO & optimization scores are on-profile heuristics from Google Business Profile; they complement (not replace) a full on-page/off-page SEO audit.');

    const report: GbpReport = {
      businessName: (location.title as string) || (location.name as string) || 'Business',
      locality: sf?.locality,
      region: sf?.administrativeArea,
      website: location.websiteUri,
      primaryCategory: primary,
      categories,
      optimizationScore,
      optimizationChecklist: checklist,
      seoScore,
      seoFactors,
      missingKeywords,
      businessSummary,
      generatedAt: new Date().toISOString(),
      disclaimers,
    };
    this.logger.log(`GbpReport: ${report.businessName} @${report.locality} opt=${optimizationScore} seo=${seoScore} kw=${missingKeywords.length}`);
    return report;
  }

  private buildKeywords(categories: string[], services: string[], locality?: string, region?: string): { keyword: string; intent: string }[] {
    const out: { keyword: string; intent: string }[] = [];
    const town = locality ? locality.toLowerCase() : '';
    const area = region ? region.toLowerCase() : '';
    const heads = categories.slice(0, 3);
    const svc = services.slice(0, 5);

    for (const h of heads) {
      const hl = h.toLowerCase();
      if (town) out.push({ keyword: `${h} in ${locality}`, intent: 'local + category' });
      if (area) out.push({ keyword: `${h} in ${region}`, intent: 'regional + category' });
      out.push({ keyword: `best ${hl} ${town ? 'in ' + town : ''}`.replace(/\s+/g, ' ').trim(), intent: 'top-of-funnel local' });
      out.push({ keyword: `${hl} near me`, intent: 'near-me search' });
      out.push({ keyword: `${h} contact number ${town ? 'in ' + town : ''}`.replace(/\s+/g, ' ').trim(), intent: 'phone / lead' });
      out.push({ keyword: `${h} opening hours ${town ? 'in ' + town : ''}`.replace(/\s+/g, ' ').trim(), intent: 'info intent' });
    }
    for (const s of svc) {
      if (town) out.push({ keyword: `${s} in ${locality}`, intent: 'service + local' });
    }
    // de-dupe, preserve order
    const seen = new Set<string>();
    return out.filter((k) => {
      const key = k.keyword.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 24);
  }

  private async fetchLocation(token: string, locationId: string): Promise<any> {
    const readMask = 'name,title,websiteUri,phoneNumbers,storefrontAddress,categories,regularHours,specialHours,serviceArea,latlng';
    const url = `${GBP_BIZINFO}/locations/${locationId}?readMask=${readMask}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`bizinfo ${res.status}: ${body.slice(0, 160)}`);
    }
    return res.json();
  }

  private async resolveAccessToken(credentials: Record<string, unknown>): Promise<string> {
    const clientId = process.env.GOOGLE_CLIENT_ID as string | undefined;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET as string | undefined;
    const accessToken = credentials.accessToken as string | undefined;
    const refreshToken = credentials.refreshToken as string | undefined;
    if (accessToken) return accessToken;
    if (!refreshToken || !clientId || !clientSecret) throw new Error('GBP token unavailable (no refresh token / client credentials).');
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
    });
    const res = await fetch(OAUTH_TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
    if (!res.ok) {
      const t = await res.text();
      throw new Error(`token refresh ${res.status}: ${t.slice(0, 120)}`);
    }
    const data: any = await res.json();
    return data.access_token;
  }
}
