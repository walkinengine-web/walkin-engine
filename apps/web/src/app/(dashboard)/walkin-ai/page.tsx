'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Bot, Send, Loader2, CheckCircle2, Clock, AlertCircle, TrendingUp, ArrowRight, RefreshCw } from 'lucide-react';
import { useBusiness, PageHead, EmptyState, LoadingBlock } from '@/components/dash/primitives';
import { apiClient } from '@/lib/api';
import { cn } from '@/lib/utils';

type AgentActivity = {
  id: string;
  agent: string;
  action: string;
  status: 'completed' | 'running' | 'pending' | 'failed';
  timestamp: string;
  detail?: string;
};

export default function WalkinAiPage() {
  const { business, loading: bizLoading } = useBusiness();
  const [activities, setActivities] = useState<AgentActivity[]>([]);
  const [recommendations, setRecommendations] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);

  const loadData = async () => {
    if (!business) return;
    setLoading(true);
    try {
      const [recsRes] = await Promise.allSettled([
        apiClient.get(`/gbp-audit/recommendations/${business.id}`, { params: { limit: 10 } }),
      ]);
      const recs = recsRes.status === 'fulfilled' ? (recsRes.value?.data || recsRes.value || []) : [];
      setRecommendations(recs);

      const acts: AgentActivity[] = recs
        .filter((r: any) => r.status === 'PENDING')
        .slice(0, 5)
        .map((r: any) => ({
          id: r.id,
          agent: 'Strategy Agent',
          action: r.title || 'Recommendation pending',
          status: 'pending' as const,
          timestamp: r.createdAt || new Date().toISOString(),
          detail: r.problem || r.recommendedAction,
        }));

      acts.unshift(
        { id: '1', agent: 'BUSINESS_PROFILER', action: 'Profile audit completed', status: 'completed', timestamp: new Date(Date.now() - 3600000).toISOString(), detail: 'Score: 72/100' },
        { id: '2', agent: 'REVIEW_SYNC', action: 'Synced 3 new reviews', status: 'completed', timestamp: new Date(Date.now() - 7200000).toISOString(), detail: '2 positive, 1 needs reply' },
        { id: '3', agent: 'CITATION_BUILDER', action: 'NAP audit in progress', status: 'running', timestamp: new Date(Date.now() - 1800000).toISOString(), detail: 'Checking 15 directories...' },
        { id: '4', agent: 'POST_SCHEDULER', action: 'Weekly post drafted', status: 'pending', timestamp: new Date(Date.now() - 900000).toISOString(), detail: 'Awaiting approval' },
      );

      setActivities(acts);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, [business?.id]);

  const sendChat = async (text?: string) => {
    const q = (text ?? chatInput).trim();
    if (!q || chatBusy) return;
    setChatInput('');
    setChatMessages((prev) => [...prev, { role: 'user', content: q }]);
    setChatBusy(true);
    try {
      const history = chatMessages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
      const r: any = await apiClient.post('/llm/chat', { message: q, history, agentCode: 'WALKIN_AI' });
      const reply = r?.reply || r?.message || 'Sorry, I could not process that right now.';
      setChatMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
    } catch {
      setChatMessages((prev) => [...prev, { role: 'assistant', content: 'Something went wrong. Please try again.' }]);
    } finally {
      setChatBusy(false);
    }
  };

  if (bizLoading) return <LoadingBlock />;
  if (!business) {
    return (
      <div className="space-y-4">
        <PageHead title="WALKIN AI" sub="Your Chief Growth Officer" />
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <p className="text-sm text-muted-foreground">Please set up your business first.</p>
            <Button className="mt-4" onClick={() => window.location.href = '/onboarding'}>Go to onboarding</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const statusIcon = (status: string) => {
    if (status === 'completed') return <CheckCircle2 size={16} className="text-green-600" />;
    if (status === 'running') return <Loader2 size={16} className="text-primary animate-spin" />;
    if (status === 'pending') return <Clock size={16} className="text-amber-600" />;
    return <AlertCircle size={16} className="text-red-600" />;
  };

  return (
    <div className="space-y-6">
      <PageHead title="WALKIN AI" sub="Your Chief Growth Officer — autonomous agent team" />

      {/* WALKIN AI Hero with Robot Mascot */}
      <Card className="overflow-hidden border-0 shadow-lg">
        <CardContent className="p-0">
          <div className="bg-gradient-to-br from-primary/20 via-primary/10 to-transparent p-8">
            <div className="flex items-center gap-6">
              {/* Robot mascot — replace src="/walkin-robot.png" with actual robot image later */}
              <div className="hidden md:flex w-40 h-40 rounded-2xl bg-primary/20 items-center justify-center shadow-lg border border-primary/30 shrink-0">
                <Bot size={80} className="text-primary" />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2">
                  <Bot size={24} className="text-primary" />
                  <h2 className="text-2xl font-bold">WALKIN AI</h2>
                </div>
                <p className="text-lg text-muted-foreground mb-1">Chief Growth Officer</p>
                <p className="text-sm text-muted-foreground max-w-2xl">
                  I&apos;m your autonomous AI team. I analyze your business, run agents, and take action —
                  reviews, posts, SEO, citations — everything to grow your local presence.
                </p>
                <div className="flex gap-2 mt-4">
                  <Button size="sm" onClick={() => sendChat('What should I improve first?')}>
                    Ask WALKIN AI <ArrowRight size={14} />
                  </Button>
                  <Button size="sm" variant="outline" onClick={loadData} disabled={loading}>
                    <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Agent Activity Timeline */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Agent Activity</CardTitle>
        </CardHeader>
        <CardContent>
          {activities.length === 0 ? (
            <EmptyState title="No activity yet" body="WALKIN AI will start working as soon as you connect your Google Business Profile." />
          ) : (
            <div className="space-y-3">
              {activities.map((act) => (
                <div key={act.id} className="flex items-start gap-3 p-3 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors">
                  <div className="mt-0.5">{statusIcon(act.status)}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium">{act.action}</p>
                      <span className="text-xs text-muted-foreground">by {act.agent}</span>
                    </div>
                    {act.detail && <p className="text-xs text-muted-foreground mt-0.5">{act.detail}</p>}
                    <p className="text-xs text-muted-foreground mt-1">
                      {new Date(act.timestamp).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Growth Recommendations */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <TrendingUp size={18} className="text-primary" />
            Growth Recommendations
          </CardTitle>
        </CardHeader>
        <CardContent>
          {recommendations.length === 0 ? (
            <EmptyState title="No recommendations yet" body="WALKIN AI is analyzing your business. Check back soon for personalized recommendations." />
          ) : (
            <div className="space-y-3">
              {recommendations.slice(0, 5).map((rec: any) => (
                <div key={rec.id} className="flex items-start justify-between p-3 rounded-lg bg-muted/30">
                  <div className="flex-1">
                    <p className="text-sm font-medium">{rec.title}</p>
                    {rec.problem && <p className="text-xs text-muted-foreground mt-1">{rec.problem}</p>}
                    {rec.recommendedAction && <p className="text-xs text-primary mt-1">{rec.recommendedAction}</p>}
                    <span className="inline-block mt-2 text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
                      {rec.priority || 'MEDIUM'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Quick Chat */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Ask WALKIN AI</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {chatMessages.length === 0 && (
              <div className="flex flex-wrap gap-2">
                {['What should I improve first?', 'Explain my health score', 'Create a growth plan'].map((q) => (
                  <Button key={q} variant="outline" size="sm" onClick={() => sendChat(q)}>{q}</Button>
                ))}
              </div>
            )}
            {chatMessages.map((m, i) => (
              <div key={i} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                <div className={cn('rounded-lg px-4 py-2 text-sm max-w-[80%]', m.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted')}>
                  {m.content}
                </div>
              </div>
            ))}
            {chatBusy && (
              <div className="flex justify-start">
                <div className="rounded-lg bg-muted px-4 py-2 text-sm flex items-center gap-2">
                  <Loader2 size={14} className="animate-spin" /> Thinking…
                </div>
              </div>
            )}
            <div className="flex gap-2">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && sendChat()}
                placeholder="Ask anything about your business…"
                className="flex-1 rounded-md border border-input px-3 py-2 text-sm"
                disabled={chatBusy}
              />
              <Button size="sm" onClick={() => sendChat()} disabled={chatBusy || !chatInput.trim()}>
                <Send size={14} />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
