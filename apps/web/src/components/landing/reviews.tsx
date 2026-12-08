'use client';

import { CheckIcon, StarIcon, MessageCircleIcon } from './icons';
import { Reveal, SectionHead } from './primitives';
import { REPUTATION_POINTS, REVIEWS_SAMPLE } from './data';

const SENTIMENT_COLORS: Record<number, string> = {
  5: '#C6F432',
  4: '#8DBB00',
  3: '#FF8B35',
  1: '#FF5A3C',
};

export function Reviews() {
  return (
    <section id="reviews" className="bg-white py-16 sm:py-20">
      <div className="wink-container grid grid-cols-1 items-center gap-10 lg:grid-cols-2">
        <Reveal>
          <p className="wink-eyebrow mb-3">Reputation &amp; Reviews</p>
          <h2 className="wink-h2 text-3xl sm:text-4xl">
            Build Trust. Stay Consistent.
            <br /> Get Noticed.
          </h2>
          <ul className="mt-6 space-y-3">
            {REPUTATION_POINTS.map((p) => (
              <li key={p} className="flex items-start gap-2.5 text-[14px] font-medium text-wink-ink">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-wink-lime">
                  <CheckIcon className="h-3 w-3 text-wink-ink" />
                </span>
                {p}
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal delay={120}>
          <div className="wink-card p-6">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-3xl font-black text-wink-ink">4.6</p>
                <div className="mt-1 flex gap-0.5" aria-label="4.6 out of 5 stars, illustrative">
                  {[0, 1, 2, 3].map((i) => (
                    <StarIcon key={i} className="h-4 w-4 fill-wink-orange text-wink-orange" />
                  ))}
                  <StarIcon className="h-4 w-4 text-neutral-300" />
                </div>
              </div>
              <span className="rounded-full bg-wink-soft px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-neutral-500">
                Illustrative
              </span>
            </div>
            <p className="mt-1 text-xs text-neutral-500">Sample sentiment breakdown — sample values, not live review data.</p>

            <div className="mt-5 space-y-3">
              {REVIEWS_SAMPLE.map((r) => (
                <div key={r.stars} className="flex items-center gap-3 text-[13px]">
                  <span className="w-14 shrink-0 font-bold text-neutral-600">
                    {r.label} <span className="text-neutral-400">({r.pct}%)</span>
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-wink-soft">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${r.pct}%`, background: SENTIMENT_COLORS[r.stars] ?? '#FF8B35' }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 flex items-center gap-3 rounded-2xl bg-wink-soft p-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-wink-lime text-wink-ink">
                <MessageCircleIcon className="h-5 w-5" />
              </span>
              <p className="text-[12px] leading-snug text-neutral-600">
                <span className="font-bold text-wink-ink">AI-drafted reply:</span> “Thanks for the
                kind words! We're glad you enjoyed your visit — come back anytime.”
                <span className="ml-1 font-semibold text-wink-lime2">Always needs your approval before sending.</span>
              </p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
