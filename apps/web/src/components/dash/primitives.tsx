'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { RefreshCw, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { apiClient } from '@/lib/api';

/* ─────────────────────────────────────────────────────────────────────
   Shared dashboard kit. Two naming families coexist on purpose:
   - legacy (KpiCard / StatusPill / EmptyState / LoadingBlock / RefreshButton)
     used by the customer dashboard pages already wired to real endpoints
   - compact (Kpi / Pill / Section / Empty / Busy) used by the admin console
   Keeping both means no page breaks if you switch components.
   ───────────────────────────────────────────────────────────────────── */

/** First business in the tenant — used to scope section data. */
export function useBusiness() {
  const [business, setBusiness] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    apiClient
      .get('/businesses', { params: { limit: 1 } })
      .then((r: any) => setBusiness((r?.data || [])[0] || null))
      .catch(() => setBusiness(null))
      .finally(() => setLoading(false));
  }, []);
  return { business, loading };
}

export function PageHead({ title, sub, actions, action, children }: {
  title: string; sub?: string; actions?: React.ReactNode; action?: React.ReactNode; children?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
      </div>
      {(actions ?? action ?? children) ? <div className="shrink-0">{actions ?? action ?? children}</div> : null}
    </div>
  );
}

/* ── Legacy names (customer dashboard) ─────────────────────────── */

export function KpiCard({ label, value, foot, tone }: { label: string; value: React.ReactNode; foot?: React.ReactNode; tone?: 'up' | 'down' | 'muted' }) {
  return (
    <Card>
      <CardContent className="p-5">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="mt-1 text-2xl font-bold tracking-tight">{value}</p>
        {foot && (
          <p className={cn('mt-1 text-xs', tone === 'up' && 'text-green-600', tone === 'down' && 'text-red-600', (!tone || tone === 'muted') && 'text-muted-foreground')}>
            {foot}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function StatusPill({ status, children }: { status?: string; children?: React.ReactNode }) {
  const s = (status || '').toUpperCase();
  const cls =
    s === 'ACTIVE' || s === 'APPROVED' || s === 'COMPLETED' || s === 'CONNECTED' || s === 'EXECUTED' || s === 'PUBLISHED' || s === 'HEALTHY' || s === 'CONVERTED'
      ? 'bg-green-100 text-green-800'
      : s === 'PENDING' || s === 'DRAFT' || s === 'SCHEDULED' || s === 'QUEUED' || s === 'PAST_DUE' || s === 'CONTACTED' || s === 'QUALIFIED'
        ? 'bg-amber-100 text-amber-800'
        : s === 'FAILED' || s === 'REJECTED' || s === 'SUSPENDED' || s === 'DISCONNECTED' || s === 'LOST'
          ? 'bg-red-100 text-red-800'
          : 'bg-gray-100 text-gray-700';
  return <span className={cn('inline-block rounded-full px-2 py-0.5 text-xs font-medium', cls)}>{children || status}</span>;
}

export function EmptyState({ title, body, icon }: { title: string; body?: string; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-8 text-center">
      {icon ? <div className="mb-3 text-muted-foreground">{icon}</div> : null}
      <p className="text-sm font-medium">{title}</p>
      {body && <p className="mt-1 max-w-sm text-xs text-muted-foreground">{body}</p>}
    </div>
  );
}

export function LoadingBlock({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">
      <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> {label}
    </div>
  );
}

export function RefreshButton({ onRefresh, loading }: { onRefresh: () => void; loading?: boolean }) {
  return (
    <button
      onClick={onRefresh}
      disabled={loading}
      className="inline-flex items-center gap-2 rounded-md border border-input px-3 py-1.5 text-sm font-medium hover:bg-accent/40 disabled:opacity-50"
    >
      <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
      Refresh
    </button>
  );
}

/* ── Compact names (admin console) ──────────────────────────────── */

export function Kpi({ label, value, foot, tone = 'neutral' }: { label: string; value: React.ReactNode; foot?: string; tone?: 'up' | 'down' | 'neutral' }) {
  return (
    <Card>
      <CardContent className="p-5">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="mt-1 text-2xl font-bold tracking-tight">{value}</p>
        {foot && (
          <p className={cn('mt-1 text-xs', tone === 'up' && 'text-green-600', tone === 'down' && 'text-red-600', tone === 'neutral' && 'text-muted-foreground')}>
            {foot}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function Pill({ children, tone = 'default' }: { children: React.ReactNode; tone?: 'default' | 'good' | 'warn' | 'bad' | 'info' }) {
  const tones: Record<string, string> = {
    default: 'bg-muted text-foreground',
    good: 'bg-green-100 text-green-800',
    warn: 'bg-amber-100 text-amber-800',
    bad: 'bg-red-100 text-red-800',
    info: 'bg-blue-100 text-blue-800',
  };
  return <span className={cn('inline-block rounded-full px-2 py-0.5 text-xs font-medium', tones[tone])}>{children}</span>;
}

export function Section({ title, sub, action, children }: { title: string; sub?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">{title}</h3>
            {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
          </div>
          {action}
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-8 text-center">
      <p className="text-sm font-medium">{title}</p>
      {body && <p className="mt-1 max-w-sm text-xs text-muted-foreground">{body}</p>}
    </div>
  );
}

export function Busy({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">
      <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> {label}
    </div>
  );
}
