import { Injectable, Logger } from '@nestjs/common';
import { WebSearchProvider, WebSearchResponse } from './web-search.provider.interface';
import { SerperWebProvider, BraveWebProvider, DuckDuckGoWebProvider } from './providers';

/**
 * P1.8 — web-research orchestration.
 *
 * Provider precedence (highest fidelity first):
 *   1. BRAVE        — a real, keyed general web search with source URLs.
 *   2. DUCKDUCKGO   — free answer-box fallback; explicitly labelled low-fidelity.
 *
 * Gating rule: if the BEST provider is not usable for the query (not
 * configured / API error / no results), the response carries a GATED or
 * NO_RESULTS status and the notes say so. Research is NEVER invented: an
 * agent that receives GATED must state "web research is not available for
 * this task" rather than fabricating competitors or market data.
 */
@Injectable()
export class WebSearchService {
  private readonly logger = new Logger(WebSearchService.name);

  constructor(
    private readonly serper: SerperWebProvider,
    private readonly brave: BraveWebProvider,
    private readonly duck: DuckDuckGoWebProvider,
  ) {}

  /** Ordered candidate list — keyed providers before the free fallback. */
  private providers(): WebSearchProvider[] {
    return [this.serper, this.brave, this.duck];
  }

  /** Which provider can actually be called right now? (for UI/audit) */
  configuredProviders(): string[] {
    return this.providers()
      .filter((p) => p.isConfigured() && p.returnsWebResults)
      .map((p) => p.name);
  }

  async search(query: string, options?: { count?: number; country?: string }): Promise<WebSearchResponse> {
    const q = String(query || '').trim();
    if (!q) {
      return {
        query: '',
        provider: 'none',
        configured: false,
        status: 'GATED',
        results: [],
        notes: ['No query was supplied.'],
        fetchedAt: new Date().toISOString(),
      };
    }

    // Try providers in precedence order; stop at the first real OK.
    let last: WebSearchResponse | null = null;
    for (const p of this.providers()) {
      const r = await p.search(q, options);
      last = r;
      if (r.status === 'OK' && r.results.length > 0) {
        return r;
      }
      // Record why this provider did not answer, so the final GATED note is honest.
      this.logger.warn(`WebSearch provider ${p.name} not usable for "${q}": ${r.status}${r.error ? ' — ' + r.error : ''}`);
    }

    // No provider produced real results → GATED (never fabricated).
    const notes: string[] = [
      'No configured web-search provider returned usable results for this query.',
      'Web research is GATED: do NOT invent competitors, market data or sources. State that the research could not be completed and what would enable it (a configured web-search key or a connected data provider).',
    ];
    if (last?.notes?.length) notes.push(...last.notes);
    return {
      query: q,
      provider: 'none',
      configured: this.configuredProviders().length > 0,
      status: 'GATED',
      results: [],
      notes,
      fetchedAt: new Date().toISOString(),
    };
  }
}
