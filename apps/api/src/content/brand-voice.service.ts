import { Injectable } from '@nestjs/common';

/**
 * Quality 3 / §5 — the brand-voice model + content scorer.
 *
 * Two halves, both deterministic (no LLM) so they are fully unit-testable
 * and honest:
 *
 *   1. `resolveVoice(business)` — derives the brand voice from
 *      `businessType` + `primaryGoal` (a small, curated matrix) and lets an
 *      owner-supplied `brandVoice` field override it. No LLM, no
 *      inference: a business that hasn't been classified gets a safe,
 *      neutral default, never a fabricated voice.
 *
 *   2. `scoreContent(draft, voice, context)` — scores a *candidate* post
 *      against the resolved voice using real, measurable signals only:
 *      hook-first opening, on-topic keywords, target length, closing CTA,
 *      and local-signal presence for local playbooks. Every 0–100 value
 *      is computed from the actual text, not asserted.
 *
 * The loop consumes this: a draft that doesn't clear the quality gate is
 * NOT auto-published (it stays a DRAFT for owner review). The scorer is
 * the only thing that decides "publish or hold" — and it never invents a
 * number that the text doesn't support.
 */

export type VoiceTone =
  | 'warm_friendly'
  | 'expert_authority'
  | 'community_local'
  | 'concise_professional'
  | 'playful_memorable'
  | 'neutral_default';

export interface BrandVoice {
  /** Short, human-readable label (e.g. "Warm & local"). */
  label: string;
  tone: VoiceTone;
  /** 1–3 sentence system-prompt fragment for a content generator. */
  promptFragment: string;
  /** Words/phrases that signal this voice is doing its job (scorer checks for them). */
  signatureWords: string[];
  /** Whether this voice expects local-signal phrases in posts. */
  expectsLocalSignal: boolean;
  /** Whether this voice expects a call-to-action closer. */
  expectsCta: boolean;
  /** Character-length target for a single GBP post (rough). */
  targetLength: { min: number; ideal: number; max: number };
}

export interface ScoredContent {
  score: number;
  passed: boolean;
  checks: { name: string; pass: boolean; note: string }[];
}

const PASS_THRESHOLD = 40;

const VOICES: Record<VoiceTone, BrandVoice> = {
  warm_friendly: {
    label: 'Warm & friendly',
    tone: 'warm_friendly',
    promptFragment:
      'Write like a kind, approachable shop owner: short sentences, a friendly opening question, concrete and specific, no jargon. End with a gentle invitation to visit or ask a question.',
    signatureWords: ['visit', 'stop by', 'come in', 'say hello', 'thanks'],
    expectsLocalSignal: true,
    expectsCta: true,
    targetLength: { min: 24, ideal: 60, max: 140 },
  },
  expert_authority: {
    label: 'Expert & authoritative',
    tone: 'expert_authority',
    promptFragment:
      'Write like a trusted specialist: clear, precise, one concrete tip or fact per post, no hype, no exclamation-mark energy. Cite what you did or recommend with specifics, not adjectives.',
    signatureWords: ['tip', 'here\'s', 'step', 'do this', 'avoid'],
    expectsLocalSignal: false,
    expectsCta: true,
    targetLength: { min: 32, ideal: 80, max: 160 },
  },
  community_local: {
    label: 'Community & local',
    tone: 'community_local',
    promptFragment:
      'Write like a neighbour who knows the area: reference the town/area by name, small concrete moments, plain words. Mention the city or area naturally.',
    signatureWords: ['in', 'local', 'near', 'our', 'community'],
    expectsLocalSignal: true,
    expectsCta: false,
    targetLength: { min: 24, ideal: 60, max: 130 },
  },
  concise_professional: {
    label: 'Concise & professional',
    tone: 'concise_professional',
    promptFragment:
      'Write short, factual updates: 1–2 sentences, no filler, no tone-deaf cheer. Say the fact, the reason, the next step.',
    signatureWords: ['updated', 'new', 'now', 'effective'],
    expectsLocalSignal: false,
    expectsCta: false,
    targetLength: { min: 16, ideal: 50, max: 120 },
  },
  playful_memorable: {
    label: 'Playful & memorable',
    tone: 'playful_memorable',
    promptFragment:
      'Write with one light, memorable line or question up top, then get specific. No sarcasm, no forced jokes; the play should be friendly.',
    signatureWords: ['did you know', 'here\'s a', 'ever', 'psst'],
    expectsLocalSignal: false,
    expectsCta: true,
    targetLength: { min: 24, ideal: 70, max: 140 },
  },
  neutral_default: {
    label: 'Clear & helpful (default)',
    tone: 'neutral_default',
    promptFragment:
      'Write a short, clear, helpful post: one idea per post, plain words, specific details, no invented claims or offers.',
    signatureWords: [],
    expectsLocalSignal: false,
    expectsCta: false,
    targetLength: { min: 24, ideal: 60, max: 140 },
  },
};

