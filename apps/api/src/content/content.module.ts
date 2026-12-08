import { Global, Module } from '@nestjs/common';
import { BrandVoiceService } from './brand-voice.service';

/**
 * Quality 3 — the brand-voice model + content scorer.
 *
 * Global so the autonomous loop (and any content agent) can inject
 * `BrandVoiceService` without re-importing the module from everywhere,
 * mirroring the web-search / memory module wiring. The service is pure and
 * LLM-free (voice resolution + scoring + prompt building) — so this module
 * has no LLM dependency: the loop spends tokens through its own
 * `LLMProviderService.generateText` for the draft, and the voice + scorer
 * only decide *how* to prompt and *whether* the draft may auto-publish.
 */
@Global()
@Module({
  providers: [BrandVoiceService],
  exports: [BrandVoiceService],
})
export class ContentModule {}
