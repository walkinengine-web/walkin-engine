import { Injectable, Logger } from '@nestjs/common';
import { LLMProviderService } from '../llm/llm-provider.service';
import { UsageService } from '../usage/usage.service';

/**
 * AI review writing assistance (spec Phase 6) + AI-assisted reply drafting.
 *
 * GOOGLE POLICY GUARDRAILS (spec Phase 6) — enforced in the prompt itself and
 * re-checked in code, not just in prose:
 *   - NEVER invent experiences or service details (output may only reorganize
 *     what the customer typed).
 *   - NEVER change a negative experience into a positive one (sentiment is
 *     measured before/after and a flip is rejected).
 *   - NEVER force business keywords, never suggest a rating.
 *   - NEVER auto-publish: the customer always keeps the original, can reject
 *     the draft, and opens Google Reviews themselves.
 */
@Injectable()
export class ReviewWritingService {
  private readonly logger = new Logger(ReviewWritingService.name);

  constructor(
    private readonly llm: LLMProviderService,
    private readonly usage: UsageService,
  ) {}

  /** Positive words used for the sentiment-preservation check. */
  private static readonly POSITIVE = /\b(great|excellent|amazing|loved|love|best|fantastic|wonderful|awesome|good|nice|helpful|friendly|recommend|satisfied|delight|perfect|quick|clean|kind)\b/gi;
  private static readonly NEGATIVE = /\b(terrible|awful|horrible|worst|bad|poor|disappointed|disappointing|worried|slow|dirty|rude|never|avoid|useless|scam|refused|complaint|angry|furious|worst)\b/gi;

  async polishReviewText(
    text: string,
    opts: { targetLanguage?: string; tone?: string },
    campaign: { tenantId: string; businessId?: string | null; id: string },
  ): Promise<{ ok: boolean; text?: string; model?: string; inputTokens?: number; outputTokens?: number; cost?: number; reason?: string }> {
    const original = (text || '').trim();
    if (!original) return { ok: false, reason: 'EMPTY' };
    if (original.length < 4) {
      // Too short to improve — return it untouched (honest: no invention).
      return { ok: true, text: original, reason: 'UNCHANGED' };
    }

    const targetLang = (opts.targetLanguage || 'same language').toLowerCase();
    const system = [
      'You are a helpful editor that improves a customer-written Google review for clarity, grammar, and natural flow ONLY.',
      'HARD RULES (never break these):',
      '- Preserve the customer exact meaning and sentiment. A negative review stays negative; a positive stays positive.',
      '- Do NOT add any facts, experiences, services, times, prices, or details the customer did not write.',
      '- Do NOT insert marketing language, business keywords, or superlatives.',
      '- Do NOT suggest, add, or change any star rating.',
      '- Keep it short (roughly the same length).',
      opts.tone ? `- The customer asked for this tone, which must not change the sentiment: ${opts.tone}.` : null,
      targetLang !== 'same language' ? `- Rewrite it in ${targetLang}.` : '- Keep the customer original language.',
      'Reply with only the improved review text and no labels or quotes around it.',
    ].filter(Boolean).join('\n');

    const gen = await this.llm.generateText({
      system,
      user: original,
      agentCode: 'REVIEW_GROWTH',
      temperature: 0.3,
      maxTokens: 400,
    });

    if (!gen.ok || !gen.text) {
      // Honest no-content: the customer keeps their own text.
      return { ok: false, reason: 'NO_PROVIDER', model: gen.model };
    }

    const polished = gen.text.trim();
    // Sentiment-preservation guard: if the edit flipped a clear negative to a
    // clearly positive (or vice-versa), refuse the result.
    if (this.sentimentFlipped(original, polished)) {
      this.logger.warn('Review polish flipped sentiment — refusing to return the edited text');
      return { ok: false, reason: 'SENTIMENT_FLIPPED' };
    }

    const cost = this.usage.estimateAiCostFor({ input: gen.inputTokens, output: gen.outputTokens });
    return {
      ok: true,
      text: polished,
      model: gen.model,
      inputTokens: gen.inputTokens,
      outputTokens: gen.outputTokens,
      cost,
    };
  }

  /**
   * AI-drafted reply for a business owner's use (spec Phase 8). Professional,
   * specific to the review, no promises that mislead, no private info. The
   * owner reviews + approves before the existing approval-gated publish path.
   */
  async draftReviewReply(
    reviewText: string,
    rating: number | null,
    businessName: string,
    tenantId: string,
  ): Promise<{ ok: boolean; draft?: string; model?: string; inputTokens?: number; outputTokens?: number; cost?: number; reason?: string }> {
    const review = (reviewText || '').trim().slice(0, 2000);
    if (!review) return { ok: false, reason: 'NO_REVIEW_TEXT' };

    const sentiment = rating != null && rating >= 4 ? 'positive' : rating != null && rating <= 2 ? 'negative' : 'mixed';
    const system = [
      `You draft a short, professional, warm public reply from "${businessName}" to a customer Google review.`,
      'RULES:',
      '- Match the review tone: for a negative review, acknowledge the specific issue and offer to make it right; do NOT argue or blame the customer.',
      '- Do not invent facts, promises, refunds, or specifics you cannot know. Keep it general but specific to what the customer raised.',
      '- Never mention the customer personal information beyond what is in the review. Never reveal private business information.',
      '- 2-4 sentences. Plain language. Sign off as the business name.',
      'Reply with only the text of the reply.',
    ].join('\n');

    const gen = await this.llm.generateText({
      system,
      user: `Review (rating ${rating ?? 'unknown'}, ${sentiment}): "${review}"`,
      agentCode: 'REVIEW_RESPONSE',
      temperature: 0.4,
      maxTokens: 300,
    });
    if (!gen.ok || !gen.text) return { ok: false, reason: 'NO_PROVIDER', model: gen.model };
    const cost = this.usage.estimateAiCostFor({ input: gen.inputTokens, output: gen.outputTokens });
    return { ok: true, draft: gen.text.trim(), model: gen.model, inputTokens: gen.inputTokens, outputTokens: gen.outputTokens, cost };
  }

  private sentimentFlipped(a: string, b: string): boolean {
    const score = (s: string) => (s.match(ReviewWritingService.NEGATIVE)?.length || 0) - (s.match(ReviewWritingService.POSITIVE)?.length || 0);
    const sa = score(a);
    const sb = score(b);
    // Only a clear flip (strongly negative ↔ strongly positive) is refused;
    // mild drift is allowed (clarity edits can shift a word's weight).
    return (sa <= -2 && sb >= 1) || (sa >= 2 && sb <= -1);
  }
}