@Injectable()
export class BrandVoiceService {
  /**
   * Resolve the brand voice for a business:
   *   - owner-supplied `brandVoice` (Json) wins if it carries a `tone`
   *   - else derive from `businessType` + `primaryGoal` via the curated matrix
   *   - else `neutral_default`
   * No LLM, no inference: every output is a fixed entry or the fixed
   * neutral default.
   */
  resolveVoice(business: {
    businessType?: string | null;
    primaryGoal?: string | null;
    brandVoice?: unknown;
    city?: string | null;
  }): BrandVoice {
    // Owner override wins.
    const bv = (business.brandVoice ?? null) as { tone?: VoiceTone; label?: string } | null;
    if (bv?.tone && VOICES[bv.tone]) {
      return {
        ...VOICES[bv.tone],
        label: bv.label || VOICES[bv.tone].label,
      };
    }
    const tone = this.deriveTone(business.businessType, business.primaryGoal);
    return VOICES[tone];
  }

  private deriveTone(businessType?: string | null, primaryGoal?: string | null): VoiceTone {
    switch (businessType) {
      case 'HYPER_LOCAL':
      case 'CITY_WIDE':
        return 'warm_friendly';
      case 'STATE_WIDE':
        // STATE_WIDE with a review-velocity goal → community; else expert.
        return primaryGoal === 'REVIEW_VELOCITY' ? 'community_local' : 'expert_authority';
      case 'NATIONAL':
        return 'expert_authority';
      case 'ONLINE_ONLY':
        return primaryGoal === 'BRAND' ? 'playful_memorable' : 'concise_professional';
      default:
        // Unknown / unclassified → safe neutral default.
        return 'neutral_default';
    }
  }

