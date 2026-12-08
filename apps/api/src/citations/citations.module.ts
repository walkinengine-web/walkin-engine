import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { CitationsService } from './citations.service';
import { WebCitationSource } from './web-citation-source';
import { CitationsController } from './citations.controller';
import { CITATION_SOURCE } from './citation-source.interface';

/**
 * §5.4 — the citation builder (NAP reconciliation).
 *
 * The directory-observation seam (`CitationSource`, injected by the
 * `CITATION_SOURCE` token) is bound to `WebCitationSource`, which uses the
 * configured web search provider to check directory listings honestly.
 * When no search key is configured, it degrades to GATED and reports
 * exactly that — no listing data is invented.
 */
@Module({
  imports: [DatabaseModule],
  controllers: [CitationsController],
  providers: [
    WebCitationSource,
    { provide: CITATION_SOURCE, useClass: WebCitationSource },
    CitationsService,
  ],
  exports: [CitationsService],
})
export class CitationsModule {}
