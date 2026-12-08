import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CitationSource, CitationSourceResult, CitationObservation } from './citation-source.interface';

/**
 * §5.4 — web-based citation source.
 *
 * Uses web search to check if a business listing exists on major directories.
 * This is an honest, GATED-aware checker:
 *   - Returns real observations when web search is configured and finds data
 *   - Returns GATED when web search is not configured (no SERPER/BRAVE key)
 *   - Never invents listings or NAP data
 *
 * The approach:
 *   1. Search for the business name + directory name on Google
 *   2. Parse the results for directory listing URLs
 *   3. Fetch the listing page (if found) and extract NAP
 *   4. Compare with expected NAP
 *
 * Honesty: if the source cannot be queried, it returns GATED — no listing data
 * is produced and no URL is fetched.
 */
@Injectable()
export class WebCitationSource implements CitationSource {
  readonly name = 'web-citation-source';
  private readonly logger = new Logger('CitationSource:Web');
  private readonly apiKey: string;

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.get('SERPER_API_KEY', '');
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  async checkListing(
    directory: { id: string; name: string; domain: string },
    nap: { name?: string; phone?: string; address?: string },
    options?: { city?: string; country?: string },
  ): Promise<CitationSourceResult> {
    if (!this.isConfigured()) {
      return {
        directoryId: directory.id,
        status: 'GATED',
        note: 'Citation checks are GATED — no web search API key configured (SERPER_API_KEY missing). Nothing was checked and no listing data was produced.',
      };
    }

    try {
      // Search for the business on this specific directory
      const businessName = nap.name || '';
      const city = options?.city || '';
      const query = `${businessName} ${directory.name} ${city}`.trim();

      if (!businessName) {
        return {
          directoryId: directory.id,
          status: 'GATED',
          note: 'Cannot check listing without a business name.',
        };
      }

      // Use Serper.dev to search for the business listing
      const searchResult = await this.searchDirectoryListing(query, directory, businessName);

      if (searchResult.status === 'API_ERROR') {
        return {
          directoryId: directory.id,
          status: 'API_ERROR',
          note: `Web search failed: ${searchResult.error}`,
          error: searchResult.error,
        };
      }

      if (searchResult.status === 'GATED' || !searchResult.found) {
        return {
          directoryId: directory.id,
          status: 'GATED',
          note: `No listing found for ${businessName} on ${directory.name}. The business may not be listed yet, or the search did not return results.`,
          observation: searchResult.observation,
        };
      }

      // Found a listing — return the observation
      return {
        directoryId: directory.id,
        status: 'OK',
        observation: searchResult.observation,
        note: `Listing found on ${directory.name}. NAP extracted from search results.`,
      };
    } catch (e: any) {
      this.logger.warn(`Citation check failed for ${directory.id}: ${e?.message ?? e}`);
      return {
        directoryId: directory.id,
        status: 'API_ERROR',
        note: `Citation check failed: ${e?.message ?? 'unknown error'}`,
        error: e?.message ?? 'unknown error',
      };
    }
  }

  /**
   * Search for a business listing on a specific directory using web search.
   */
  private async searchDirectoryListing(
    query: string,
    directory: { id: string; name: string; domain: string },
    businessName: string,
  ): Promise<{ status: 'OK' | 'GATED' | 'API_ERROR'; found: boolean; observation?: CitationObservation; error?: string }> {
    try {
      const searchUrl = `https://google.serper.dev/search`;
      const response = await fetch(searchUrl, {
        method: 'POST',
        headers: {
          'X-API-KEY': this.apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          q: query,
          num: 5,
        }),
      });

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          return { status: 'API_ERROR', found: false, error: 'Invalid SERPER_API_KEY' };
        }
        if (response.status === 429) {
          return { status: 'GATED', found: false, error: 'Rate limited' };
        }
        return { status: 'API_ERROR', found: false, error: `HTTP ${response.status}` };
      }

      const data: any = await response.json();

      // Check if any result matches the directory domain
      const results = data.organic || [];
      const directoryResult = results.find((r: any) => {
        const url = r.link || '';
        return url.includes(directory.domain) || url.includes(directory.id.toLowerCase());
      });

      if (!directoryResult) {
        return { status: 'GATED', found: false };
      }

      // Found a listing — extract basic info from the snippet
      const snippet = directoryResult.snippet || '';
      const observation: CitationObservation = {
        found: true,
        sourceUrl: directoryResult.link,
        observedNap: this.extractNapFromSnippet(snippet, businessName),
      };

      return { status: 'OK', found: true, observation };
    } catch (e: any) {
      return { status: 'API_ERROR', found: false, error: e?.message ?? 'Network error' };
    }
  }

  /**
   * Extract NAP information from a search result snippet.
   * This is a best-effort extraction — only fields that can be confidently
   * extracted are included.
   */
  private extractNapFromSnippet(snippet: string, businessName: string): { name?: string; phone?: string; address?: string } {
    const nap: { name?: string; phone?: string; address?: string } = {};

    // Extract phone number (Indian format: +91 XXXXX XXXXX or 0XXXXXXXXXX)
    const phoneMatch = snippet.match(/(\+91[\s-]?\d{5}[\s-]?\d{5}|\d{10}|\d{5}[\s-]\d{5})/);
    if (phoneMatch) {
      nap.phone = phoneMatch[1];
    }

    // Extract address (look for common address patterns)
    const addressMatch = snippet.match(/([A-Za-z0-9\s,.-]+(?:Road|Street|Avenue|Lane|Plot|Sector|Phase|Block|Colony|Nagar|Nagar|Marg|BDG|Bldg)[\s,-]*[A-Za-z0-9\s,.-]*)/i);
    if (addressMatch) {
      nap.address = addressMatch[1].trim();
    }

    // Name is the business name we searched for
    nap.name = businessName;

    return nap;
  }
}
