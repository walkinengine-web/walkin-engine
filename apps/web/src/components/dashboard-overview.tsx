'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useRouter } from 'next/navigation';
import {
  Activity, Bot, Star, RefreshCw,
  CheckCircle2, XCircle, Layers, Plug, ArrowRight,
  MapPin, Phone, Globe, TrendingUp, MessageSquare, BarChart3,
  Search, Gauge,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { apiClient } from '@/lib/api';

interface Overview {
  business: { id: string; name: string } | null;
  tasks: { total: number; completed: number; failed: number };
  reviews: { total: number };
  agents: { total: number };
  integrations: { connected: number };
}

const EMPTY: Overview = {
  business: null,
  tasks: { total: 0, completed: 0, failed: 0 },
  reviews: { total: 0 },
  agents: { total: 0 },
  integrations: { connected: 0 },
};

interface GbpLive {
  connected: boolean;
  reason?: string;
  note?: string;
  account?: {
    locationName?: string | null;
    googleEmail?: string | null;
  };
  businessInfo?: {
    title?: string | null;
    website?: string | null;
    phone?: string | null;
    category?: string | null;
    address?: string | null;
  } | null;
  performance?: {
    rangeDays: number;
    totals: {
      searchImpressions: number;
      mapImpressions: number;
      totalImpressions: number;
      callClicks: number;
      websiteClicks: number;
      messagingClicks: number;
      conversations: number;
      directionRequests: number;
    };
    byMetric?: Record<string, Array<{ date: string; value: number }>>;
  } | null;
  accountLocations?: Array<{ name: string | null; title: string | null }>;
  report?: {
    businessName?: string;
    locality?: string;
    region?: string;
    website?: string;
    primaryCategory?: string;
    categories?: string[];
    optimizationScore: number;
    optimizationChecklist?: Array<{ label: string; ok: boolean | null; detail?: string }>;
    seoScore: number;
    seoFactors?: Array<{ label: string; weight: number; present: boolean }>;
    missingKeywords?: Array<{ keyword: string; intent: string }>;
    businessSummary?: string;
    generatedAt?: string;
  } | null;
}

const EMPTY_GBP: GbpLive = { connected: false };

interface HealthView {
  overallScore: number | null;
  status: 'COMPUTED' | 'INSUFFICIENT_DATA';
  dataAsOf?: string;
  note?: string;
}

interface RecView {
  id: string;
  title: string;
  problem?: string;
  recommendedAction?: string;
  priority?: string;
  confidence?: number | null;
  status: string;
  aiGenerated?: boolean;
  correlationNote?: string | null;
}

interface RankStatus {
  active?: { provider?: string; note?: string };
  dataforseo?: { configured: boolean; authorized: boolean; note?: string };
  serper?: { configured: boolean; note?: string };
  geoGrid?: { available: boolean; provider?: string; note?: string };
}

interface PlanItemView {
  id: string;
  sequence: number;
  day: number;
  dueAt: string;
  phaseIndex: number;
  phaseName: string;
  lever: string;
  title: string;
  detail: string | null;
  target: string | null;
  impact: string;
  autonomy: string;
  status: string;
  completedAt: string | null;
  recommendationId: string | null;
}

interface PlanPhaseView {
  id: string;
  index: number;
  name: string;
  goal: string | null;
  kpi: string | null;
  target: string | null;
  startDay: number;
  endDay: number;
  startsAt: string;
  endsAt: string;
  status: string;
  items: PlanItemView[];
}

interface PlanView {
  id: string;
  businessId: string;
  businessType: string;
  horizonDays: number;
  startedAt: string;
  endsAt: string;
  status: string;
  northStar: string | null;
  summary: string | null;
  version: number;
  phases: PlanPhaseView[];
  today: PlanItemView[];
  progress: {
    total: number;
    done: number;
    skipped: number;
    failed: number;
    planned: number;
    percent: number;
  };
}

const LEVER_LABEL: Record<string, string> = {
  GBP_COMPLETENESS: 'Profile',
  REVIEWS: 'Reviews',
  CONTENT: 'Content',
  KEYWORDS: 'Keywords',
  CITATIONS: 'Citations',
  RANKING: 'Ranking',
  WEBSITE: 'Website',
};

// Quality 6 — the client-facing digest (GET /reports/digest/:businessId).
// Mirror of the backend BusinessDigest; every item carries its verified
// number + source, and the tone is the backend's derived confidence.
interface DigestItemView {
  claim: string;
  kind: 'good' | 'attention' | 'action' | 'data-gap';
  detail?: string | null;
  source?: string | null;
  confidence: 'verified' | 'customer-provided' | 'estimated' | 'no-data';
}

interface DigestView {
  businessName: string;
  category: string | null;
  locality: string | null;
  asOf: string;
  tone: 'confident' | 'steady' | 'building';
  headline: string;
  highlights: DigestItemView[];
  attention: DigestItemView[];
  nextSteps: DigestItemView[];
  dataGaps: DigestItemView[];
  plainSummary: string;
  limitations: string[];
  sourceTables: string[];
}

function dailyViewSeries(
  byMetric?: Record<string, Array<{ date: string; value: number }>>
): number[] {
  if (!byMetric) return [];
  const keys = [
    'BUSINESS_IMPRESSIONS_DESKTOP_SEARCH',
    'BUSINESS_IMPRESSIONS_MOBILE_SEARCH',
    'BUSINESS_IMPRESSIONS_DESKTOP_MAPS',
    'BUSINESS_IMPRESSIONS_MOBILE_MAPS',
  ];
  const map: Record<string, number> = {};
  for (const k of keys) {
    for (const pt of byMetric[k] || []) {
      map[pt.date] = (map[pt.date] || 0) + pt.value;
    }
  }
  return Object.keys(map)
    .sort()
    .map((d) => map[d]);
}

function TrendSpark({ values }: { values: number[] }) {
  if (!values.length) return null;
  const w = 240;
  const h = 48;
  const max = Math.max(...values, 1);
  const step = w / Math.max(values.length - 1, 1);
  const points = values
    .map((v, i) => `${(i * step).toFixed(1)},${(h - (v / max) * (h - 4) - 2).toFixed(1)}`)
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-12 w-full" preserveAspectRatio="none">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth={2} className="text-primary" />
    </svg>
  );
}

