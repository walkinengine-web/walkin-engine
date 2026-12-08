/**
 * §2 item 1 — deterministic review-sentiment classifier.
 *
 * The Olympian plan's review step says "classify sentiment", but nothing in
 * the codebase ever wrote `Review.sentiment` (sync persisted `null`). This
 * module is the pure, LLM-free half of that step: a small high-precision
 * lexicon that reads the review text and reports a label + the exact words
 * that drove it, so the autonomous loop can make one honest rule:
 *
 *   Tier A (auto-post) requires the review TEXT to carry no negative signal
 *   at all — a 5★ review that says "terrible, never again" is held for the
 *   owner instead of getting an auto "thank you for the kind words!".
 *
 * Honesty invariants (same class as the rank/citation invariants):
 *   - no text → `hasText: false`, `sentiment: 'NEUTRAL'`, zero hits — no
 *     label is ever claimed from an empty review;
 *   - a tie or no hits → `NEUTRAL`, never a confident POSITIVE/NEGATIVE;
 *   - the label is DERIVED (deterministic, not Google's): it is persisted
 *     with `sentimentSource: 'AI'` — the project's "not Google-provided"
 *     tier — so the dashboard/report never pass it off as Google data.
 *   - direction of error is safe by construction: a missed positive word
 *     only means "the auto-post guard is slightly stricter"; a missed
 *     negative word still leaves the owner as the backstop (Tier B draft
 *     + digest attention), never a silent auto-post.
 */

export type ReviewSentiment = 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE';

export interface ReviewSentimentResult {
  sentiment: ReviewSentiment;
  /** Whether the review had any text to classify at all. */
  hasText: boolean;
  /** The exact negative-lexicon words/phrases that matched (drives the Tier-A guard). */
  negativeHits: string[];
  /** The exact positive-lexicon words/phrases that matched. */
  positiveHits: string[];
}

// High-precision, review-idiom curated. Single words match on word
// boundaries; multi-word entries match as phrases (case-insensitive).
const NEGATIVE_LEXICON = [
  'terrible', 'awful', 'horrible', 'horrific', 'worst', 'disgusting', 'gross',
  'scam', 'scammed', 'waste', 'wasted', 'dirty', 'filthy', 'sick', 'unsafe',
  'dangerous', 'rude', 'disrespectful', 'unprofessional',
  'incompetent', 'useless', 'slow', 'overpriced', 'disappointing',
  'disappointed', 'disappointment', 'complaint', 'complained', 'refund',
  'regret', 'avoid', 'never',
  // phrases (multi-word)
  'do not recommend', 'dont recommend', "don't recommend", 'not recommend',
  'not recommended', 'never again', 'never come back', 'not worth',
  'not good', 'not happy', 'not satisfied', 'not clean', 'waste of time',
  'waste of money', 'total mess', 'fell short',
];

const POSITIVE_LEXICON = [
  'great', 'excellent', 'amazing', 'awesome', 'wonderful', 'fantastic',
  'outstanding', 'best', 'love', 'loved', 'lovely', 'friendly', 'kind',
  'polite', 'helpful', 'professional', 'punctual', 'reliable', 'clean',
  'quick', 'fast', 'prompt', 'quality', 'happy', 'glad', 'pleased',
  'appreciated', 'appreciate', 'recommend', 'recommended', 'five star',
  'five-star', 'go-to',
];

/** Single words only (multi-word entries need the phrase path). */
const singleWords = (list: string[]) => list.filter((w) => !w.includes(' '));
/** Multi-word phrases only. */
const phrases = (list: string[]) => list.filter((w) => w.includes(' '));

const NEG_WORDS = singleWords(NEGATIVE_LEXICON);
const NEG_PHRASES = phrases(NEGATIVE_LEXICON);
const POS_WORDS = singleWords(POSITIVE_LEXICON);
const POS_PHRASES = phrases(POSITIVE_LEXICON);

// Precompiled word-boundary regexes (built once at module load).
const NEG_WORD_RES = new Map(NEG_WORDS.map((w) => [w, new RegExp(`\\b${w}\\b`, 'i')]));
const POS_WORD_RES = new Map(POS_WORDS.map((w) => [w, new RegExp(`\\b${w}\\b`, 'i')]));

/**
 * Classify a review's text. Deterministic; no LLM, no network, no time.
 * The verdict is a strict majority with a hard no-claim rule:
 *   neg > pos → NEGATIVE · pos > neg → POSITIVE · tie/zero → NEUTRAL.
 */
export function classifyReviewSentiment(text: string | null | undefined): ReviewSentimentResult {
  const trimmed = (text ?? '').trim();
  if (trimmed.length === 0) {
    return { sentiment: 'NEUTRAL', hasText: false, negativeHits: [], positiveHits: [] };
  }
  const lower = trimmed.toLowerCase();
  const matchWords = (words: string[], res: Map<string, RegExp>) =>
    words.filter((w) => res.get(w)!.test(trimmed));
  const matchPhrases = (list: string[]) => list.filter((p) => lower.includes(p));

  const negativeHits = [...matchWords(NEG_WORDS, NEG_WORD_RES), ...matchPhrases(NEG_PHRASES)];
  const positiveHits = [...matchWords(POS_WORDS, POS_WORD_RES), ...matchPhrases(POS_PHRASES)];

  let sentiment: ReviewSentiment = 'NEUTRAL';
  if (negativeHits.length > positiveHits.length) sentiment = 'NEGATIVE';
  else if (positiveHits.length > negativeHits.length) sentiment = 'POSITIVE';
  // tie or zero hits: NEUTRAL — never claim a confident label from a wash.

  return { sentiment, hasText: true, negativeHits, positiveHits };
}

/**
 * The single Tier-A rule the autonomous loop uses: a high-star review may
 * auto-publish ONLY when its text (if any) carries no negative signal at
 * all. No text is fine (the star rating is the signal); mixed or negative
 * text always escalates to the owner.
 */
export function isAutoPostSafe(result: ReviewSentimentResult): boolean {
  return result.negativeHits.length === 0;
}
