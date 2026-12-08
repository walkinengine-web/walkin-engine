'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { useBusiness, PageHead, EmptyState, LoadingBlock } from '@/components/dash/primitives';
import { apiClient } from '@/lib/api';
import { RefreshCw, CheckCircle2, AlertCircle, XCircle } from 'lucide-react';

type HealthData = {
  overallScore: number | null;
  nap: { consistent: boolean; issues: string[] };
  completeness: number | null;
};

export default function GbpPage() {
  const { business, loading: bizLoading } = useBusiness();
  const [health, setHealth] = useState<HealthData | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    if (!business) return;
    setLoading(true);
    try {
      const res = await apiClient.get(`/gbp-audit/health-score/${business.id}`);
      setHealth(res.data || null);
    } finally {
      setLoading(false);
    }
  };

  const runAudit = async () => {
    if (!business) return;
    setLoading(true);
    try {
      await apiClient.post(`/gbp-audit/run/${business.id}`);
      await load();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [business?.id]);

  if (bizLoading) return <LoadingBlock />;
  if (!business) {
    return (
      <div className="space-y-4">
        <PageHead title="GBP Manager" sub="Monitor and optimize your Google Business Profile" />
        <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">Please set up your business first.</CardContent></Card>
      </div>
    );
  }

  const score = health?.overallScore ?? 0;
  const getScoreColor = (s: number) => s >= 80 ? 'text-green-600' : s >= 60 ? 'text-amber-600' : 'text-red-600';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <PageHead title="GBP Manager" sub="Monitor and optimize your Google Business Profile" />
        <Button size="sm" onClick={runAudit} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Run Audit
        </Button>
      </div>

      {!health ? (
        <EmptyState
          title="No audit data yet"
          body="Run your first GBP audit to see your profile health score, NAP consistency, and completeness."
          icon={<AlertCircle size={32} className="text-primary" />}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Health Score */}
          <Card>
            <CardHeader><CardTitle className="text-base">Health Score</CardTitle></CardHeader>
            <CardContent>
              <div className="text-center py-6">
                <p className={`text-5xl font-bold ${getScoreColor(score)}`}>{score}</p>
                <p className="text-sm text-muted-foreground mt-2">out of 100</p>
              </div>
              <Progress value={score} className="h-2" />
            </CardContent>
          </Card>

          {/* NAP Consistency */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                NAP Consistency
                {health.nap?.consistent ? (
                  <CheckCircle2 size={16} className="text-green-600" />
                ) : (
                  <AlertCircle size={16} className="text-amber-600" />
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm font-medium mb-2">{health.nap?.consistent ? 'All consistent' : 'Issues found'}</p>
              {health.nap?.issues?.length ? (
                <div className="space-y-1">
                  {health.nap.issues.slice(0, 4).map((issue, i) => (
                    <p key={i} className="text-xs text-muted-foreground flex items-start gap-1">
                      <AlertCircle size={12} className="mt-0.5 text-amber-600" />
                      {issue}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-green-600">Name, Address, Phone are consistent across all directories.</p>
              )}
            </CardContent>
          </Card>

          {/* Completeness */}
          <Card>
            <CardHeader><CardTitle className="text-base">Profile Completeness</CardTitle></CardHeader>
            <CardContent>
              <div className="text-center py-6">
                <p className="text-5xl font-bold text-primary">{health.completeness ?? 0}%</p>
                <p className="text-sm text-muted-foreground mt-2">profile filled</p>
              </div>
              <Progress value={health.completeness ?? 0} className="h-2" />
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
