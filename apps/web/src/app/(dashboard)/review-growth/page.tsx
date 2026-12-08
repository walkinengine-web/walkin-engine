'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { QrCode, Plus, Download, Pause, Play, BarChart3, Sparkles, Lightbulb, RefreshCw } from 'lucide-react';
import { apiClient } from '@/lib/api';
import { useBusiness, PageHead, KpiCard, StatusPill, EmptyState, LoadingBlock, RefreshButton } from '@/components/dash/primitives';

/**
 * GBP Review Growth Engine — the owner's dashboard surface.
 *
 * Reads the authed ReviewCampaignController + ReviewInsights/Keywords
 * services (tenant-scoped; foreign businessId → 404 via the interceptor).
 *
 * Honesty contract (mirrors the backend):
 *   - The funnel shows scans / landing / Google clicks as DISTINCT counts;
 *     "confirmed reviews" is a separate number sourced from the synced
 *     Google Review store — a click is never shown as a review.
 *   - QR destination status (RESOLVED/FALLBACK/CUSTOM/GATED) is surfaced so
 *     a Maps-search fallback is never misread as the official review page.
 *   - Keyword suggestions are PENDING recommendations; rank data appears
 *     only once a rank provider is live.
 */

interface Campaign {
  id: string;
  code: string;
  name: string;
  status: string;
  destinationStatus: string;
  destinationNote: string | null;
  reviewUrl: string | null;
  publicUrl: string;
  location?: { id: string; name?: string } | null;
  entitlements: {
    activeCampaigns: number;
    activeCampaignLimit: number | null;
    monthlyScans: number;
    monthlyScanLimit: number | null;
    aiWritingLimitPerDay: number | null;
  };
}

