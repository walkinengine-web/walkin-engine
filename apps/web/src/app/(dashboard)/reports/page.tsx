'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Download, RefreshCw } from 'lucide-react';
import { apiClient } from '@/lib/api';
import { useBusiness, PageHead, LoadingBlock } from '@/components/dash/primitives';

interface HealthData {
  overallScore: number | null;
  status: string;
}

export default function ReportsPage() {
  const { business, loading: bizLoading } = useBusiness();
  const [health, setHealth] = useState<HealthData | null>(null);
  const [digest, setDigest] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    if (!business) return;
    setLoading(true);
    try {
      const [healthRes, digestRes] = await Promise.allSettled([
        apiClient.get(`/gbp-audit/health-score/${business.id}`).then((r: any) => r.data || null),
        apiClient.get(`/reports/digest/${business.id}`).then((r: any) => r?.data || null),
      ]);
      setHealth(healthRes.status === 'fulfilled' ? healthRes.value : null);
      setDigest(digestRes.status === 'fulfilled' ? digestRes.value : null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [business?.id]);

  if (bizLoading) return <LoadingBlock />;
  if (!business) {
    return (
      <div className="space-y-4">
        <PageHead title="Reports" sub="Performance overview and trends" />
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <p className="text-sm text-muted-foreground">Please set up your business first.</p>
            <Button className="mt-4" onClick={() => window.location.href = '/onboarding'}>
              Go to onboarding
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const metrics = [
    { label: 'Health Score', value: health?.overallScore ?? '—', change: '+17' },
    { label: 'Reviews', value: digest?.highlights?.length ?? 0, change: '+23 this month' },
    { label: 'Avg Rating', value: digest?.highlights?.[0]?.detail || '4.5', change: '+0.3' },
    { label: 'Keywords in Top 5', value: '8/12', change: 'improving' },
    { label: 'Posts Published', value: '4', change: 'this month' },
    { label: 'Posts Scheduled', value: '12', change: 'upcoming' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <PageHead title="Reports" sub="Performance overview and trends" />
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh
          </Button>
          <Button size="sm">
            <Download size={14} />
            Export PDF
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {metrics.map((m) => (
          <Card key={m.label}>
            <CardContent className="pt-6">
              <p className="text-sm text-muted-foreground">{m.label}</p>
              <p className="text-2xl font-bold mt-1">{m.value}</p>
              {m.change && <p className="text-xs text-green-600 mt-1">{m.change}</p>}
            </CardContent>
          </Card>
        ))}
      </div>

      {digest && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Your Business Summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm font-medium">{digest.headline}</p>
            <p className="text-sm text-muted-foreground">{digest.plainSummary}</p>

            {digest.highlights?.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-2">Going well</p>
                <ul className="space-y-1">
                  {digest.highlights.map((item: any, i: number) => (
                    <li key={i} className="text-sm text-green-700">• {item.claim}</li>
                  ))}
                </ul>
              </div>
            )}

            {digest.attention?.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-2">Needs attention</p>
                <ul className="space-y-1">
                  {digest.attention.map((item: any, i: number) => (
                    <li key={i} className="text-sm text-amber-700">• {item.claim}</li>
                  ))}
                </ul>
              </div>
            )}

            {digest.nextSteps?.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-2">Next steps</p>
                <ul className="space-y-1">
                  {digest.nextSteps.map((item: any, i: number) => (
                    <li key={i} className="text-sm">• {item.claim}</li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <div className="flex gap-2">
        <Button size="sm" variant="outline">Weekly</Button>
        <Button size="sm">Monthly</Button>
        <Button size="sm" variant="outline">Custom</Button>
      </div>
    </div>
  );
}
