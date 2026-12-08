import { Injectable, Logger } from '@nestjs/common';
import { CitationSource, CitationSourceResult } from './citation-source.interface';

/**
 * §5.4 default directory-listing source — GATED by construction.
 *
 * There is no directory data provider configured yet (no Justdial/Sulekha
 * credentials, no scraper), so this source refuses to answer: `isConfigured()`
 * is false and every `checkListing` returns GATED with an honest note. A real
 * checker (provider API, owner-confirmed data, a licensed directory feed)
 * replaces this class in DI later — the `CitationSource` contract is the
 * only thing consumers depend on, and no row is ever marked observed on the
 * strength of this class.
 */
@Injectable()
export class GatedCitationSource implements CitationSource {
  readonly name = 'gated-citation-source';
  private readonly logger = new Logger(GatedCitationSource.name);

  isConfigured(): boolean {
    return false; // no directory data provider is wired; do not invent listings
  }

  async checkListing(
    directory: { id: string; name: string; domain: string },
    _nap: { name?: string; phone?: string; address?: string },
    _options?: { city?: string; country?: string },
  ): Promise<CitationSourceResult> {
    // Honest: the request is refused, not answered. No listing data is
    // produced and no URL is fetched.
    this.logger.debug(`Citation check GATED for ${directory.domain} (no directory source configured)`);
    return {
      directoryId: directory.id,
      status: 'GATED',
      note: `Directory listing checks are GATED — no directory data source is configured. Nothing was checked and no listing data was produced. Connect a directory checker (or confirm listings manually) to reconcile NAP on ${directory.name}.`,
    };
  }
}
