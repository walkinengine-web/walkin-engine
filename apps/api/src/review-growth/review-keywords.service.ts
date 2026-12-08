import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { LLMProviderService } from '../llm/llm-provider.service';
import { UsageService } from '../usage/usage.service';

export interface KeywordSuggestion {
  term: string;
  tier: 'PRIMARY' | 'SECONDARY' | 'LOCAL' | 'SERVICE' | 'GAP';
  intent: string;
  why: string;
}

/**
 * GBP Keyword Intelligence (spec Phase 7) — owner-facing internal SEO.
 *
 * Deterministic core: build tiered keyword sets from the customer-provided
 * profile (category + city + services + service area). The LLM is an OPTIONAL
 * refiner — it may polish phrasings, it may NOT claim keyword→ranking
 * guarantees and may NEVER tell the customer to stuff keywords into Google
 * reviews (Google policy; spec Phase 7 "never instruct customers…").
 *
 * Output = a set of PENDING `Recommendation` rows (source 'REVIEW_KEYWORDS',
 * aiGenerated flag when LLM-refined). Owner approves → the terms become
 * tracked `Keyword` rows; rank data on them stays provider-gated
 * (honest NOT_CONFIGURED until a rank source is live).
 */
@Injectable()
export class ReviewKeywordsService {
  private readonly logger = new Logger(ReviewKeywordsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LLMProviderService,
    private readonly usage: UsageService,
  ) {}

