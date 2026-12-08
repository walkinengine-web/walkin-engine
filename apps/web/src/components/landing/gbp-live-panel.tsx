'use client';

import { useEffect, useState } from 'react';
import { StarIcon, MessageCircleIcon, CheckIcon } from './icons';

/**
 * GbpLivePanel — an animated "GBP agents working" preview card.
 * Shows a simulated live activity feed on a Google Business Profile:
 *  - rotating review with an auto-replied status,
 *  - a publishing post with a looping progress bar,
 *  - a counting "local searches" KPI,
 *  - a "currently optimizing" keyword ticker with a spinner.
 *
 * Purely illustrative (no real GBP data). All motion is CSS + a light timer.
 *
 * Replaces the static GrowthDashboard card in the hero visual.
 */

const REVIEWS = [
  { name: 'A. Sharma', rating: 5, quote: 'Great service, will recommend.', agent: 'replied · 2m ago' },
  { name: 'K. Verma', rating: 5, quote: 'Very professional team.', agent: 'replied · 8m ago' },
  { name: 'R. Nair', rating: 4, quote: 'Good food, quick.', agent: 'replied · 12m ago' },
];

const KEYWORDS = [
  'salon near me',
  'best hair salon mumbai',
  'hair spa mumbai',
  'haircut near me',
  'hair coloring mumbai',
];

/** Real Google "G" logo (official 4-color mark), used by the GBP mock UIs. */
export function GbpMark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center ${className}`}>
      <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden>
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.9 6.16C12.43 13.12 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.44-4.58H24v9.02h12.94c-.58 2.9-2.78 5.37-5.99 6.58l7.59 5.92c4.42-3.27 7.44-8.89 7.44-15.94z" />
        <path fill="#FBBC05" d="M24 48c6.48 0 11.93-2.13 15.85-5.81l-7.59-5.92C31.13 33.81 27.74 35 24 35c-5.78 0-10.7-3.87-12.49-9.1l-7.94 6.16C6.49 43.61 14.61 48 24 48z" />
        <path fill="#34A853" d="M11.51 25.89C9.72 20.62 12.22 13.12 18.05 9.7l-7.59-5.92C2.56 7.42 0 13.22 0 24c0 5.94 1.96 11.39 5.24 15.55l7.27-5.48c-.39-1-.51-2.1-.51-3.18z" />
      </svg>
    </span>
  );
}

export function GbpLivePanel({ className = '' }: { className?: string }) {
  const [reviewIdx, setReviewIdx] = useState(0);
  const [kwIdx, setKwIdx] = useState(0);
  const [searches, setSearches] = useState(1284);

  // Rotate the active review
  useEffect(() => {
    const t = setInterval(() => setReviewIdx((i) => (i + 1) % REVIEWS.length), 2600);
    return () => clearInterval(t);
  }, []);

  // Rotate the "keyword being optimized" ticker
  useEffect(() => {
    const t = setInterval(() => setKwIdx((i) => (i + 1) % KEYWORDS.length), 2200);
    return () => clearInterval(t);
  }, []);

  // Ticking "local searches" counter
  useEffect(() => {
    const t = setInterval(() => setSearches((n) => n + Math.ceil(Math.random() * 6)), 900);
    return () => clearInterval(t);
  }, []);

  const review = REVIEWS[reviewIdx];

  return (
    <div className={`wink-card w-full max-w-[360px] overflow-hidden p-4 ${className}`}>
      {/* Header row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <GbpMark />
          <span className="text-xs font-extrabold tracking-tight text-wink-ink">Google Business Profile</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-wink-lime opacity-70" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-wink-lime" />
          </span>
          <span className="text-[10px] font-bold uppercase tracking-wide text-wink-lime2">Live</span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        {/* Reviews card (rotating) */}
        <div className="col-span-2 flex items-start gap-3 rounded-xl bg-wink-soft p-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-xs font-extrabold text-wink-ink">
            {review.name.charAt(0)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-wink-ink">{review.name}</p>
              <div className="flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map((s) => (
                  <StarIcon key={s} className={`h-3 w-3 ${s <= review.rating ? 'text-wink-orange' : 'text-neutral-300'}`} />
                ))}
              </div>
            </div>
            <p className="mt-0.5 line-clamp-1 text-[11px] leading-snug text-neutral-600">“{review.quote}”</p>
            <div className="mt-1.5 flex items-center gap-1 text-[10px] font-semibold text-wink-lime2">
              <MessageCircleIcon className="h-3 w-3" />
              AI {review.agent}
            </div>
          </div>
        </div>

        {/* Publishing post */}
        <div className="rounded-xl bg-white p-3 ring-1 ring-wink-ink/5">
          <div className="flex items-center justify-between text-[11px] font-bold text-wink-ink">
            <span>Publishing post</span>
            <span className="text-wink-lime2">· 2 photos</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-wink-soft">
            <div className="h-full rounded-full bg-wink-lime wink-progress" />
          </div>
          <div className="mt-2 text-[10px] font-semibold text-neutral-500">Scheduled to your GBP</div>
        </div>

        {/* Local searches KPI */}
        <div className="rounded-xl bg-white p-3 ring-1 ring-wink-ink/5">
          <div className="text-[11px] font-bold text-wink-ink">Local searches</div>
          <div className="mt-1 text-2xl font-extrabold tracking-tight text-wink-ink tabular-nums">{searches.toLocaleString()}</div>
          <div className="mt-1 text-[10px] font-semibold text-wink-lime2">▲ +14% this week</div>
        </div>
      </div>

      {/* Optimizer ticker */}
      <div className="mt-3 flex items-center gap-3 rounded-xl bg-wink-soft p-3">
        <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white">
          <span className="wink-spin absolute h-7 w-7 rounded-full border-2 border-wink-lime/30 border-t-wink-lime" />
          <span className="text-[10px] font-extrabold text-wink-lime2">AI</span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">Optimizing for</div>
          <div key={kwIdx} className="text-sm font-extrabold text-wink-ink">
            {KEYWORDS[kwIdx]}
          </div>
        </div>
        <div className="flex items-center gap-1 rounded-full bg-white px-2 py-1 text-[10px] font-extrabold text-wink-lime2">
          <CheckIcon className="h-3 w-3" />
          in progress
        </div>
      </div>

      {/* Footnote */}
      <p className="mt-3 text-[9px] leading-snug text-neutral-400">
        Illustrative preview — sample activity to show what your AI team does on your GBP.
      </p>
    </div>
  );
}
