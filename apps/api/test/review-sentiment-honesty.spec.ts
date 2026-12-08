import { classifyReviewSentiment, isAutoPostSafe } from '../src/reputation/review-sentiment';

// §2 item 1 — the deterministic review-sentiment classifier honesty:
//   - no text → no claim (NEUTRAL, hasText:false)
//   - a tie or no hits → NEUTRAL, never a confident label
//   - negative text wins over positive text (strict majority)
//   - the Tier-A auto-post guard: ANY negative hit blocks auto-publish,
//     no matter the star rating (the owner stays the backstop)
describe('classifyReviewSentiment (Quality: §2.1 sentiment) — determinism + honesty', () => {
  it('empty / null / whitespace text → NEUTRAL with no claim and no hits', () => {
    for (const t of [null, undefined, '', '   ']) {
      const r = classifyReviewSentiment(t);
      expect(r.sentiment).toBe('NEUTRAL');
      expect(r.hasText).toBe(false);
      expect(r.negativeHits).toHaveLength(0);
      expect(r.positiveHits).toHaveLength(0);
      expect(isAutoPostSafe(r)).toBe(true); // no negative signal to block on
    }
  });

  it('clearly positive text → POSITIVE, with the exact hits reported', () => {
    const r = classifyReviewSentiment('Absolutely wonderful service and a clean, friendly team.');
    expect(r.sentiment).toBe('POSITIVE');
    expect(r.hasText).toBe(true);
    expect(r.negativeHits).toHaveLength(0);
    expect(r.positiveHits).toEqual(expect.arrayContaining(['wonderful', 'clean', 'friendly']));
  });

  it('clearly negative text → NEGATIVE, with the exact hits reported', () => {
    const r = classifyReviewSentiment('Terrible experience. Rude staff and a total mess.');
    expect(r.sentiment).toBe('NEGATIVE');
    expect(r.negativeHits).toEqual(expect.arrayContaining(['terrible', 'rude', 'total mess']));
  });

  it('a tie (one positive, one negative hit) → NEUTRAL, never a confident label', () => {
    const r = classifyReviewSentiment('Great price but terrible service.');
    expect(r.sentiment).toBe('NEUTRAL');
  });

  it('multi-word negative phrases match even without word-boundary help', () => {
    const r = classifyReviewSentiment('Would not recommend, a real waste of money.');
    expect(r.negativeHits).toEqual(expect.arrayContaining(['not recommend', 'waste of money']));
    expect(r.sentiment).toBe('NEGATIVE');
  });

  it('word boundaries: "great" is not matched inside "grateful" or "grate"', () => {
    const r = classifyReviewSentiment('a grateful visit, the grate of the day was fine');
    expect(r.positiveHits.filter((h) => h === 'great')).toHaveLength(0);
    // And a clean "great" still matches:
    expect(classifyReviewSentiment('great job!').positiveHits).toContain('great');
  });

  it('a mixed high-star text with a negative phrase → NEGATIVE label, and the auto-post guard trips on the hit', () => {
    const r = classifyReviewSentiment('Five stars for the parking, but the grooming was awful and I will never come back.');
    expect(r.sentiment).toBe('NEGATIVE'); // awful + never + "never come back" beat "five star(s)"
    expect(isAutoPostSafe(r)).toBe(false); // guard blocks auto-publish regardless of stars
  });

  it('isAutoPostSafe: any negative hit → false; clean / no-text → true', () => {
    expect(isAutoPostSafe(classifyReviewSentiment('Loved it'))).toBe(true);
    expect(isAutoPostSafe(classifyReviewSentiment('Great, but the parking was a hassle. Avoid the weekend rush.'))).toBe(false);
    expect(isAutoPostSafe(classifyReviewSentiment(null))).toBe(true);
  });
});