  /** Deterministic tiered keyword sets from the profile (no LLM required). */
  buildSuggestionSets(business: {
    name: string;
    industry?: string | null;
    category?: string | null;
    city?: string | null;
    state?: string | null;
    country?: string | null;
    serviceArea?: string | null;
    services?: unknown;
    description?: string | null;
  }): KeywordSuggestion[] {
    const cat = clean(business.category) || clean(business.industry) || 'business';
    const catLower = cat.toLowerCase();
    const city = clean(business.city);
    const state = clean(business.state);
    const area = clean(business.serviceArea);
    const services: string[] = Array.isArray(business.services)
      ? business.services.map((s) => String(s)).map(clean).filter(Boolean)
      : [];

    const nearMe = `${catLower} near me`;
    const inCity = city ? `${catLower} in ${city}` : `${catLower} in ${state ?? ''}`.trim();
    const emergency = `${catLower} open now ${city ? `in ${city}` : ''}`.trim();

    const sets: KeywordSuggestion[] = [
      { term: inCity, tier: 'PRIMARY', intent: 'local-transactional', why: 'Primary local term — category + city is the highest-intent search for a walk-in business.' },
      { term: nearMe, tier: 'LOCAL', intent: 'proximity', why: '"near me" captures the mobile on-the-go query the local pack is built for.' },
      { term: emergency, tier: 'SECONDARY', intent: 'urgency', why: 'Urgency modifiers win the "open now / emergency" slice of demand.' },
      { term: `${catLower} ${area ?? city ?? ''}`.trim(), tier: 'LOCAL', intent: 'service-area', why: 'Covers the service-area phrasing customers type (e.g. "salon mohali").' },
      ...services.slice(0, 6).map((s) => ({
        term: `${s.toLowerCase()} ${city ? `in ${city}` : ''}`.trim(),
        tier: 'SERVICE' as const,
        intent: 'service-specific',
        why: `A tracked service line ("${s}") — customers search the specific treatment, not just the category.`,
      })),
    ];

    // Dedupe while preserving order.
    const seen = new Set<string>();
    return sets.filter((s) => {
      const k = s.term.toLowerCase();
      if (k.length < 4 || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  /**
   * Generate the suggestion set for a business, optionally LLM-refined, and
   * persist them as PENDING recommendations (deduped by term against any
   * still-pending Review-Key recs). Never fabricates a rank claim.
   */
  async generateAndPersist(
    tenantId: string,
    businessId: string,
    opts: { useLlm?: boolean } = {},
  ): Promise<{ created: number; total: number; suggestions: KeywordSuggestion[]; llmRefined: boolean }> {
    const business = await this.prisma.client.business.findFirst({ where: { id: businessId, tenantId } });
    if (!business) return { created: 0, total: 0, suggestions: [], llmRefined: false };

    let suggestions = this.buildSuggestionSets(business);
    let llmRefined = false;

    if (opts.useLlm) {
      const refined = await this.llmRefine(suggestions, business);
      if (refined.ok && refined.suggestions.length) {
        suggestions = refined.suggestions;
        llmRefined = true;
      }
    }

    let created = 0;
    for (const s of suggestions) {
      const existing = await this.prisma.client.recommendation.findFirst({
        where: { tenantId, businessId, status: 'PENDING', source: 'REVIEW_KEYWORDS', title: s.term },
      });
      if (existing) continue;
      await this.prisma.client.recommendation.create({
        data: {
          tenantId,
          businessId,
          title: s.term,
          problem: null,
          evidence: {
            tier: s.tier,
            intent: s.intent,
            why: s.why,
            note: 'Internal SEO keyword opportunity. Approving tracks this term; rank data appears only once a rank provider is live. Never a guarantee, and never an instruction to put these words into Google reviews.',
          },
          source: 'REVIEW_KEYWORDS',
          recommendedAction: `Track "${s.term}" (${s.tier.toLowerCase()} tier, ${s.intent} intent). ${s.why}`,
          benefit: 'Surfaces the term on the SEO tracker so the team can measure where the business lands (honestly, once a rank source is connected).',
          priority: s.tier === 'PRIMARY' ? 'HIGH' : s.tier === 'LOCAL' ? 'MEDIUM' : 'LOW',
          confidence: 0.6,
          aiGenerated: llmRefined,
          status: 'PENDING',
        },
      });
      created++;
    }

    if (llmRefined) {
      await this.recordAiMetering(tenantId, businessId, 'KEYWORD');
    }

    return { created, total: suggestions.length, suggestions, llmRefined };
  }

  private async recordAiMetering(tenantId: string, businessId: string, purpose: string) {
    await this.prisma.client.reviewAiRequest
      .create({
        data: {
          tenantId,
          businessId,
          purpose,
          status: 'OK',
          cost: 0,
        },
      })
      .catch(() => undefined);
  }

  private async llmRefine(
    base: KeywordSuggestion[],
    business: { name: string; description?: string | null; industry?: string | null },
  ): Promise<{ ok: boolean; suggestions: KeywordSuggestion[] }> {
    const system =
      'You refine a list of local-SEO keyword suggestions for a business. ' +
      'You MAY improve phrasing and suggest up to 3 clearly-better local variants. ' +
      'You MUST NOT claim that any keyword guarantees a ranking. ' +
      'You MUST NOT suggest inserting keywords into Google reviews. ' +
      'Return a JSON array of {term,tier,intent,why} with tier one of PRIMARY|SECONDARY|LOCAL|SERVICE|GAP.';
    const gen = await this.llm.generateText({
      system,
      user: JSON.stringify({ business: business.name, about: business.description ?? null, base }),
      agentCode: 'LOCAL_SEO_INTEL',
      temperature: 0.3,
      maxTokens: 500,
    });
    if (!gen.ok || !gen.text) return { ok: false, suggestions: [] };
    try {
      const raw = gen.text.trim();
      const start = raw.indexOf('[');
      const end = raw.lastIndexOf(']');
      const arr = JSON.parse(raw.slice(start, end + 1)) as Array<Record<string, unknown>>;
      const valid = arr
        .filter((x) => typeof x.term === 'string' && (x.term as string).trim().length >= 4)
        .slice(0, 20)
        .map((x) => ({
          term: String(x.term),
          tier: (['PRIMARY', 'SECONDARY', 'LOCAL', 'SERVICE', 'GAP'].includes(String(x.tier)) ? String(x.tier) : 'SECONDARY') as KeywordSuggestion['tier'],
          intent: String(x.intent || 'local'),
          why: String(x.why || 'Refined by AI from the business profile.'),
        }));
      return { ok: valid.length > 0, suggestions: valid };
    } catch {
      this.logger.warn('Keyword LLM refinement returned unparseable JSON — keeping the deterministic set');
      return { ok: false, suggestions: [] };
    }
  }
}

function clean(s: unknown): string {
  return s == null ? '' : String(s).trim();
}