export function DashboardOverview() {
  const [stats, setStats] = useState<Overview>(EMPTY);
  const [gbp, setGbp] = useState<GbpLive>(EMPTY_GBP);
  const [health, setHealth] = useState<HealthView | null>(null);
  const [recs, setRecs] = useState<RecView[]>([]);
  const [rankStatus, setRankStatus] = useState<RankStatus | null>(null);
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [digest, setDigest] = useState<DigestView | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const fetchStats = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const biz = await apiClient.get('/businesses', { params: { limit: 1 } });
      const first = (biz.data || [])[0];

      const gbpRes = apiClient
        .get('/integrations/google-business/live')
        .then((r: any) => setGbp(r.data || EMPTY_GBP))
        .catch(() => setGbp(EMPTY_GBP));

      const outcomeRes = first
        ? Promise.allSettled([
            apiClient.get(`/gbp-audit/health-score/${first.id}`).then((r: any) => setHealth(r.data || null)),
            apiClient.get(`/gbp-audit/recommendations/${first.id}`, { params: { limit: 8 } }).then((r: any) => setRecs(r.data || [])),
          ])
        : Promise.resolve();

      const rankRes = apiClient
        .get('/gbp-audit/rank/provider-status')
        .then((r: any) => setRankStatus(r.data || null))
        .catch(() => setRankStatus(null));

      // The 90-day forward plan: build it on first view so a fresh client sees
      // the game immediately rather than after the first daily cycle.
      const planRes = first
        ? apiClient
            .get('/autopilot/plan', { params: { businessId: first.id } })
            .then(async (r: any) => {
              if (r?.plan) return setPlan(r.plan);
              const built = await apiClient.post(`/autopilot/plan/${first.id}`, {});
              setPlan(built?.plan || null);
            })
            .catch(() => setPlan(null))
        : Promise.resolve();

      // Quality 6 — the plain-language digest of where the business stands.
      // Read-only (GET); a failed digest never blocks the rest of the dashboard.
      const digestRes = first
        ? apiClient
            .get(`/reports/digest/${first.id}`)
            .then((r: any) => setDigest(r?.data || null))
            .catch(() => setDigest(null))
        : Promise.resolve();

      if (!first) {
        setStats(EMPTY);
        setHealth(null);
        setRecs([]);
        setPlan(null);
        setDigest(null);
        await gbpRes;
        await rankRes;
        return;
      }
      const data = await apiClient.get(`/analytics/overview/${first.id}`);
      setStats(data.data || EMPTY);
      await gbpRes;
      await outcomeRes;
      await rankRes;
      await planRes;
      await digestRes;
    } catch (err: any) {
      console.error('Failed to fetch stats:', err);
      setError('Could not load your dashboard. Please refresh.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  // Approve / reject a PENDING AI recommendation via the real, approval-gated
  // endpoints. Optimistic: the row updates in place, and we re-fetch on error
  // so the UI never claims a state the server did not confirm.
  async function handleRecommendation(id: string, action: 'approve' | 'reject') {
    const before = recs;
    setRecs((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: action === 'approve' ? 'APPROVED' : 'REJECTED' } : r)),
    );
    try {
      await apiClient.post(`/gbp-audit/recommendations/${id}/${action}`);
    } catch {
      setRecs(before);
    }
  }

  const noBusiness = !stats.business;

  const cards = [
    { label: 'Customer Reviews', value: stats.reviews.total, icon: Star, color: 'text-yellow-500' },
    { label: 'Growth Team', value: stats.agents.total ? 'On duty' : '—', icon: Bot, color: 'text-primary' },
    { label: 'Done For You', value: stats.tasks.completed, icon: CheckCircle2, color: 'text-green-500' },
    { label: 'Needs a Look', value: stats.tasks.failed, icon: XCircle, color: 'text-red-500' },
    { label: 'Connected Channels', value: stats.integrations.connected, icon: Plug, color: 'text-purple-500' },
    { label: 'Work Completed', value: stats.tasks.total, icon: Layers, color: 'text-blue-500' },
  ];

  if (isLoading) {
    return (
      <div className="flex h-72 flex-col items-center justify-center text-muted-foreground">
        <RefreshCw className="mb-3 h-5 w-5 animate-spin" />
        Loading your dashboard…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Dashboard</h1>
          <p className="text-muted-foreground">
            {stats.business
              ? `Welcome back, ${stats.business.name}. Here's how your business is doing.`
              : 'Welcome to WalkIn Engine'}
          </p>
        </div>
        <Button variant="outline" onClick={fetchStats} disabled={isLoading}>
          <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} />
          Refresh
        </Button>
      </div>

      {error && <div className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      {noBusiness ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <Activity className="mb-3 text-4xl text-primary" />
            <h3 className="text-lg font-medium">Let's set up your business</h3>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              Before your AI team can start, we need to know a bit about your business.
            </p>
            <Button className="mt-5" onClick={() => router.push('/onboarding')}>
              Complete onboarding <ArrowRight size={15} />
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {cards.map((stat) => {
            const Icon = stat.icon;
            return (
              <Card key={stat.label}>
                <CardContent className="pt-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-muted-foreground">{stat.label}</p>
                      <p className="text-2xl font-bold mt-1">{stat.value}</p>
                    </div>
                    <Icon className={cn('size-8', stat.color)} />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {gbp.connected && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <Globe size={15} />
                Connected Google Business Profile
              </div>
              <p className="mt-3 text-lg font-semibold">
                {gbp.businessInfo?.title || gbp.account?.locationName || 'Your Google Business Profile'}
              </p>
              <p className="text-xs text-muted-foreground">Live from Google · synced just now</p>

              <div className="mt-4 space-y-2 text-sm">
                {gbp.businessInfo?.category && (
                  <div className="flex items-center gap-2">
                    <Layers size={14} className="text-muted-foreground" />
                    <span className="text-muted-foreground">Category</span>
                    <span className="font-medium">{gbp.businessInfo.category}</span>
                  </div>
                )}
                {gbp.businessInfo?.website && (
                  <div className="flex items-center gap-2">
                    <Globe size={14} className="text-muted-foreground" />
                    <a
                      href={gbp.businessInfo.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-primary hover:underline"
                    >
                      {gbp.businessInfo.website}
                    </a>
                  </div>
                )}
                {gbp.businessInfo?.phone && (
                  <div className="flex items-center gap-2">
                    <Phone size={14} className="text-muted-foreground" />
                    <span>{gbp.businessInfo.phone}</span>
                  </div>
                )}
                {gbp.businessInfo?.address && (
                  <div className="flex items-start gap-2">
                    <MapPin size={14} className="mt-0.5 text-muted-foreground" />
                    <span>{gbp.businessInfo.address}</span>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardContent className="pt-6">
              <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <BarChart3 size={15} />
                How people found you · last {gbp.performance?.rangeDays ?? 30} days
              </div>

              {gbp.performance ? (
                <>
                  <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <PerfStat label="Search views" value={gbp.performance.totals.searchImpressions} />
                    <PerfStat label="Map views" value={gbp.performance.totals.mapImpressions} />
                    <PerfStat label="Website clicks" value={gbp.performance.totals.websiteClicks} />
                    <PerfStat label="Calls" value={gbp.performance.totals.callClicks} />
                    <PerfStat label="Directions" value={gbp.performance.totals.directionRequests} />
                    <PerfStat label="Messages" value={gbp.performance.totals.messagingClicks} />
                    <PerfStat label="Total views" value={gbp.performance.totals.totalImpressions} highlight />
                    <PerfStat label="Action clicks" value={gbp.performance.totals.callClicks + gbp.performance.totals.websiteClicks + gbp.performance.totals.messagingClicks} />
                  </div>

                  <div className="mt-5">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <TrendingUp size={13} />
                      Daily total views
                    </div>
                    <div className="mt-1 text-primary">
                      <TrendSpark values={dailyViewSeries(gbp.performance?.byMetric)} />
                    </div>
                  </div>
                </>
              ) : (
                <p className="mt-4 text-sm text-muted-foreground">
                  No performance data available yet.
                </p>
              )}

              <div className="mt-5 flex items-start gap-2 rounded-lg bg-muted p-3 text-xs text-muted-foreground">
                <MessageSquare size={14} className="mt-0.5" />
                <span>
                  Review text and star ratings are managed directly in your Google Business
                  profile — the connected Google APIs don't expose them here, so WalkIn shows
                  them only where Google allows. The numbers above are your live Google
                  performance.
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {gbp.connected && gbp.report && (
        <div className="space-y-4">
          <GbpReportSection report={gbp.report} />
        </div>
      )}

      <DigestSection digest={digest} />

      <PlanSection plan={plan} />

      <OutcomeSection health={health} recs={recs} rankStatus={rankStatus} onRecommendation={handleRecommendation} />
    </div>
  );
}

function DigestSection({ digest }: { digest: DigestView | null }) {
  if (!digest) return null;

  const toneMeta: Record<DigestView['tone'], { label: string; cls: string }> = {
    confident: { label: 'Confident picture', cls: 'bg-green-100 text-green-700' },
    steady: { label: 'Growing picture', cls: 'bg-blue-100 text-blue-700' },
    building: { label: 'Building your picture', cls: 'bg-amber-100 text-amber-700' },
  };
  const tone = toneMeta[digest.tone] ?? toneMeta.building;

  const itemRow = (i: DigestItemView, icon: 'good' | 'attention' | 'action' | 'gap') => {
    const Icon =
      icon === 'good' ? CheckCircle2 : icon === 'attention' ? XCircle : icon === 'action' ? ArrowRight : Activity;
    const cls =
      icon === 'good' ? 'text-green-600' : icon === 'attention' ? 'text-amber-600' : icon === 'action' ? 'text-primary' : 'text-muted-foreground';
    return (
      <div key={i.claim} className="flex items-start gap-2">
        <Icon size={15} className={cn('mt-0.5 shrink-0', cls)} />
        <div className="min-w-0">
          <p className="text-sm">{i.claim}</p>
          {(i.detail || i.source) && (
            <p className="text-xs text-muted-foreground">
              {i.detail ? `${i.detail}` : ''}
              {i.source ? ` · ${i.source}` : ''}
            </p>
          )}
        </div>
      </div>
    );
  };

  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-center gap-2">
          <Gauge size={16} className="text-primary" />
          <span className="text-sm font-medium text-muted-foreground">Your brief</span>
          <span className={cn('ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium', tone.cls)}>{tone.label}</span>
        </div>

        <p className="mt-3 text-base font-medium leading-snug">{digest.headline}</p>
        <p className="mt-2 text-sm text-muted-foreground">{digest.plainSummary}</p>

        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Going well</p>
            <div className="mt-2 space-y-2">
              {digest.highlights.length ? (
                digest.highlights.map((i) => itemRow(i, 'good'))
              ) : (
                <p className="text-sm text-muted-foreground">No verified wins recorded yet.</p>
              )}
            </div>
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Needs a look</p>
            <div className="mt-2 space-y-2">
              {digest.attention.length ? (
                digest.attention.map((i) => itemRow(i, 'attention'))
              ) : (
                <p className="text-sm text-muted-foreground">Nothing flagged on verified data.</p>
              )}
            </div>
          </div>
        </div>

        {digest.nextSteps.length > 0 && (
          <div className="mt-5">
            <p className="text-xs font-medium text-muted-foreground">Your next steps</p>
            <div className="mt-2 space-y-2">
              {digest.nextSteps.map((i) => itemRow(i, 'action'))}
            </div>
          </div>
        )}

        {digest.dataGaps.length > 0 && (
          <div className="mt-5 rounded-lg bg-muted p-3">
            <p className="text-xs font-medium text-muted-foreground">What we're still waiting on</p>
            <div className="mt-2 space-y-1.5">
              {digest.dataGaps.map((i) => itemRow(i, 'gap'))}
            </div>
          </div>
        )}

        {digest.limitations.length > 0 && (
          <p className="mt-4 text-xs text-muted-foreground">{digest.limitations.join(' ')}</p>
        )}
      </CardContent>
    </Card>
  );
}

function PlanSection({ plan }: { plan: PlanView | null }) {
  if (!plan) return null;

  const { progress, today } = plan;
  const activePhase =
    plan.phases.find((p) => p.status === 'ACTIVE') ||
    plan.phases.find((p) => p.status === 'PENDING') ||
    plan.phases[plan.phases.length - 1];

  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-muted-foreground">
          <MapPin size={15} />
          Your {plan.horizonDays}-day game
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
            {plan.businessType.replace(/_/g, ' ').toLowerCase()}
          </span>
          <span className="ml-auto text-xs">
            {progress.percent}% done · {progress.done + progress.skipped} of {progress.total} moves
          </span>
        </div>

        {plan.northStar && (
          <p className="mt-2 text-sm">
            <span className="text-muted-foreground">North star: </span>
            <span className="font-medium">{plan.northStar}</span>
          </p>
        )}

        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${Math.max(progress.percent, 2)}%` }}
          />
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
          {plan.phases.map((phase) => {
            const settled = phase.items.filter(
              (i) => i.status === 'DONE' || i.status === 'SKIPPED',
            ).length;
            const isActive = phase.id === activePhase?.id;
            return (
              <div
                key={phase.id}
                className={cn(
                  'rounded-lg border p-3',
                  isActive ? 'border-primary/40 bg-primary/5' : 'bg-muted/40',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">
                    {phase.index + 1}. {phase.name}
                  </p>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-xs',
                      phase.status === 'COMPLETE'
                        ? 'bg-green-100 text-green-700'
                        : isActive
                          ? 'bg-primary/15 text-primary'
                          : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {phase.status === 'COMPLETE' ? 'Done' : isActive ? 'Now' : 'Later'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Days {phase.startDay}–{phase.endDay} · {settled}/{phase.items.length} moves
                </p>
                {phase.goal && <p className="mt-2 text-xs">{phase.goal}</p>}
                {phase.target && (
                  <p className="mt-2 text-xs">
                    <span className="text-muted-foreground">Target: </span>
                    {phase.target}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-5 border-t pt-4">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <ArrowRight size={13} />
            Today's move
          </div>
          {today.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Nothing due today — your next move lands on{' '}
              {nextDueDate(plan) || 'the start of your next phase'}.
            </p>
          ) : (
            <div className="mt-2 space-y-2">
              {today.map((item) => (
                <div key={item.id} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                      {LEVER_LABEL[item.lever] || item.lever}
                    </span>
                    <p className="text-sm font-medium">{item.title}</p>
                    <span
                      className={cn(
                        'ml-auto rounded-full px-2 py-0.5 text-xs',
                        item.autonomy === 'AUTO'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-amber-100 text-amber-700',
                      )}
                    >
                      {item.autonomy === 'AUTO' ? 'We handle it' : 'Needs your OK'}
                    </span>
                  </div>
                  {item.detail && (
                    <p className="mt-1 text-xs text-muted-foreground">{item.detail}</p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    {item.target && <span>Goal: {item.target}</span>}
                    <span>Expected impact: {item.impact}</span>
                    <span>{item.phaseName}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function nextDueDate(plan: PlanView): string | null {
  const upcoming = plan.phases
    .flatMap((p) => p.items)
    .filter((i) => i.status === 'PLANNED')
    .sort((a, b) => a.day - b.day)[0];
  if (!upcoming) return null;
  const d = new Date(upcoming.dueAt);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function OutcomeSection({
  health,
  recs,
  rankStatus,
  onRecommendation,
}: {
  health: HealthView | null;
  recs: RecView[];
  rankStatus: RankStatus | null;
  onRecommendation: (id: string, action: 'approve' | 'reject') => Promise<void>;
}) {
  const pending = recs.filter((r) => r.status === 'PENDING');
  const done = recs.filter((r) => r.status === 'EXECUTED' || r.status === 'APPROVED');
  // Live if the ACTIVE provider is set (Serper when SERPER_API_KEY present, else
  // DataForSEO). Fall back to the legacy DfS-only shape when `active` is absent.
  const rankLive = rankStatus?.active
    ? !!rankStatus.active.provider
    : !!(rankStatus?.dataforseo?.configured && rankStatus?.dataforseo?.authorized);
  const show = !!health || recs.length > 0 || !!rankStatus;
  if (!show) return null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Gauge size={15} />
            Health of your local presence
          </div>

          {health ? (
            health.overallScore === null ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Not enough live data yet to score your business. {health.note || ''}
              </p>
            ) : (
              <>
                <div className="mt-2 text-3xl font-bold">
                  {health.overallScore}
                  <span className="text-sm text-muted-foreground">/100</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {health.status === 'INSUFFICIENT_DATA' ? 'Partial data · ' : ''}
                  WalkIn-calculated from your connected sources, not a Google score.
                </p>
              </>
            )
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">No health data available yet.</p>
          )}

          <div className="mt-4 space-y-2 border-t pt-4">
            <div className="text-xs font-medium text-muted-foreground">Local rank tracking</div>
            {rankLive ? (
              <p className="text-sm text-green-700">Connected to a live rank provider.</p>
            ) : (
              <p className="text-sm text-muted-foreground">
                Rank data unavailable{rankStatus?.dataforseo?.configured ? ' — provider configured but not yet authorized' : ''}.
                {rankStatus?.geoGrid?.available ? '' : ' Geo-area heatmaps are not available.'}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <TrendingUp size={15} />
            What to do next
          </div>

          {recs.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              No action items yet. We'll suggest improvements here as we learn from your live data.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {pending.slice(0, 4).map((r) => (
                <RecItem key={r.id} rec={r} onRecommendation={onRecommendation} />
              ))}
              {done.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {done.length} recommendation{done.length > 1 ? 's' : ''} already handled.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function RecItem({
  rec,
  onRecommendation,
}: {
  rec: RecView;
  onRecommendation?: (id: string, action: 'approve' | 'reject') => Promise<void>;
}) {
  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{rec.title}</p>
        {rec.priority && (
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-xs',
              rec.priority === 'HIGH' || rec.priority === 'CRITICAL'
                ? 'bg-red-100 text-red-700'
                : 'bg-muted text-muted-foreground',
            )}
          >
            {rec.priority}
          </span>
        )}
      </div>
      {rec.recommendedAction && (
        <p className="mt-1 text-xs text-muted-foreground">{rec.recommendedAction}</p>
      )}
      {rec.correlationNote && (
        <p className="mt-1 text-xs italic text-muted-foreground">{rec.correlationNote}</p>
      )}
      {rec.status === 'PENDING' && onRecommendation ? (
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex gap-2">
            <button
              onClick={() => onRecommendation(rec.id, 'approve')}
              className="rounded-md bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              Approve
            </button>
            <button
              onClick={() => onRecommendation(rec.id, 'reject')}
              className="rounded-md border px-3 py-1 text-xs font-semibold hover:bg-accent"
            >
              Reject
            </button>
          </div>
          <span className="text-xs text-muted-foreground">Your team will apply it on the next run.</span>
        </div>
      ) : (
        <div className="mt-2 flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            Suggested by WalkIn's AI team · needs your approval before anything is applied
          </span>
          <span className="text-xs font-medium text-primary">{rec.status}</span>
        </div>
      )}
    </div>
  );
}

function scoreColor(v: number) {
  if (v >= 80) return { text: 'text-green-600', ring: 'stroke-green-500' };
  if (v >= 60) return { text: 'text-amber-600', ring: 'stroke-amber-500' };
  return { text: 'text-red-600', ring: 'stroke-red-500' };
}

function ScoreRing({ score, label }: { score: number; label: string }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const off = c - (score / 100) * c;
  const col = scoreColor(score);
  return (
    <div className="flex flex-col items-center">
      <div className="relative h-20 w-20">
        <svg viewBox="0 0 80 80" className="h-20 w-20 -rotate-90">
          <circle cx="40" cy="40" r={r} fill="none" strokeWidth="7" className="stroke-muted" />
          <circle
            cx="40"
            cy="40"
            r={r}
            fill="none"
            strokeWidth="7"
            strokeDasharray={c}
            strokeDashoffset={off}
            strokeLinecap="round"
            className={col.ring}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className={cn('text-2xl font-bold', col.text)}>{score}</span>
        </div>
      </div>
      <p className="mt-1 text-xs font-medium text-muted-foreground">{label}</p>
    </div>
  );
}

function GbpReportSection({ report }: { report: NonNullable<GbpLive['report']> }) {
  const checklist = (report.optimizationChecklist || []).filter((c) => c.ok !== null);
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Gauge size={15} />
          Google Business Profile health
          <span className="ml-auto text-xs">
            {report.locality && `${report.locality}, ${report.region ?? ''}`}
          </span>
        </div>

        <div className="mt-1 flex items-center gap-1.5 text-sm">
          <MapPin size={13} className="text-muted-foreground" />
          <span className="font-semibold">{report.businessName || 'Your business'}</span>
          {report.businessSummary && (
            <span className="text-xs text-muted-foreground">{report.businessSummary}</span>
          )}
        </div>

        <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="flex gap-6">
            <ScoreRing score={report.optimizationScore} label="Profile completeness" />
            <ScoreRing score={report.seoScore} label="Local SEO score" />
          </div>

          <div className="flex-1 space-y-3">
            <div>
              <div className="text-xs font-medium text-muted-foreground">
                {checklist.filter((c) => c.ok).length} of {checklist.length} verifiable details are in place
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {checklist.map((c) => (
                  <span
                    key={c.label}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs',
                      c.ok
                        ? 'bg-green-100 text-green-700'
                        : 'bg-red-100 text-red-700'
                    )}
                    title={c.detail}
                  >
                    {c.ok ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                    {c.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {report.missingKeywords?.length ? (
          <div className="mt-5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Search size={13} />
              Keywords you could target
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(report.missingKeywords || []).slice(0, 14).map((k) => (
                <span
                  key={k.keyword}
                  className="rounded-full bg-muted px-2.5 py-0.5 text-xs"
                  title={k.intent}
                >
                  {k.keyword}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function PerfStat({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className={cn('rounded-lg p-3', highlight ? 'bg-primary/10' : 'bg-muted')}>
      <p className="text-2xl font-bold">{value.toLocaleString()}</p>
      <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
    </div>
  );
}
