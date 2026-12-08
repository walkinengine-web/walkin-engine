'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useBusiness, PageHead, EmptyState, LoadingBlock } from '@/components/dash/primitives';
import { apiClient } from '@/lib/api';
import { TrendingUp, MapPin, Search } from 'lucide-react';

type Ranking = {
  id: string;
  keyword: string;
  position: number;
  previousPosition: number | null;
  location: string;
  updatedAt: string;
};

export default function RankingsPage() {
  const { business, loading: bizLoading } = useBusiness();
  const [rankings, setRankings] = useState<Ranking[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    if (!business) return;
    setLoading(true);
    try {
      const res = await apiClient.get(`/rankings`, { params: { businessId: business.id } });
      setRankings(res.data || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [business?.id]);

  if (bizLoading) return <LoadingBlock />;
  if (!business) {
    return (
      <div className="space-y-4">
        <PageHead title="Local Rankings" sub="Track your local search performance" />
        <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">Please set up your business first.</CardContent></Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHead title="Local Rankings" sub="Track your local search performance" actions={
        <Button size="sm" variant="outline" onClick={load} disabled={loading}>
          <TrendingUp size={14} />
        </Button>
      } />

      {rankings.length === 0 ? (
        <EmptyState
          title="No ranking data yet"
          body="Add keywords to track your local search rankings. Rankings will appear here once tracking begins."
          icon={<Search size={32} className="text-primary" />}
        />
      ) : (
        <div className="space-y-3">
          {rankings.map((rank) => (
            <Card key={rank.id}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <MapPin size={16} className="text-primary" />
                    <div>
                      <p className="font-medium text-sm">{rank.keyword}</p>
                      <p className="text-xs text-muted-foreground">{rank.location}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-bold">#{rank.position}</p>
                    {rank.previousPosition && (
                      <p className="text-xs text-green-600">
                        {rank.position < rank.previousPosition ? `↑ ${rank.previousPosition - rank.position}` : `↓ ${rank.position - rank.previousPosition}`}
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
