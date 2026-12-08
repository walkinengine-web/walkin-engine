/**
 * P1.8 — web-search provider abstraction.
 *
 * A provider is REAL (it actually queries a search engine) and returns results
 * that carry the SOURCE URL that produced them. Honesty invariants:
 *   - `configured()` is true only when the provider can actually be called
 *     (a key exists / the free endpoint is reachable). It does NOT promise
 *     results.
 *   - Every result carries its `provider` + `url` so a downstream report can
 *     cite exactly where a fact came from.
 *   - A provider that cannot answer (no data, 401, 404, timeout) returns an
 *     API_ERROR/GATED status with a real message — it NEVER invents results.
 */

export interface WebSearchResult {
  title: string;
  url: string;
  snippet?: string;
  /** Which provider produced this result (for citation). */
  provider: string;
}

export type WebSearchStatus = 'OK' | 'NO_RESULTS' | 'GATED' | 'API_ERROR';

export interface WebSearchResponse {
  query: string;
  /** 'brave' | 'duckduckgo' | 'none'. */
  provider: string;
  configured: boolean;
  status: WebSearchStatus;
  results: WebSearchResult[];
  /** Honest caveats the consumer (agent/report) must surface. */
  notes: string[];
  error?: string;
  fetchedAt: string;
}

export interface WebSearchProvider {
  readonly name: string;
  /** True when this provider can actually be called (credentials present). */
  isConfigured(): boolean;
  /** Whether this provider returns genuine web-result lists (vs encyclopedic answer-box only). */
  readonly returnsWebResults: boolean;
  search(query: string, options?: { count?: number; country?: string }): Promise<WebSearchResponse>;
}