export default function ReviewGrowthPage() {
  const { business, loading: bizLoading } = useBusiness();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [insights, setInsights] = useState<any[]>([]);
  const [keywords, setKeywords] = useState<any>(null);
  const [analytics, setAnalytics] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [locations, setLocations] = useState<any[]>([]);
  const [newLocId, setNewLocId] = useState('');

  const load = useCallback(async () => {
    if (!business) return;
    setLoading(true);
    setMsg('');
    try {
      const [campRes, insRes, locRes] = await Promise.allSettled([
        apiClient.get('/review-campaigns', { params: { businessId: business.id } }),
        apiClient.get('/review-campaigns/insights', { params: { businessId: business.id, limit: 8 } }),
        apiClient.get('/locations', { params: { businessId: business.id, limit: 50 } }),
      ]);

      const camps: Campaign[] = campRes.status === 'fulfilled' ? (campRes.value?.data || []) : [];
      setCampaigns(camps);
      setInsights(insRes.status === 'fulfilled' ? (insRes.value?.data || []) : []);
      const locData = locRes.status === 'fulfilled' ? (locRes.value?.data || []) : [];
      setLocations(Array.isArray(locData) ? locData : locData?.items || []);

      // Load 30d analytics per campaign (bounded to the first 8).
      const rows = await Promise.all(
        camps.slice(0, 8).map(async (c) => {
          try {
            const r: any = await apiClient.get(`/review-campaigns/${c.id}/analytics`, { params: { range: '30d' } });
            return [c.id, r?.data ?? r] as const;
          } catch {
            return [c.id, null] as const;
          }
        }),
      );
      setAnalytics(Object.fromEntries(rows));
    } finally {
      setLoading(false);
    }
  }, [business?.id]);

  useEffect(() => {
    if (business?.id) load();
  }, [business?.id]);

  async function createCampaign() {
    if (!business) return;
    setBusy('create');
    setMsg('');
    try {
      await apiClient.post('/review-campaigns', {
        businessId: business.id,
        locationId: newLocId || null,
        name: newName.trim() || undefined,
      });
      setCreating(false);
      setNewName('');
      setNewLocId('');
      setMsg('Campaign created. Download its QR below.');
      await load();
    } catch (e: any) {
      setMsg(e?.response?.data?.message || 'Could not create the campaign.');
    } finally {
      setBusy(null);
    }
  }

  async function toggleStatus(c: Campaign) {
    setBusy(c.id);
    setMsg('');
    try {
      await apiClient.patch(`/review-campaigns/${c.id}`, { status: c.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' });
      await load();
    } catch (e: any) {
      setMsg(e?.response?.data?.message || 'Could not update the campaign.');
    } finally {
      setBusy(null);
    }
  }

  // The QR endpoints stream a binary / HTML sheet behind the JWT guard, so a
  // bare <a href> in a new tab would 401. Download through fetch with the
  // access token and trigger the browser save client-side.
  async function downloadQr(c: Campaign, format: 'svg' | 'png' | 'print') {
    setBusy(`qr-${c.id}`);
    setMsg('');
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;
      const base = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/api\/?$/, '');
      const res = await fetch(`${base}/review-campaigns/${c.id}/qr?format=${format}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const errBody: any = await res.json().catch(() => null);
        setMsg(errBody?.message || `QR download failed (${res.status}).`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = format === 'png' ? `review-qr-${c.code}.png` : format === 'svg' ? `review-qr-${c.code}.svg` : `review-qr-${c.code}-print.html`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMsg(format === 'print' ? 'Print sheet opened — use your browser’s Print → Save as PDF.' : `QR downloaded (${format.toUpperCase()}).`);
    } catch {
      setMsg('Could not download the QR right now — check the API is reachable.');
    } finally {
      setBusy(null);
    }
  }

  if (bizLoading) return <LoadingBlock />;
  if (!business)
    return (
      <div className="space-y-4">
        <PageHead title="Review Growth" />
        <EmptyState title="No business yet" body="Complete onboarding first, then review-QR campaigns will appear here." />
      </div>
    );

  const entitlements = campaigns[0]?.entitlements;
  const latestInsight = insights[0];

  return (
    <div className="space-y-4">
      <PageHead title="Review Growth" sub="Grow Google reviews with QR campaigns, honest analytics, and AI-assisted writing.">
        <RefreshButton onRefresh={load} loading={loading} />
      </PageHead>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Active campaigns" value={entitlements ? `${entitlements.activeCampaigns}${entitlements.activeCampaignLimit ? ` / ${entitlements.activeCampaignLimit}` : ''}` : '0'} foot={entitlements?.activeCampaignLimit ? 'plan limit' : 'no limit'} />
        <KpiCard
          label="Monthly scans"
          value={entitlements?.monthlyScans ?? '—'}
          foot={entitlements?.monthlyScanLimit ? `of ${entitlements.monthlyScanLimit} allowed` : 'no cap set'}
          tone={entitlements?.monthlyScanLimit && entitlements.monthlyScans >= entitlements.monthlyScanLimit ? 'down' : 'up'}
        />
        <KpiCard label="AI writing / day" value={entitlements?.aiWritingLimitPerDay ?? '—'} foot="customer polish requests" />
        <KpiCard
          label="Last weekly insight"
          value={latestInsight ? latestInsight.periodWeek : '—'}
          foot={latestInsight ? `${latestInsight.metrics?.reviewCount ?? 0} reviews that week` : 'insights appear once reviews sync'}
        />
      </div>

      {msg && <div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm">{msg}</div>}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="flex items-center gap-2">
            <QrCode size={16} /> QR Campaigns
          </CardTitle>
          <button onClick={() => setCreating((v) => !v)} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">
            <Plus size={13} /> New campaign
          </button>
        </CardHeader>
        <CardContent className="space-y-3">
          {creating && (
            <div className="rounded-lg border p-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Campaign name (optional)" className="rounded-md border border-input px-3 py-2 text-sm" />
                <select value={newLocId} onChange={(e) => setNewLocId(e.target.value)} className="rounded-md border border-input px-3 py-2 text-sm">
                  <option value="">No specific location</option>
                  {(locations || []).map((l: any) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              </div>
              <div className="mt-2 flex gap-2">
                <button onClick={createCampaign} disabled={busy === 'create'} className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">
                  {busy === 'create' ? <RefreshCw size={12} className="animate-spin" /> : 'Create'}
                </button>
                <button onClick={() => setCreating(false)} className="rounded-md border px-3 py-1.5 text-xs">Cancel</button>
              </div>
            </div>
          )}

          {campaigns.length === 0 ? (
            <EmptyState title="No campaigns yet" body="Create a review-QR campaign to invite your customers to leave a Google review." />
          ) : (
            campaigns.map((c) => {
              const a = analytics[c.id];
              return (
                <div key={c.id} className="rounded-lg border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{c.name}</span>
                        <StatusPill status={c.status}>{c.status}</StatusPill>
                        <StatusPill status={c.destinationStatus}>{c.destinationStatus}</StatusPill>
                      </div>
                      {c.location?.name && <p className="mt-1 text-xs text-muted-foreground">Location: {c.location.name}</p>}
                      {c.destinationNote && <p className="mt-1 text-xs text-amber-600">{c.destinationNote}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button onClick={() => downloadQr(c, 'png')} disabled={busy === `qr-${c.id}`} className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs disabled:opacity-50">
                        <Download size={12} /> PNG
                      </button>
                      <button onClick={() => downloadQr(c, 'svg')} disabled={busy === `qr-${c.id}`} className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs disabled:opacity-50">
                        <Download size={12} /> SVG
                      </button>
                      <button onClick={() => downloadQr(c, 'print')} disabled={busy === `qr-${c.id}`} className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs disabled:opacity-50">
                        <Download size={12} /> Print sheet
                      </button>
                      <button onClick={() => toggleStatus(c)} disabled={busy === c.id} className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs">
                        {c.status === 'ACTIVE' ? <Pause size={12} /> : <Play size={12} />} {c.status === 'ACTIVE' ? 'Pause' : 'Activate'}
                      </button>
                    </div>
                  </div>

                  {a ? (
                    <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Metric label="Scans" value={a.scans} />
                      <Metric label="Landing visits" value={a.landings} />
                      <Metric label="Google link clicks" value={a.googleClicks} note="a click, not a review" />
                      <Metric label="Confirmed reviews" value={a.confirmedPublishedReviews} note="from Google, in range" />
                    </div>
                  ) : (
                    <p className="mt-3 text-xs text-muted-foreground">No analytics yet for this campaign in the last 30 days.</p>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 size={16} /> Weekly review insights
            </CardTitle>
          </CardHeader>
          <CardContent>
            {insights.length === 0 ? (
              <EmptyState title="No insights yet" body="The weekly insight job runs automatically once reviews are synced. You’ll see honest sentiment + topic summaries here." />
            ) : (
              <div className="space-y-2">
                {insights.map((i: any) => {
                  const m = i.metrics || {};
                  const sd = i.sentimentDistribution || {};
                  return (
                    <div key={i.id} className="rounded-lg border p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">Week {i.periodWeek}</span>
                        <span className="text-xs text-muted-foreground">{m.reviewCount ?? 0} reviews{m.responseRate != null ? ` · ${m.responseRate}% responded` : ''}</span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs">
                        <span className="rounded bg-green-100 px-2 py-0.5 text-green-700">{sd.POSITIVE ?? 0} positive</span>
                        <span className="rounded bg-red-100 px-2 py-0.5 text-red-700">{sd.NEGATIVE ?? 0} negative</span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-600">{sd.NEUTRAL ?? 0} neutral</span>
                      </div>
                      {(i.topics?.praised?.length > 0 || i.topics?.complained?.length > 0) && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          {i.topics?.praised?.length > 0 && <>Praised: {i.topics.praised.slice(0, 4).join(', ')} </>}
                          {i.topics?.complained?.length > 0 && <span className="text-red-600">Complained: {i.topics.complained.slice(0, 4).join(', ')}</span>}
                        </p>
                      )}
                      {i.summary ? (
                        <p className="mt-2 text-xs italic text-muted-foreground">“{i.summary}”</p>
                      ) : (
                        <p className="mt-2 text-xs text-muted-foreground">Summary unavailable (no AI provider configured) — the counts above are the honest totals.</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Lightbulb size={16} /> Keyword opportunities
            </CardTitle>
          </CardHeader>
          <CardContent>
            {keywords && Array.isArray(keywords.suggestions) && keywords.suggestions.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  {keywords.created} new recommendation{keywords.created !== 1 ? 's' : ''} saved as PENDING.
                  {keywords.llmRefined ? ' Refined by AI.' : ' Deterministic from your profile.'} Approve them on the SEO dashboard to start tracking.
                </p>
                <div className="flex flex-wrap gap-2">
                  {keywords.suggestions.map((s: any) => (
                    <span key={s.term} className="rounded-full border px-2.5 py-1 text-xs">
                      <span className="font-medium">{s.term}</span>
                      <span className="ml-1 text-muted-foreground">{s.tier.toLowerCase()}</span>
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <EmptyState title="No keyword suggestions yet" body="Generate a tiered set of local-SEO keyword opportunities from your business profile. They’re saved as PENDING recommendations — no ranking claims until a rank provider is live." />
                <button
                  onClick={async () => {
                    if (!business) return;
                    setBusy('kw');
                    setMsg('');
                    try {
                      const r: any = await apiClient.post('/review-campaigns/keywords', { useLlm: false }, { params: { businessId: business.id } });
                      setKeywords(r?.data ?? r);
                    } catch (e: any) {
                      setMsg(e?.response?.data?.message || 'Could not generate keyword suggestions.');
                    } finally {
                      setBusy(null);
                    }
                  }}
                  disabled={busy === 'kw'}
                  className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                >
                  <Sparkles size={13} /> {busy === 'kw' ? 'Generating…' : 'Generate keyword opportunities'}
                </button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Metric({ label, value, note }: { label: string; value: number | null | undefined; note?: string }) {
  return (
    <div className="rounded-lg bg-muted/40 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{value ?? 0}</p>
      {note && <p className="text-[11px] text-muted-foreground">{note}</p>}
    </div>
  );
}
