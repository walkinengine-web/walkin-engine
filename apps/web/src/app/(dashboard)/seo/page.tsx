'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Search, Plus, RefreshCw } from 'lucide-react';
import { apiClient } from '@/lib/api';
import { useBusiness, PageHead, KpiCard, StatusPill, EmptyState, LoadingBlock, RefreshButton } from '@/components/dash/primitives';

export default function SeoPage() {
  const { business, loading: bizLoading } = useBusiness();
  const [overview, setOverview] = useState<any>(null);
  const [keywords, setKeywords] = useState<any[]>([]);
  const [provider, setProvider] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [newTerm, setNewTerm] = useState('');
  const [newIntent, setNewIntent] = useState('');
  const [adding, setAdding] = useState(false);
  // "Check your live rank" card — the customer pastes their GBP/Maps link +
  // the search they care about; the observation is persisted to their business.
  const [gbpUrl, setGbpUrl] = useState('');
  const [gbpTerm, setGbpTerm] = useState('');
  const [gbpBusy, setGbpBusy] = useState(false);
  const [gbpResult, setGbpResult] = useState<any>(null);
  const [gbpError, setGbpError] = useState('');

  async function runGbpCheck() {
    if (!business) return;
    setGbpBusy(true);
    setGbpError('');
    setGbpResult(null);
    try {
      const r: any = await apiClient.post(`/seo/rank/check-gbp/${business.id}`, {
        url: gbpUrl.trim() || undefined,
        term: gbpTerm.trim() || undefined,
      });
      setGbpResult(r?.data ?? r);
    } catch (e: any) {
      setGbpError(e?.response?.data?.message || 'Could not run the rank check right now.');
    } finally {
      setGbpBusy(false);
    }
  }

  const load = () => {
    if (!business) return;
    setLoading(true);
    Promise.allSettled([
      apiClient.get(`/seo/overview/${business.id}`).then((r: any) => setOverview(r?.data ?? null)),
      apiClient.get('/seo/keywords', { params: { businessId: business.id, limit: 50 } }).then((r: any) => setKeywords(r?.data || [])),
      apiClient.get('/seo/rank/provider-status').then((r: any) => setProvider(r?.data ?? r)).catch(() => setProvider(null)),
    ]).finally(() => setLoading(false));
  };

  useEffect(load, [business?.id]);

  async function trackAll() {
    setMsg('');
    try {
      // Returns raw { total, observed, notFound, errors } — positions are observed, never invented.
      const r: any = await apiClient.post(`/seo/rank/check-all/${business.id}`, {});
      const out = r?.total != null ? r : r?.data;
      setMsg(
        out?.total != null
          ? `Rank check complete: ${out.observed ?? 0} of ${out.total} keywords observed${out.errors ? `, ${out.errors} provider errors` : ''}. No provider configured, positions are only shown where actually observed.`
          : 'Rank check not available — a rank provider is not configured in this environment.',
      );
      load();
    } catch (e: any) {
      setMsg(e?.response?.data?.message || 'Rank check is not available without a configured rank provider.');
    }
  }

  async function addKeyword() {
    if (!newTerm.trim()) return;
    setAdding(true);
    setMsg('');
    try {
      await apiClient.post('/seo/keywords', { businessId: business.id, term: newTerm, intent: newIntent || 'SEARCH', isTracked: true });
      setNewTerm('');
      setNewIntent('');
      load();
      setMsg('Keyword added to tracking.');
    } catch (e: any) {
      setMsg(e?.response?.data?.message || 'Could not add the keyword.');
    } finally {
      setAdding(false);
    }
  }

  if (bizLoading) return <LoadingBlock />;
  if (!business)
    return (
      <div className="space-y-4">
        <PageHead title="Local SEO & Keywords" />
        <EmptyState title="No business yet" body="Complete onboarding first to track local keywords." />
      </div>
    );

  // Backend shape: { active: { provider, note }, dataforseo: { configured, authorized, note },
  //                  serper: { configured, note }, geoGrid: { available, provider, note } }
  // The ACTIVE provider is what runs checks today (Serper when SERPER_API_KEY is
  // set, else DataForSEO) — so "live" must be read from `active`, not DfS-only.
  const active = provider?.active;
  const df = provider?.dataforseo;
  const providerLive = !!(active ? active.provider : df?.configured && df?.authorized);

  return (
    <div className="space-y-4">
      <PageHead title="Local SEO & Keywords" sub="Explore search themes and improve local relevance.">
        <RefreshButton onRefresh={load} loading={loading} />
      </PageHead>

      {msg && <div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm">{msg}</div>}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Tracked keywords" value={overview?.trackedKeywords ?? '—'} foot={`of ${overview?.keywordCount ?? 0} total`} />
        <KpiCard label="Avg. difficulty" value={overview ? overview.avgDifficulty : '—'} foot="0–100 scale" />
        <KpiCard label="Rank snapshots" value={overview?.rankingCount ?? '—'} foot="positions captured" />
        <KpiCard label="Competitors tracked" value={overview?.competitorCount ?? '—'} foot="in your area" />
      </div>

      {/* Check your live rank — paste your GBP/Maps link, get a real observed position */}
      <Card>
        <CardHeader>
          <CardTitle>Check your live rank now</CardTitle>
          <p className="text-xs text-muted-foreground">
            Paste your Google Business Profile link (or just a search term) and we look for your place in the live
            local results — the observation is saved to your business.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={gbpUrl}
              onChange={(e) => setGbpUrl(e.target.value)}
              placeholder="Your Google Business Profile / Maps link (optional)"
              className="flex-1 rounded-md border border-input px-3 py-1.5 text-sm"
            />
            <input
              value={gbpTerm}
              onChange={(e) => setGbpTerm(e.target.value)}
              placeholder="What do customers search? e.g. pet shop near me"
              className="flex-1 rounded-md border border-input px-3 py-1.5 text-sm"
            />
            <button
              onClick={runGbpCheck}
              disabled={gbpBusy}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
            >
              <Search size={13} /> {gbpBusy ? 'Checking…' : 'Check my rank'}
            </button>
          </div>

          {gbpError && <p className="text-sm text-red-600">{gbpError}</p>}

          {gbpResult && (
            <div className="rounded-lg border p-3 text-sm">
              {gbpResult.status === 'OBSERVED' ? (
                <div className="flex items-center gap-3">
                  <span className="text-3xl font-black text-green-600">#{gbpResult.position}</span>
                  <div>
                    <p className="font-medium">
                      “{gbpResult.placeName}” observed at position #{gbpResult.position} for “{gbpResult.term}”.
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {gbpResult.message} Recorded to your tracked keywords just now.
                    </p>
                  </div>
                </div>
              ) : gbpResult.status === 'NOT_FOUND' ? (
                <div>
                  <p className="font-medium text-amber-600">Not in the top {gbpResult.depth} local results yet</p>
                  <p className="text-xs text-muted-foreground">{gbpResult.message}</p>
                </div>
              ) : (
                <div>
                  <p className="font-medium">{gbpResult.status}</p>
                  <p className="text-xs text-muted-foreground">{gbpResult.message}</p>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Keyword opportunities</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <input value={newTerm} onChange={(e) => setNewTerm(e.target.value)} placeholder="e.g. salon near me" className="w-48 rounded-md border border-input px-3 py-1.5 text-sm" />
              <input value={newIntent} onChange={(e) => setNewIntent(e.target.value)} placeholder="intent (search / purchase)" className="w-40 rounded-md border border-input px-3 py-1.5 text-sm" />
              <button onClick={addKeyword} disabled={adding} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">
                <Plus size={13} /> Track keyword
              </button>
            </div>

            {keywords.length === 0 ? (
              <EmptyState title="No keywords yet" body="Add the phrases your customers search for, or ask the AI assistant to find opportunities." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th className="py-2">Term</th>
                      <th>Intent</th>
                      <th>Position</th>
                      <th>Change</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {keywords.map((k: any) => (
                      <tr key={k.id} className="border-b last:border-0">
                        <td className="py-2 font-medium">{k.term}</td>
                        <td className="text-muted-foreground">{k.intent || '—'}</td>
                        <td>{k.position != null ? `#${k.position}` : 'not tracked'}</td>
                        <td>
                          {k.change == null ? '—' : <span className={k.change > 0 ? 'text-green-600' : k.change < 0 ? 'text-red-600' : ''}>{k.change > 0 ? '+' : ''}{k.change}</span>}
                        </td>
                        <td>{k.isTracked ? <StatusPill status="ACTIVE">Tracking</StatusPill> : <span className="text-xs text-muted-foreground">not tracked</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Rank tracking provider</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {providerLive ? (
              <div className="flex items-center gap-2 text-sm text-green-600"><Search size={14} /> Live rank data connected</div>
            ) : (
              <p className="text-sm text-muted-foreground">
                A licensed rank provider is not configured yet, so positions show only where we have observed them. No positions are invented.
              </p>
            )}
            {(active?.note ?? df?.note) && <p className="text-xs text-muted-foreground">{active?.note ?? df?.note}</p>}
            <button onClick={trackAll} className="w-full rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground">
              Run rank check on all keywords
            </button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
