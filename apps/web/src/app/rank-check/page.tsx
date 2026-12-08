'use client';

import { useState } from 'react';
import { MarketingLayout } from '@/components/landing/marketing-layout';
import { apiClient } from '@/lib/api';
import { StarIcon, SearchIcon, MapPinIcon } from '@/components/landing/icons';
import Link from 'next/link';

type Status =
  | 'OBSERVED'
  | 'NOT_FOUND'
  | 'PROVIDER_ERROR'
  | 'PROVIDER_UNAVAILABLE'
  | 'NEEDS_DETAILS'
  | 'UNRESOLVED_LOCATION';

interface Result {
  status: Status;
  term: string;
  placeName: string | null;
  center: { latitude: number; longitude: number } | null;
  position: number | null;
  topResults: Array<{ rank: number; name: string; rating: number | null; reviewCount: number | null }>;
  provider: string | null;
  message: string;
}

function StarRow({ rating }: { rating: number | null }) {
  if (rating == null) return null;
  return (
    <span className="flex items-center gap-1 text-[12px] font-semibold text-wink-ink">
      <StarIcon className="h-3.5 w-3.5 fill-wink-orange text-wink-orange" />
      {rating.toFixed(1)}
    </span>
  );
}

export default function RankCheckPage() {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [term, setTerm] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');

  const run = async () => {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const res: any = await apiClient.post('/public/rank/check', {
        url: url.trim() || undefined,
        name: name.trim() || undefined,
        term: term.trim() || undefined,
      });
      setResult(res);
    } catch (e: any) {
      setError(e?.response?.data?.message || 'The rank check could not be completed right now. Please try again in a moment.');
    } finally {
      setBusy(false);
    }
  };

  const found = result?.status === 'OBSERVED';
  const notFound = result?.status === 'NOT_FOUND';

  return (
    <MarketingLayout
      eyebrow="Free Local Rank Check"
      title="See where you really rank — on Google."
      subtitle="Paste your Google Business Profile link and the search you care about. We look for your place inside the live local results and show you exactly where you sit — no sign-up, no card."
    >
      <div className="space-y-6">
        {/* The checker card */}
        <div className="wink-card p-6 sm:p-8">
          <div className="grid gap-5 sm:grid-cols-3">
            <label className="sm:col-span-2">
              <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-bold text-wink-ink">
                <MapPinIcon className="h-4 w-4 text-wink-lime2" /> Your Google Business Profile link
              </span>
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://maps.google.com/maps/place/Your+Business+…"
                className="h-11 w-full rounded-xl border border-[#d9dfd0] bg-white px-3.5 text-[14px] text-wink-ink outline-none transition-colors focus:border-wink-lime2 focus:ring-2 focus:ring-wink-lime/30"
              />
              <span className="mt-1.5 block text-[12px] text-neutral-500">
                From the address bar on your phone or desktop — the shareable Maps place link.
              </span>
            </label>
            <label>
              <span className="mb-1.5 block text-[13px] font-bold text-wink-ink">Your business name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Dream Tails Pet Shop"
                className="h-11 w-full rounded-xl border border-[#d9dfd0] bg-white px-3.5 text-[14px] text-wink-ink outline-none transition-colors focus:border-wink-lime2 focus:ring-2 focus:ring-wink-lime/30"
              />
            </label>
          </div>
          <label className="mt-5 block">
            <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-bold text-wink-ink">
              <SearchIcon className="h-4 w-4 text-wink-lime2" /> What do customers search?
            </span>
            <div className="flex gap-3">
              <input
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !busy && run()}
                placeholder="e.g. “pet shop near me” or “salon in Andheri”"
                className="h-11 flex-1 rounded-xl border border-[#d9dfd0] bg-white px-3.5 text-[14px] text-wink-ink outline-none transition-colors focus:border-wink-lime2 focus:ring-2 focus:ring-wink-lime/30"
              />
              <button onClick={run} disabled={busy} className="wink-btn shrink-0 disabled:opacity-60">
                {busy ? 'Checking…' : 'Check my rank'}
              </button>
            </div>
          </label>

          {error && (
            <p className="mt-4 rounded-xl bg-wink-soft p-3 text-[13px] font-semibold text-neutral-600">{error}</p>
          )}
        </div>

        {/* Result */}
        {result && !error && (
          <div className="wink-card p-6 sm:p-8">
            {found && (
              <div className="flex flex-wrap items-center gap-6">
                <div>
                  <p className="text-[12px] font-extrabold uppercase tracking-wider text-wink-lime2">You rank</p>
                  <p className="text-5xl font-black text-wink-ink">#{result.position}</p>
                  <p className="mt-1 text-[13px] text-neutral-500">
                    for “{result.term}” · just now, near you
                  </p>
                </div>
                <p className="max-w-md flex-1 text-[14px] leading-relaxed text-neutral-600">{result.message}</p>
              </div>
            )}
            {(found || notFound) && result.topResults.length > 0 && (
              <div className="mt-6">
                <p className="mb-2 text-[12px] font-extrabold uppercase tracking-wider text-neutral-500">
                  Who else is in the local results
                </p>
                <ol className="space-y-2">
                  {result.topResults.map((r) => {
                    const isYou = found && result!.position === r.rank;
                    return (
                      <li
                        key={r.rank}
                        className={`flex items-center gap-3 rounded-xl p-3 ${isYou ? 'bg-wink-lime/15 ring-1 ring-wink-lime' : 'bg-wink-soft'}`}
                      >
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white text-[13px] font-black text-wink-ink ring-1 ring-[#e5e9dc]">
                          {r.rank}
                        </span>
                        <span className="flex-1 truncate text-[14px] font-bold text-wink-ink">
                          {r.name}
                          {isYou && <span className="ml-2 rounded-full bg-wink-lime px-2 py-0.5 text-[10px] font-extrabold text-wink-ink">YOU</span>}
                        </span>
                        <StarRow rating={r.rating} />
                        {r.reviewCount != null && (
                          <span className="text-[12px] text-neutral-400">({r.reviewCount} reviews)</span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
            {!found && !notFound && (
              <div>
                <p className="text-[16px] font-extrabold text-wink-ink">
                  {result.status === 'NEEDS_DETAILS' && 'Almost there — one more detail'}
                {result.status === 'UNRESOLVED_LOCATION' && 'We need your location'}
                {result.status === 'PROVIDER_UNAVAILABLE' && 'This check needs a live rank source'}
                {result.status === 'PROVIDER_ERROR' && 'That check could not be observed'}
                </p>
                <p className="mt-2 text-[14px] leading-relaxed text-neutral-600">{result.message}</p>
                <Link href="/register" className="wink-btn mt-5">
                  Or start your free trial — we run this for you, automatically
                </Link>
              </div>
            )}
            {notFound && (
              <p className="mt-5 text-[13px] leading-relaxed text-neutral-500">
                Not appearing yet is a signal, not a judgement — it means there is real room to improve, and a
                structured plan fills it. See exactly what we would do:
              </p>
            )}
          </div>
        )}

        {/* Why + CTA */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="wink-card p-6">
            <h3 className="text-[15px] font-extrabold text-wink-ink">Why does it matter where you sit?</h3>
            <p className="mt-2 text-[14px] leading-relaxed text-neutral-600">
              Most local customers don&apos;t page past the first results. The top of the Google map pack is where
              calls, directions and bookings start. Your position there is the single clearest number of how
              discoverable you are.
            </p>
          </div>
          <div className="wink-card p-6">
            <h3 className="text-[15px] font-extrabold text-wink-ink">What happens after the check</h3>
            <p className="mt-2 text-[14px] leading-relaxed text-neutral-600">
              In WalkIn Engine this number is tracked every week, so you watch it move — and the AI team runs the
              plan that moves it: profile completion, review replies, weekly posts and local keywords.
            </p>
          </div>
        </div>
      </div>
    </MarketingLayout>
  );
}
