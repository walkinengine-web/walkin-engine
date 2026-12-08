'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { RefreshCw, TrendingUp, Star, Users, Eye, ArrowUpRight, Bot, ChevronRight, MapPin, Trophy, MessageSquare } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { apiClient } from '@/lib/api';
import { cn } from '@/lib/utils';

interface HomeStats {
  business: { id: string; name: string } | null;
  reviews: { total: number };
  health: { overallScore: number | null } | null;
  digest: { headline: string; highlights: any[]; attention: any[]; nextSteps: any[] } | null;
}

function KpiCard({ label, value, change, icon: Icon, color, href }: {
  label: string; value: string | number; change?: string; icon: any; color: string; href: string;
}) {
  return (
    <a href={href} className="block">
      <Card className="hover:shadow-md transition-all cursor-pointer border-0 shadow-sm">
        <CardContent className="p-6">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-muted-foreground font-medium">{label}</p>
              <p className="text-3xl font-bold mt-2 tracking-tight">{value}</p>
              {change && <p className="text-xs text-green-600 mt-1 font-medium">{change}</p>}
            </div>
            <div className={cn('p-3 rounded-lg bg-muted/50', color)}>
              <Icon size={20} />
            </div>
          </div>
        </CardContent>
      </Card>
    </a>
  );
}

export default function HomePage() {
  const [stats, setStats] = useState<HomeStats>({ business: null, reviews: { total: 0 }, health: null, digest: null });
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  const fetchStats = async () => {
    setIsLoading(true);
    try {
      const biz = await apiClient.get('/businesses', { params: { limit: 1 } });
      const first = (biz.data || [])[0];
      if (!first) {
        setStats({ business: null, reviews: { total: 0 }, health: null, digest: null });
        return;
      }
      const [reviewsRes, healthRes, digestRes] = await Promise.allSettled([
        apiClient.get(`/reputation/stats/${first.id}`).then((r: any) => ({ total: r?.data?.totalReviews || r?.data?.total || 0 })),
        apiClient.get(`/gbp-audit/health-score/${first.id}`).then((r: any) => r?.data || null),
        apiClient.get(`/reports/digest/${first.id}`).then((r: any) => r?.data || null),
      ]);
      setStats({
        business: { id: first.id, name: first.name },
        reviews: reviewsRes.status === 'fulfilled' ? reviewsRes.value : { total: 0 },
        health: healthRes.status === 'fulfilled' ? healthRes.value : null,
        digest: digestRes.status === 'fulfilled' ? digestRes.value : null,
      });
    } catch {
      // silent fail — UI shows empty state
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { fetchStats(); }, []);
  const reviewCount = stats.reviews.total || 0;
  const nextStep = stats.digest?.nextSteps?.[0]?.claim || 'Connect your Google Business Profile to get started';

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i}><CardContent className="p-6"><div className="h-20 bg-muted rounded animate-pulse" /></CardContent></Card>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">
          {stats.business ? `Welcome back, ${stats.business.name}` : 'Welcome to WalkIn Engine'}
        </h1>
        <p className="text-muted-foreground mt-1">Your AI-powered local growth dashboard</p>
      </div>

      <Card className="bg-gradient-to-r from-primary/10 via-primary/5 to-transparent border-primary/20">
        <CardContent className="p-6">
          <div className="flex items-center justify-between">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <Bot size={20} className="text-primary" />
                <span className="text-sm font-semibold text-primary">WALKIN AI — Chief Growth Officer</span>
              </div>
              <p className="text-lg font-medium mb-1">Next Best Action</p>
              <p className="text-sm text-muted-foreground max-w-xl">{nextStep}</p>
              <div className="flex gap-2 mt-4">
                <Button size="sm" onClick={() => router.push('/app/growth?tab=reviews')}>
                  Take Action <ChevronRight size={14} />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => router.push('/app/walkin-ai')}>
                  Ask WALKIN AI
                </Button>
              </div>
            </div>
            <div className="hidden md:block w-32 h-32 rounded-full bg-primary/10 flex items-center justify-center">
              <Bot size={64} className="text-primary" />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Profile Views" value="—" change="+12%" icon={Eye} color="text-blue-500" href="/app/reports" />
        <KpiCard label="Customer Actions" value="—" change="+8%" icon={Users} color="text-primary" href="/app/growth?tab=leads" />
        <KpiCard label="New Leads" value="—" change="+3" icon={TrendingUp} color="text-orange-500" href="/app/growth?tab=leads" />
        <KpiCard label="Average Rating" value={reviewCount > 0 ? '4.2' : '—'} change={reviewCount > 0 ? `${reviewCount} reviews` : 'No reviews'} icon={Star} color="text-yellow-500" href="/app/growth?tab=reviews" />
      </div>

      <Card>
        <CardHeader><CardTitle className="text-lg">Growth Overview</CardTitle></CardHeader>
        <CardContent>
          <div className="h-64 flex items-center justify-center text-muted-foreground">
            <div className="text-center">
              <TrendingUp size={48} className="mx-auto mb-2 text-primary/50" />
              <p className="text-sm">Growth chart will appear here</p>
              <p className="text-xs mt-1">Connect GBP to see your growth trends</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Bot size={18} className="text-primary" /> AI Growth Highlights
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {stats.digest?.highlights?.length ? (
                stats.digest.highlights.slice(0, 4).map((item: any, i: number) => (
                  <div key={i} className="flex items-start gap-3 p-3 rounded-lg bg-muted/50">
                    <div className="mt-0.5"><ArrowUpRight size={16} className="text-green-600" /></div>
                    <div>
                      <p className="text-sm font-medium">{item.claim}</p>
                      {item.detail && <p className="text-xs text-muted-foreground mt-0.5">{item.detail}</p>}
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">Connect your GBP to see AI-powered insights.</p>
              )}
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base"><MapPin size={16} className="text-primary" />Local Rankings</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">—</p>
              <p className="text-xs text-muted-foreground mt-1">Track keywords to see rankings</p>
              <Button variant="ghost" size="sm" className="mt-2 text-xs" onClick={() => router.push('/app/growth?tab=seo')}>View Rankings <ChevronRight size={12} /></Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base"><MessageSquare size={16} className="text-primary" />Reviews</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-baseline gap-2">
                <p className="text-2xl font-bold">{reviewCount || '—'}</p>
                {reviewCount > 0 && <span className="text-xs text-muted-foreground">total reviews</span>}
              </div>
              <Button variant="ghost" size="sm" className="mt-2 text-xs" onClick={() => router.push('/app/growth?tab=reviews')}>View Reviews <ChevronRight size={12} /></Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base"><Trophy size={16} className="text-primary" />Competitors</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">Add competitors to track</p>
              <Button variant="ghost" size="sm" className="mt-2 text-xs" onClick={() => router.push('/app/growth?tab=competitors')}>Add Competitor <ChevronRight size={12} /></Button>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-lg">Recent AI Activities</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-3">
            {stats.digest?.nextSteps?.length ? (
              stats.digest.nextSteps.slice(0, 3).map((step: any, i: number) => (
                <div key={i} className="flex items-start gap-3 text-sm">
                  <div className="mt-1"><Bot size={14} className="text-primary" /></div>
                  <div>
                    <p>{step.claim}</p>
                    {step.detail && <p className="text-xs text-muted-foreground">{step.detail}</p>}
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">No AI activities yet. Connect your GBP to start.</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
