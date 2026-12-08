'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { MarketingLayout } from '@/components/landing/marketing-layout';
import { apiClient } from '@/lib/api';

/**
 * Public, pre-auth customer page for review-QR campaigns (GBP Review Growth
 * Engine, spec Phase 4/5/15). Mobile-first: the customer scanned a printed QR,
 * so this is almost always a phone.
 *
 * Honesty contract (mirrors the backend):
 *   - The "Write a Google review" button opens the campaign's Google
 *     destination. A FALLBACK destination is a labeled Maps-search link —
 *     this page says so; it is never presented as "your reviews page".
 *   - A link tap is a click, not a published review. Nothing here claims
 *     otherwise.
 *   - The optional AI-polish box edits for grammar/clarity/translation only
 *     (the backend refuses sentiment flips). It never posts anything; the
 *     review is written by the customer, in Google, by the customer.
 *
 * Reads (public, no auth): GET /public/r/{code}/meta, POST /public/r/{code}/event,
 * POST /public/r/{code}/polish — all @Public() routes of the ReviewPublicController.
 */

type Destination = 'RESOLVED' | 'FALLBACK' | 'CUSTOM' | 'GATED';

interface CampaignMeta {
  code: string;
  campaignName: string;
  cta: string;
  logoUrl: string | null;
  showBusinessName: boolean;
  destinationStatus: Destination;
  destinationNote: string | null;
  reviewUrl: string | null;
  status: string;
  businessName?: string;
}

function deviceLabel(): string {
  if (typeof window === 'undefined') return 'unknown';
  return /Mobi|Android|iPhone|iPad/i.test(window.navigator.userAgent) ? 'mobile' : 'desktop';
}

export default function ReviewQrLandingPage() {
  const { code } = useParams<{ code: string }>();
  const [meta, setMeta] = useState<CampaignMeta | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);

  const [reviewText, setReviewText] = useState('');
  const [polishBusy, setPolishBusy] = useState(false);
  const [polishResult, setPolishResult] = useState<string | null>(null);
  const [polishError, setPolishError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res: any = await apiClient.get(`/public/r/${code}/meta`, {
          params: { device: deviceLabel(), src: 'qr' },
        });
        if (cancelled) return;
        setMeta(res?.data ?? res ?? null);
      } catch {
        if (!cancelled) setNotFound(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [code]);

  const src = useMemo(() => (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('src') ?? 'qr' : 'qr'), []);

  function recordAction(type: 'GOOGLE_CLICK' | 'COPY') {
    apiClient
      .post(`/public/r/${code}/event`, { type, device: deviceLabel(), src })
      .catch(() => undefined); // best-effort; never blocks the customer
  }

  async function openGoogleReview() {
    if (!meta?.reviewUrl) return;
    recordAction('GOOGLE_CLICK');
    window.open(meta.reviewUrl, '_blank', 'noopener');
  }

  async function copyReview() {
    const text = (reviewText || polishResult || '').trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      recordAction('COPY');
      setPolishError(null);
    } catch {
      setPolishError('Copy failed — long-press the text and select “Copy” instead.');
    }
  }

  async function polishReview() {
    const text = reviewText.trim();
    if (!text || polishBusy) return;
    setPolishBusy(true);
    setPolishResult(null);
    setPolishError(null);
    try {
      const res: any = await apiClient.post(`/public/r/${code}/polish`, { text });
      const body = res?.data ?? res ?? {};
      if (body.ok && body.text) {
        setPolishResult(body.text);
      } else if (body.status === 'QUOTA_EXCEEDED') {
        setPolishError(body.note || 'The AI writing limit for today is reached — your text is unchanged.');
      } else {
        setPolishError(body.note || 'AI polish is unavailable — your original text stays as you wrote it.');
      }
    } catch {
      setPolishError('AI polish is unavailable right now — your original text stays exactly as you wrote it.');
    } finally {
      setPolishBusy(false);
    }
  }

  const finalText = (polishResult || reviewText || '').trim();
  const destinationNote =
    meta?.destinationStatus === 'FALLBACK'
      ? 'We could not find your business’s direct Google review page — this opens a Google Maps search for your business instead.'
      : meta?.destinationStatus === 'GATED'
        ? 'The review destination for this business is not configured yet, so the button is disabled until the owner sets it up.'
        : null;

  return (
    <MarketingLayout eyebrow="Share your experience" title={meta?.campaignName || 'Your feedback matters'} subtitle="A minute of your time helps your local business.">
      <div className="mx-auto max-w-md space-y-5">
        {loading && (
          <div className="rounded-xl border p-6 text-center text-sm text-slate-500">Loading…</div>
        )}

        {!loading && notFound && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center">
            <p className="text-sm font-semibold text-slate-700">This review link is not active.</p>
            <p className="mt-2 text-sm text-slate-500">
              Please check the QR code, or ask the business to share a fresh one.
            </p>
          </div>
        )}

        {!loading && !notFound && meta && (
          <>
            {meta.showBusinessName && meta.businessName && (
              <p className="text-center text-xs uppercase tracking-wide text-slate-500">
                {meta.businessName}
              </p>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-slate-900">{meta.cta || 'Share your experience'}</h2>
              <p className="mt-1 text-sm text-slate-500">
                Tell us what you liked or what we can improve — and tap the button below to post it on Google.
              </p>

              {destinationNote && (
                <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">{destinationNote}</p>
              )}

              <button
                onClick={openGoogleReview}
                disabled={!meta.reviewUrl || meta.status !== 'ACTIVE'}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span aria-hidden>★</span>
                {meta.reviewUrl ? 'Write a Google review' : 'Review destination unavailable'}
              </button>
              <p className="mt-2 text-center text-xs text-slate-400">
                Opens in a new tab. Your review goes to Google — we only help you get there.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-900">Optional: polish your words</h3>
              <p className="mt-1 text-xs text-slate-500">
                Grammar and clarity only — your words, your rating, your decision. Nothing is posted automatically.
              </p>
              <textarea
                value={reviewText}
                onChange={(e) => { setReviewText(e.target.value); setPolishResult(null); }}
                rows={4}
                placeholder="What was your experience?"
                className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
              {polishResult && (
                <div className="mt-3 rounded-lg bg-blue-50 p-3">
                  <p className="text-xs font-semibold text-blue-700">Polished for clarity:</p>
                  <p className="mt-1 text-sm text-slate-800">{polishResult}</p>
                </div>
              )}
              {polishError && (
                <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">{polishError}</p>
              )}
              <div className="mt-3 flex gap-2">
                <button
                  onClick={polishReview}
                  disabled={!reviewText.trim() || polishBusy}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
                >
                  {polishBusy ? 'Polishing…' : 'Polish my text'}
                </button>
                <button
                  onClick={copyReview}
                  disabled={!finalText}
                  className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Copy
                </button>
              </div>
            </div>

            <p className="text-center text-xs text-slate-400">
              Private — your device IP is not stored. You decide what to write and where to post it.
            </p>
          </>
        )}
      </div>
    </MarketingLayout>
  );
}