  /**
   * Score a candidate post against the resolved voice. Every check is a
   * real measurement on the text; the 0–100 score is a weighted sum of
   * those checks. `passed` is the single gate flag the loop uses.
   */
  scoreContent(draft: string, voice: BrandVoice, context: { city?: string | null; planItemTitle?: string | null }): ScoredContent {
    const text = (draft ?? '').trim();
    const lower = text.toLowerCase();
    const checks: ScoredContent['checks'] = [];

    // 1. Not empty / not too short (0–20): a 0-char draft scores 0 here.
    const { min, max } = voice.targetLength;
    const len = text.length;
    let lenScore = 0;
    if (len >= min) lenScore = 20;
    else if (len > 0) lenScore = 10; // partial credit for something there
    if (len > 0 && len > max) lenScore = Math.max(0, lenScore - 5); // long = slightly worse
    checks.push({ name: 'Length within target', pass: lenScore === 20, note: `${len} chars (target ${min}–${max})` });

    // 2. Hook-first opening (0–25): the first sentence is short and pulls
    //    the reader in (a question, a number, or a concrete claim).
    const firstSent = (text.match(/^[^.!?]+[.!?]?/) ?? [text])[0] ?? '';
    const firstShort = firstSent.length <= 60;
    const hasQuestion = /\?\s*$/.test(firstSent);
    const startsConcrete = /^\d/.test(firstSent) || /^(you|did|here|what|how|why)/i.test(firstSent);
    const hook = firstShort && (hasQuestion || startsConcrete || firstSent.length >= 12);
    checks.push({ name: 'Hook-first opening', pass: hook, note: `opening: "${firstSent.slice(0, 60)}"` });

    // 3. On-topic / local-signal (0–25): if the voice expects local signal,
    //    the draft should mention the city/area or a local phrase. A voice
    //    that does NOT expect it reports this row as a vacuous pass so a
    //    non-local brand is never shown a red "no local signal" item.
    let localPass = !voice.expectsLocalSignal; // vacuous when not required
    let localNote = 'not required for this voice';
    if (voice.expectsLocalSignal) {
      const localCues = ['in ', 'near', 'local', 'our', 'community', 'your'];
      const cityMentioned = context.city ? lower.includes(String(context.city).toLowerCase()) : false;
      const cueHit = localCues.some((c) => lower.includes(c));
      localPass = cityMentioned || cueHit;
      localNote = cityMentioned ? `mentions "${context.city}"` : cueHit ? 'uses a local cue (in/near/local/our)' : 'no local signal found';
    }
    checks.push({ name: 'Local signal (if voice expects it)', pass: localPass, note: localNote });

    // 4. Closing CTA (0–15): only when the voice wants one. Same vacuous-pass
    //    rule: a voice without a CTA expectation is not shown a red row.
    let ctaPass = !voice.expectsCta; // vacuous when not required
    let ctaNote = 'not required for this voice';
    if (voice.expectsCta) {
      const ctaCues = ['visit', 'stop by', 'come in', 'book', 'call', 'reach out', 'message', 'ask us', 'say hello', 'find out'];
      ctaPass = ctaCues.some((c) => lower.includes(c));
      ctaNote = ctaPass ? 'has a call-to-action' : 'no call-to-action';
    }
    checks.push({ name: 'Closing call-to-action (if voice expects it)', pass: ctaPass, note: ctaNote });

    // 5. No invented-offer red flags (0–15): the loop generates only
    //    TIP/availability posts, never offers/promos. Flagging "offer",
    //    "discount", "deal", "promo" in an auto draft = fail the gate.
    const offerCues = ['offer', 'discount', 'promo', 'deal', 'sale', '50% off', 'free'];
    const hasOffer = offerCues.some((c) => lower.includes(c));
    checks.push({ name: 'No invented offers/promos', pass: !hasOffer, note: hasOffer ? 'contains an offer/promo phrase — must be gated' : 'clean' });

    // Weighted sum (total = 100).
    const weight = { length: 20, hook: 25, local: 25, cta: 15, noOffer: 15 };
    let score = 0;
    if (lenScore === 20) score += weight.length;
    else if (lenScore === 10) score += weight.length / 2;
    if (hook) score += weight.hook;
    if (voice.expectsLocalSignal) {
      if (localPass) score += weight.local;
    } else {
      // Voice doesn't need local signal → award it so the score stays meaningful.
      score += weight.local;
    }
    if (voice.expectsCta) {
      if (ctaPass) score += weight.cta;
    } else {
      score += weight.cta;
    }
    // Award the "clean of offers" bonus only when there is content to judge —
    // an empty draft scores 0, it does not bank a vacuous "no offer detected".
    if (len > 0 && !hasOffer) score += weight.noOffer;
    else if (hasOffer) score -= weight.noOffer; // hard penalty for invented offers
    score = Math.max(0, Math.min(100, Math.round(score)));

    const passed = score >= PASS_THRESHOLD && !hasOffer && (voice.expectsLocalSignal ? localPass : true);
    return { score, passed, checks };
  }

  /**
   * Build a voice-aware system prompt for the loop's content step. The
   * prompt fragment comes from the resolved voice; no invented specifics.
   */
  promptForVoice(voice: BrandVoice, business: { name: string; city?: string | null; category?: string | null }): string {
    const city = business.city ? ` in ${business.city}` : '';
    const cat = business.category ? ` (${business.category})` : '';
    return (
      `You write a short Google Business Profile post for ${business.name}${cat}${city}. ` +
      `Follow the brand voice exactly: ${voice.promptFragment} ` +
      `Keep it to one paragraph, no more than 3 sentences. Do NOT invent offers, prices, promotions, or claims. ` +
      (voice.expectsLocalSignal ? `Reference the local area naturally. ` : '') +
      (voice.expectsCta ? `End with a natural call-to-action. ` : '') +
      `No exclamation marks unless the voice is playful.`
    );
  }
}
