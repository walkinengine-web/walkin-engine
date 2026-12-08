import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type DestinationStatus = 'RESOLVED' | 'FALLBACK' | 'CUSTOM' | 'GATED';

export interface ResolvedDestination {
  /** The URL the customer's "Write a Review" button opens (null = GATED). */
  reviewUrl: string | null;
  /** How the URL was obtained — the UI must label it accordingly. */
  status: DestinationStatus;
  /** Human label: "Official Google review link" vs "Google Maps search link". */
  note: string;
  /** The placeId behind a RESOLVED link (null when unresolved — never invented). */
  placeId: string | null;
}

/**
 * Google review-URL resolution for the QR engine. Honesty contract (matches
 * the rest of the rank/GBP stack — a link is never invented):
 *
 *   - Official write-review link requires a placeId:
 *     `https://search.google.com/local/writereview?placeid=<placeId>` — the
 *     only URL Google documents for "go straight to writing a review".
 *   - placeId sources, in priority order: (1) owner-supplied, (2) the
 *     Google Places API (GOOGLE_MAPS_API_KEY) resolved from the business
 *     name+address when that key is configured.
 *   - When no placeId can be obtained (no key / resolution failed / no
 *     confident match), the customer still gets a destination: a Google Maps
 *     *search* link for the business ("find on Google Maps") — labeled
 *     FALLBACK, never presented as the official review page.
 *   - A CUSTOM URL (owner-pasted) is only honored when it points at a
 *     google.com / google.co.in host — third-party "review gatekeeper"
 *     pages are refused (Google policy + spec Phase 15).
 *   - GATED: no name AND no address AND no placeId → no reliable destination.
 */
@Injectable()
export class ReviewUrlService {
  private readonly logger = new Logger(ReviewUrlService.name);
  private readonly mapsKey: string;

  constructor(config: ConfigService) {
    this.mapsKey = config.get('GOOGLE_MAPS_API_KEY', '') || '';
  }

  getPlacesConfigured(): boolean {
    return Boolean(this.mapsKey);
  }

  /**
   * Resolve a destination for a business/location. All inputs are
   * customer-provided profile fields (or owner input); `placeId` may also
   * come from a prior Places resolution cached on the campaign.
   */
  async resolve(input: {
    name?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    country?: string | null;
    placeId?: string | null;
    customUrl?: string | null;
    /** When true, try the Places API (only when a key is configured). */
    usePlaces?: boolean;
  }): Promise<ResolvedDestination> {
    // 1) CUSTOM — owner-supplied; must be a Google host.
    if (input.customUrl) {
      const host = hostOf(input.customUrl);
      if (host && isGoogleHost(host)) {
        return {
          reviewUrl: input.customUrl,
          status: 'CUSTOM',
          note: 'Owner-provided Google review link',
          placeId: input.placeId ?? null,
        };
      }
      // Not a Google host → refuse; degrade to the honest fallback chain.
      this.logger.warn(`Review-URL custom link rejected (non-Google host ${host ?? 'unknown'}) — using fallback chain`);
    }

    // 2) Known placeId (owner-supplied or cached from a prior resolution).
    if (input.placeId && String(input.placeId).trim()) {
      return {
        reviewUrl: `https://search.google.com/local/writereview?placeid=${encodeURIComponent(String(input.placeId).trim())}`,
        status: 'RESOLVED',
        note: 'Official Google review link (placeId)',
        placeId: String(input.placeId).trim(),
      };
    }

    // 3) Places API resolution (only when a key is configured AND requested).
    const placeQuery = this.searchQuery(input);
    if (input.usePlaces !== false && this.mapsKey && placeQuery) {
      const found = await this.resolvePlaceId(placeQuery);
      if (found) {
        return {
          reviewUrl: `https://search.google.com/local/writereview?placeid=${encodeURIComponent(found)}`,
          status: 'RESOLVED',
          note: 'Official Google review link (resolved via Google Places from your business name + address)',
          placeId: found,
        };
      }
    }

    // 4) Maps-search fallback — an honest "find on Google Maps" link.
    if (placeQuery) {
      return {
        reviewUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeQuery)}`,
        status: 'FALLBACK',
        note: 'Opens Google Maps search for your business — the customer taps "Write a review" there. Not a direct review page (no placeId available).',
        placeId: null,
      };
    }

    // 5) GATED — no reliable destination.
    return {
      reviewUrl: null,
      status: 'GATED',
      note: 'No reliable Google destination — add a business name and address, or a Google Maps place link, then regenerate.',
      placeId: null,
    };
  }

  /** Build the best search query from the profile fields (all customer-provided). */
  private searchQuery(input: { name?: string | null; address?: string | null; city?: string | null; state?: string | null; country?: string | null }): string {
    const parts = [input.name, input.address, input.city, input.state, input.country]
      .map((s) => (s ?? '').trim())
      .filter((s) => s && s.length > 1);
    return parts.join(', ').slice(0, 300);
  }

  /**
   * Google Places API (text search) → first result's placeId. Only used when
   * a key is configured; a failure/empty result returns null (never a guess)
   * and the caller degrades to the fallback link.
   */
  private async resolvePlaceId(query: string): Promise<string | null> {
    try {
      const url =
        `https://places.googleapis.com/v1/places:searchText` +
        `?textQuery=${encodeURIComponent(query)}&pageSize=1` +
        `&languageCode=en-IN`;
      const res = await fetch(url, {
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': this.mapsKey,
          'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress',
        },
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        this.logger.warn(`Places search HTTP ${res.status} — falling back to Maps-search link (no placeId)`);
        return null;
      }
      const data: any = await res.json();
      const first = data?.places?.[0];
      return first?.id && typeof first.id === 'string' ? first.id : null;
    } catch (e: any) {
      this.logger.warn(`Places search failed: ${e?.message ?? e} — using Maps-search fallback`);
      return null;
    }
  }
}

function hostOf(raw: string): string | null {
  try {
    return new URL(raw).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return null;
  }
}

function isGoogleHost(host: string): boolean {
  return host === 'google.com' || host.endsWith('.google.com') || host === 'google.co.in' || host.endsWith('.google.co.in');
}
