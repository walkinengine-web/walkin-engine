'use client';

import { useEffect, useState, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiClient } from '@/lib/api';
import { useBusiness, PageHead, KpiCard, EmptyState, LoadingBlock, RefreshButton } from '@/components/dash/primitives';

export default function AnalyticsPage() {
  const { business, loading: bizLoading } = useBusiness();
  const [agentPerf, setAgentPerf] = useState<any[]>([]);
  const [gbp, setGbp] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(() => {
    if (!business) return;
    setLoading(true);
    Promise.allSettled([
      apiClient.get(`/analytics/agents/${business.id}`).then((r: any) => setAgentPerf(r?.data || [])).catch(() => setAgentPerf([])),
      apiClient.get('/integrations/google-business/live').then((r: any) => setGbp(r?.data ?? null)).catch(() => setGbp(null)),
    ]).finally(() => setLoading(false));
  }, [business?.id]);

  useEffect(() => { void load(); }, [load]);

  if (bizLoading) return <LoadingBlock />;
  if (!business)
    return (
      <div className="space-y-4">
        <PageHead title="Analytics & Reports" />
        <EmptyState title="No business yet" body="Complete onboarding first to see performance." />
      </div>
    );

  const totals = gbp?.performance?.totals;

  return (
    <div className="space-y-4">
      <PageHead title="Analytics & Reports" sub="Combine connected performance and agent work signals.">
        <RefreshButton onRefresh={load} loading={loading} />
      </PageHead>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Profile views" value={totals ? totals.totalImpressions.toLocaleString() : '—'} foot="live GBP, when connected" />
        <KpiCard label="Website clicks" value={totals ? totals.websiteClicks.toLocaleString() : '—'} />
        <KpiCard label="Calls" value={totals ? totals.callClicks.toLocaleString() : '—'} />
        <KpiCard label="Directions requested" value={totals ? totals.directionRequests.toLocaleString() : '—'} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Agent work</CardTitle>
          </CardHeader>
          <CardContent>
            {agentPerf.length === 0 ? (
              <EmptyState title="No agent runs yet" body="As the AI team executes tasks for your business, per-agent performance shows up here." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th className="py-2">Agent</th>
                      <th>Code</th>
                      <th>Status</th>
                      <th>Tasks</th>
                      <th>Success rate</th>
                      <th>Last run</th>
                    </tr>
                  </thead>
                  <tbody>
                    {agentPerf.map((a: any) => (
                      <tr key={a.id} className="border-b last:border-0">
                        <td className="py-2 font-medium">{a.name || a.code}</td>
                        <td className="text-muted-foreground">{a.code}</td>
                        <td>{a.status || '—'}</td>
                        <td>{a.totalTasks ?? 0}</td>
                        <td className="text-green-600">{a.successRate ?? 0}%</td>
                        <td className="text-muted-foreground">{a.lastExecutedAt ? new Date(a.lastExecutedAt).toLocaleDateString() : 'never'}</td>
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
            <CardTitle>Daily views (live GBP)</CardTitle>
          </CardHeader>
          <CardContent>
            {gbp?.connected && gbp.performance?.byMetric ? (
              <DailyViewsChart byMetric={gbp.performance.byMetric} />
            ) : (
              <EmptyState
                title="No live data yet"
                body="Connect your Google Business Profile to see real performance. We don't show sample charts in its place."
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function DailyViewsChart({ byMetric }: { byMetric: Record<string, Array<{ date: string; value: number }>> }) {
  const keys = [
    'BUSINESS_IMPRESSIONS_DESKTOP_SEARCH',
    'BUSINESS_IMPRESSIONS_MOBILE_SEARCH',
    'BUSINESS_IMPRESSIONS_DESKTOP_MAPS',
    'BUSINESS_IMPRESSIONS_MOBILE_MAPS',
  ];
  const byDate: Record<string, number> = {};
  for (const k of keys) for (const p of byMetric[k] || []) byDate[p.date] = (byDate[p.date] || 0) + p.value;
  const dates = Object.keys(byDate).sort();
  if (dates.length < 2) return null;
  const max = Math.max(...dates.map((d) => byDate[d]), 1);
  const w = 600, h = 160;
  const step = w / (dates.length - 1);
  const pts = dates.map((d, i) => `${(i * step).toFixed(1)},${(h - (byDate[d] / max) * (h - 10)).toFixed(1)}`).join(' ');
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-40 w-full" preserveAspectRatio="none">
        <polyline points={pts} fill="none" stroke="hsl(var(--primary))" strokeWidth="3" />
      </svg>
      <div className="mt-2 flex justify-between text-xs text-muted-foreground">
        <span>{new Date(dates[0]).toLocaleDateString()}</span>
        <span>{new Date(dates[dates.length - 1]).toLocaleDateString()}</span>
      </div>
    </div>
  );
}
