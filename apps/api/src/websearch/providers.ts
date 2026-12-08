import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WebSearchProvider, WebSearchResponse, WebSearchResult } from './web-search.provider.interface';

const DDG_ENDPOINT = 'https://api.duckduckgo.com/';
const BRAVE_ENDPOINT = 'https://api.search.brave.com/res/v1/web/search';
const SERPER_ENDPOINT = 'https://google.serper.dev/search';

function jsonResponse(status: number, body: Record<string, unknown>) {
  return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) } as unknown as Response;
}

/**
 * P1.8 — Brave Search: a real, keyed web-search provider. Returns a genuine
 * web-result list, each with its SOURCE URL (so reports can cite where a fact
 * came from). 401/429/5xx are surfaced as API_ERROR — never as invented
 * results.
 */
@Injectable()
export class BraveWebProvider implements WebSearchProvider {
  readonly name = 'brave';
  readonly returnsWebResults = true;
  private readonly logger = new Logger('WebSearch:Brave');
  private readonly apiKey: string;

  constructor(configService: ConfigService) {
    this.apiKey = configService.get('BRAVE_API_KEY', '');
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  async search(query: string, options: { count?: number; country?: string } = {}): Promise<WebSearchResponse> {
    const fetchedAt = new Date().toISOString();
    if (!this.isConfigured()) {
      return {
        query,
        provider: this.name,
        configured: false,
        status: 'GATED',
        results: [],
        notes: ['Brave is not configured (no BRAVE_API_KEY) — no web research is performed, and nothing is invented.'],
        fetchedAt,
      };
    }

    const count = Math.min(Math.max(options.count ?? 5, 1), 10);
    const params = new URLSearchParams({ q: query, count: String(count) });
    if (options.country) params.set('country', options.country);

    let res: Response;
    try {
      res = await fetch(`${BRAVE_ENDPOINT}?${params.toString()}`, {
        headers: {
          Accept: 'application/json',
          'Accept-Encoding': 'gzip',
          'X-Subscription-Token': this.apiKey,
        },
        timeout: 30000,
      } as RequestInit);
    } catch (e: any) {
      return this.error(query, `Brave unreachable: ${e?.message ?? e}`, fetchedAt);
    }

    let data: any;
    try {
      data = await res.json();
    } catch {
      return this.error(query, `Brave returned a non-JSON response (HTTP ${res.status}).`, fetchedAt);
    }

    if (res.status === 401 || res.status === 403) {
      return this.error(query, `Brave rejected the key (HTTP ${res.status}). Check BRAVE_API_KEY. No results fabricated.`, fetchedAt);
    }
    if (res.status === 429) {
      return this.error(query, 'Brave rate-limited this request (HTTP 429). Try again later.', fetchedAt);
    }
    if (!res.ok) {
      return this.error(query, `Brave search failed (HTTP ${res.status}). No results fabricated.`, fetchedAt);
    }

    const raw: Array<{ title?: string; url?: string; description?: string; page_age?: string }> = data?.web?.results ?? [];
    const results: WebSearchResult[] = raw
      .filter((r) => r.url)
      .slice(0, count)
      .map((r) => ({
        title: r.title || r.url || '',
        url: r.url,
        snippet: r.description || undefined,
        provider: this.name,
      }));

    if (results.length === 0) {
      return {
        query,
        provider: this.name,
        configured: true,
        status: 'NO_RESULTS',
        results: [],
        notes: ['The search returned no usable web results. Do NOT invent competitors or market data — state that the search found nothing.'],
        fetchedAt,
      };
    }

    return {
      query,
      provider: this.name,
      configured: true,
      status: 'OK',
      results,
      notes: ['Every result carries its source URL — cite the URL you used for any fact.'],
      fetchedAt,
    };
  }

  private error(query: string, error: string, fetchedAt: string): WebSearchResponse {
    this.logger.warn(error);
    return { query, provider: this.name, configured: true, status: 'API_ERROR', results: [], notes: [], error, fetchedAt };
  }
}

/**
 * P1.8 — Serper.dev: Google SERP via Serper.dev API. Keyed provider, highest
 * fidelity. Returns organic results, localPack, peopleAlsoAsk, knowledgeGraph.
 * 401/429/5xx surfaced as API_ERROR — never fabricated results.
 */
@Injectable()
export class SerperWebProvider implements WebSearchProvider {
  readonly name = 'serper';
  readonly returnsWebResults = true;
  private readonly logger = new Logger('WebSearch:Serper');
  private readonly apiKey: string;

