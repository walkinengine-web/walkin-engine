/**
 * §5.4 / §2 item 4 — directory-listing observation seam.
 *
 * A CitationSource actually LOOKS AT a directory (Justdial, Sulekha, …) and
 * reports whether a listing exists for the business and what NAP it carries.
 * Honesty invariants (same as P1.8 web-search and the #7 CRM seam):
 *   - `isConfigured()` is true only when the source can genuinely be
 *     queried (real directory credentials / data access). It does NOT
 *     promise results.
 *   - `checkListing` returns an observation OR a GATED/API_ERROR status —
 *     it NEVER invents a listing or its NAP values.
 *   - Every observation carries its `source` label so reports can say
 *     exactly where the fact came from.
 */

export interface CitationObservation {
  /** Does a listing for this business exist on the directory? */
  found: boolean;
  /** The NAP the listing actually carries — only fields that were really seen. */
  observedNap?: { name?: string; phone?: string; address?: string };
  /** The page/URL that produced the observation (when available). */
  sourceUrl?: string;
}

export type CitationSourceStatus = 'OK' | 'GATED' | 'API_ERROR';

export interface CitationSourceResult {
  directoryId: string;
  status: CitationSourceStatus;
  /** Present only when status === 'OK'. */
  observation?: CitationObservation;
  /** Honest note for the UI / audit trail. */
  note?: string;
  error?: string;
}

export interface CitationSource {
  readonly name: string;
  /** True when this source can actually be queried (credentials present). */
  isConfigured(): boolean;
  checkListing(
    directory: { id: string; name: string; domain: string },
    nap: { name?: string; phone?: string; address?: string },
    options?: { city?: string; country?: string },
  ): Promise<CitationSourceResult>;
}

/** DI token — a real checker replaces the default GatedCitationSource via this binding. */
export const CITATION_SOURCE = 'CITATION_SOURCE';
