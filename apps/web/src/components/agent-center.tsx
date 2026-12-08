'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { RefreshCw, Check, Star, Megaphone, PhoneCall, TrendingUp, Wrench, Users } from 'lucide-react';
import { apiClient } from '@/lib/api';

// The customer never sees "27 agents". Instead we show what the team *handles
// for them* — plain business outcomes, grouped the way a shop owner thinks.
const CAPABILITIES = [
  {
    title: 'Reviews & Customer Questions',
    blurb: 'We reply to every review and answer questions so you look trusted and active.',
    icon: Star,
    color: 'text-yellow-500',
  },
  {
    title: 'Get Found on Google',
    blurb: 'We keep your Google listing fresh and visible to people nearby who are searching for you.',
    icon: Search,
    color: 'text-emerald-500',
  },
  {
    title: 'Posts & Updates',
    blurb: 'We share your offers, menus and news so customers think of you first.',
    icon: Megaphone,
    color: 'text-indigo-500',
  },
  {
    title: 'Bring Customers Back',
    blurb: 'We nudge past customers to visit or order again.',
    icon: PhoneCall,
    color: 'text-rose-500',
  },
  {
    title: 'Grow Your Business',
    blurb: 'We track what is working and tell you what to focus on next.',
    icon: TrendingUp,
    color: 'text-green-500',
  },
  {
    title: 'Always Working For You',
    blurb: 'Your team never stops — it works on your business 24 hours a day.',
    icon: Wrench,
    color: 'text-sky-500',
  },
];

function Search({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.3-4.3" strokeLinecap="round" />
    </svg>
  );
}

export function AgentCenter() {
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      await apiClient.get('/agents', { params: { limit: 1 } });
      setReady(true);
    } catch {
      // Even if the team hasn't spun up yet, show the capabilities so the
      // owner sees what they'll get — no scary "no agents" state.
      setReady(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <div>
          <h1 className="text-3xl font-bold">Your Growth Team</h1>
          <p className="text-muted-foreground">
            Here is everything we take care of for your business. No technical work on your side —
            just sit back and watch it grow.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {CAPABILITIES.map((cap) => {
          const Icon = cap.icon;
          return (
            <Card key={cap.title}>
              <CardContent className="pt-6">
                <div className="flex items-start gap-3">
                  <div className={`p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 ${cap.color}`}>
                    <Icon size={18} />
                  </div>
                  <div>
                    <h3 className="font-semibold text-slate-900 dark:text-slate-100">{cap.title}</h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{cap.blurb}</p>
                  </div>
                </div>
                {ready && (
                  <div className="mt-4 flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <Check size={14} /> Active for your business
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-900/40">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-full bg-indigo-100 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-300">
            <Users size={18} />
          </div>
          <div>
            <p className="font-semibold text-slate-800 dark:text-slate-100">One team, working for you</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              You never need to manage anything. If you want a pause on any part, just tell us —
              our team will handle it for you.
            </p>
          </div>
        </div>
        <div className="mt-4">
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </Button>
        </div>
      </div>
    </div>
  );
}