  constructor(configService: ConfigService) {
    this.apiKey = configService.get('SERPER_API_KEY', '');
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  async search(query: string, options: { count?: number; country?: string } = {}): Promise<WebSearchResponse> {
    const fetchedAt = new Date().toISOString();
    if (!this.isConfigured()) {
      return {
        query,
        provider: this.name,
        configured: false,
        status: 'GATED',
        results: [],
        notes: ['Serper.dev is not configured (no SERPER_API_KEY) — no web research is performed, and nothing is invented.'],
        fetchedAt,
      };
    }

    const count = Math.min(Math.max(options.count ?? 5, 1), 10);
    const body: Record<string, unknown> = { q: query, num: count };
    if (options.country) body.country = options.country;

    let res: Response;
    try {
      res = await fetch(SERPER_ENDPOINT, {
        method: 'POST',
        headers: {
          'X-API-KEY': this.apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        timeout: 30000,
      } as RequestInit);
    } catch (e: any) {
      return this.error(query, `Serper.dev unreachable: ${e?.message ?? e}`, fetchedAt);
    }

    let data: any;
    try {
      data = await res.json();
    } catch {
      return this.error(query, `Serper.dev returned a non-JSON response (HTTP ${res.status}).`, fetchedAt);
    }

    if (res.status === 401 || res.status === 403) {
      return this.error(query, `Serper.dev rejected the key (HTTP ${res.status}). Check SERPER_API_KEY. No results fabricated.`, fetchedAt);
    }
    if (res.status === 429) {
      return this.error(query, 'Serper.dev rate-limited this request (HTTP 429). Try again later.', fetchedAt);
    }
    if (!res.ok) {
      return this.error(query, `Serper.dev search failed (HTTP ${res.status}). No results fabricated.`, fetchedAt);
    }

    const results: WebSearchResult[] = [];
    const notes: string[] = [];

    // Organic results
    const organic: Array<{ title?: string; link?: string; snippet?: string; position?: number }> = data?.organic ?? [];
    for (const r of organic) {
      if (r.link) {
        results.push({
          title: r.title || r.link || '',
          url: r.link,
          snippet: r.snippet || undefined,
          provider: this.name,
        });
      }
    }

    // localPack results
    const localPack: Array<{ title?: string; link?: string; snippet?: string; rating?: number; reviews?: number; address?: string }> = data?.localPack ?? [];
    for (const r of localPack) {
      if (r.link) {
        results.push({
          title: r.title || r.link || '',
          url: r.link,
          snippet: [r.snippet, r.address, r.rating != null ? `${r.rating} stars` : '', r.reviews != null ? `${r.reviews} reviews` : ''].filter(Boolean).join(' | ') || undefined,
          provider: this.name,
        });
      }
    }

    // peopleAlsoAsk
    const paa: string[] = data?.peopleAlsoAsk?.map((q: any) => typeof q === 'string' ? q : q?.question || '')?.filter(Boolean) ?? [];
    if (paa.length > 0) {
      notes.push('People also ask: ' + paa.slice(0, 5).map((q: string) => `"${q}"`).join(', '));
    }

    // knowledgeGraph
    const kg = data?.knowledgeGraph;
    if (kg?.title || kg?.description) {
      notes.push(`Knowledge panel: ${kg.title || ''}${kg.description ? ' — ' + kg.description : ''}`);
    }

    const trimmed = results.slice(0, count);
    if (trimmed.length === 0) {
      return {
        query,
        provider: this.name,
        configured: true,
        status: 'NO_RESULTS',
        results: [],
        notes: ['The search returned no usable web results. Do NOT invent competitors or market data — state that the search found nothing.'],
        fetchedAt,
      };
    }

    return {
      query,
      provider: this.name,
      configured: true,
      status: 'OK',
      results: trimmed,
      notes: notes.length > 0 ? notes : ['Every result carries its source URL — cite the URL you used for any fact.'],
      fetchedAt,
    };
  }

  private error(query: string, error: string, fetchedAt: string): WebSearchResponse {
    this.logger.warn(error);
    return { query, provider: this.name, configured: true, status: 'API_ERROR', results: [], notes: [], error, fetchedAt };
  }
}

/**
 * P1.8 — DuckDuckGo answer-box fallback (no credentials, free). HONEST LIMITS:
 * it is an ENCYCLOPEDIC answer box, not a general web-result list, and its
 * answer/abstract carries no source URL. It is used only when no keyed
 * provider is configured (or as a labelled fallback), and every response is
 * caveated so an agent never passes it off as a full web search. When it has
 * nothing, it reports NO_RESULTS — it does not fill the gap with knowledge.
 */
@Injectable()
export class DuckDuckGoWebProvider implements WebSearchProvider {
  readonly name = 'duckduckgo';
  readonly returnsWebResults = false;
  private readonly logger = new Logger('WebSearch:DuckDuckGo');

  isConfigured(): boolean {
    // Free endpoint: always callable, but low-fidelity (see interface docs).
    return true;
  }

  async search(query: string, options: { count?: number; country?: string } = {}): Promise<WebSearchResponse> {
    const fetchedAt = new Date().toISOString();
    let res: Response;
    try {
      const params = new URLSearchParams({ q: query, format: 'json', no_html: '1', skip_disambig: '1' });
      res = await fetch(`${DDG_ENDPOINT}?${params.toString()}`, { timeout: 15000 } as RequestInit);
    } catch (e: any) {
      return this.error(query, `DuckDuckGo unreachable: ${e?.message ?? e}`, fetchedAt);
    }

    let data: any;
    try {
      data = await res.json();
    } catch {
      return this.error(query, `DuckDuckGo returned a non-JSON response (HTTP ${res.status}).`, fetchedAt);
    }

    if (!res.ok) {
      return this.error(query, `DuckDuckGo request failed (HTTP ${res.status}).`, fetchedAt);
    }

    const results: WebSearchResult[] = [];
    const notes: string[] = [
      'Source is the free DuckDuckGo answer box — an encyclopedic reference, NOT a general web-result list and NOT competitor/market data.',
      'If this is not sufficient for the task, say the web research is GATED (no configured web-search provider) instead of inventing results.',
    ];

    if (data.Abstract || data.AbstractText) {
      results.push({
        title: 'DuckDuckGo answer: ' + query,
        url: '',
        snippet: data.AbstractText || data.Abstract,
        provider: this.name,
      });
    }
    for (const topic of (data.RelatedTopics || []).slice(0, Math.max(options.count ?? 3, 3))) {
      if (topic?.FirstURL) {
        results.push({
          title: topic.Text || topic.FirstURL,
          url: topic.FirstURL,
          snippet: topic.Text,
          provider: this.name,
        });
      }
    }
    if (data.Answer) {
      results.push({ title: `Computed answer: ${query}`, url: '', snippet: String(data.Answer), provider: this.name });
    }

    if (results.length === 0) {
      notes.push('No answer or related topics returned.');
      return { query, provider: this.name, configured: true, status: 'NO_RESULTS', results: [], notes, fetchedAt };
    }

    return { query, provider: this.name, configured: true, status: 'OK', results, notes, fetchedAt };
  }

  private error(query: string, error: string, fetchedAt: string): WebSearchResponse {
    this.logger.warn(error);
    return { query, provider: this.name, configured: true, status: 'API_ERROR', results: [], notes: [], error, fetchedAt };
  }
}

void jsonResponse;
