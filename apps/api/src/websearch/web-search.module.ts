import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { WebSearchService } from './web-search.service';
import { BraveWebProvider, DuckDuckGoWebProvider, SerperWebProvider } from './providers';

/**
 * P1.8 — web-search module. Global so the tool executor can inject
 * WebSearchService without re-importing the module from every feature module.
 * Providers are real: Serper.dev (keyed, source URLs, highest fidelity) then
 * Brave (keyed, source URLs) then DuckDuckGo (free answer-box fallback,
 * explicitly low-fidelity).
 */
@Global()
@Module({
  imports: [ConfigModule],
  providers: [SerperWebProvider, BraveWebProvider, DuckDuckGoWebProvider, WebSearchService],
  exports: [WebSearchService, SerperWebProvider, BraveWebProvider, DuckDuckGoWebProvider],
})
export class WebSearchModule {}
