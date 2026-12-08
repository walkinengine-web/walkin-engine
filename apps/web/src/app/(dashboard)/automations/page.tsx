'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Plus, RefreshCw, Zap, Play } from 'lucide-react';
import { apiClient } from '@/lib/api';
import { useBusiness, PageHead, StatusPill, EmptyState, LoadingBlock, RefreshButton } from '@/components/dash/primitives';

export default function AutomationsPage() {
  const { business, loading: bizLoading } = useBusiness();
  const [workflows, setWorkflows] = useState<any[]>([]);
  const [agentStatus, setAgentStatus] = useState<any>(null);
  const [recentTasks, setRecentTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [cron, setCron] = useState('');
  const [active, setActive] = useState(true);

  const load = () => {
    if (!business) return;
    setLoading(true);
    setMsg('');
    Promise.allSettled([
      // /workflows returns a raw array (no ApiResponseBuilder envelope), so handle both shapes.
      apiClient.get('/workflows').then((r: any) => setWorkflows(Array.isArray(r) ? r : (r?.data || []))),
      // Both scheduler endpoints return the raw object { agents, recentTasks } (no envelope).
      apiClient.get('/scheduler/agents/status').then((r: any) => {
        const obj = r?.agents || r?.data?.agents ? r : (r?.data ?? r);
        setAgentStatus(obj);
        if (obj?.recentTasks) setRecentTasks(obj.recentTasks);
      }).catch(() => {
        setAgentStatus(null);
        setRecentTasks([]);
      }),
    ]).finally(() => setLoading(false));
  };

  useEffect(load, [business?.id]);

  async function createWorkflow() {
    if (!name.trim()) return;
    setCreating(true);
    try {
      await apiClient.post('/workflows', {
        name,
        description: desc || undefined,
        triggerType: cron ? 'SCHEDULE' : 'MANUAL',
        scheduleCron: cron || undefined,
        isActive: active,
        businessId: business?.id,
      });
      setName('');
      setDesc('');
      setCron('');
      setMsg('Automation created.');
      load();
    } catch (e: any) {
      setMsg(e?.response?.data?.message || 'Could not create the automation.');
    } finally {
      setCreating(false);
    }
  }

  async function toggle(wf: any) {
    setBusy(wf.id);
    try {
      await apiClient.patch(`/workflows/${wf.id}`, { isActive: !wf.isActive });
      load();
    } catch (e: any) {
      setMsg(e?.response?.data?.message || 'Could not update the automation.');
    } finally {
      setBusy(null);
    }
  }

  async function remove(wf: any) {
    setBusy(wf.id);
    if (!confirm(`Delete automation "${wf.name}"?`)) return;
    try {
      await apiClient.delete(`/workflows/${wf.id}`);
      load();
    } catch (e: any) {
      setMsg(e?.response?.data?.message || 'Could not delete the automation.');
    } finally {
      setBusy(null);
    }
  }

  async function runAgent(agentCode: string) {
    setBusy(agentCode);
    setMsg('');
    try {
      await apiClient.post('/scheduler/agents/run', { agentCode, input: { businessId: business?.id } });
      setMsg(`Agent run queued: ${agentCode}`);
      load();
    } catch (e: any) {
      setMsg(e?.response?.data?.message || 'Could not queue the agent run.');
    } finally {
      setBusy(null);
    }
  }

  if (bizLoading) return <LoadingBlock />;
  if (!business)
    return (
      <div className="space-y-4">
        <PageHead title="Automations" />
        <EmptyState title="No business yet" body="Complete onboarding first to manage scheduled work." />
      </div>
    );

  return (
    <div className="space-y-4">
      <PageHead title="Automations" sub="Control scheduled checks and event-triggered workflows.">
        <RefreshButton onRefresh={load} loading={loading} />
      </PageHead>

      {msg && <div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm">{msg}</div>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Your automations</CardTitle>
          </CardHeader>
          <CardContent>
            {workflows.length === 0 ? (
              <EmptyState title="No automations yet" body="Create a scheduled workflow below, or let the AI team set up review monitoring and content cadence for you." />
            ) : (
              <div className="space-y-2">
                {workflows.map((wf: any) => (
                  <div key={wf.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{wf.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {wf.description || wf.type}{wf.schedule ? ` · ${wf.schedule}` : ''}{wf.lastRunAt ? ` · last run ${new Date(wf.lastRunAt).toLocaleDateString()}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {wf.isActive ? <StatusPill status="ACTIVE">Active</StatusPill> : <StatusPill status="SUSPENDED">Paused</StatusPill>}
                      <button onClick={() => toggle(wf)} disabled={busy === wf.id} className="rounded border px-2 py-1 text-xs disabled:opacity-40">
                        {wf.isActive ? 'Pause' : 'Resume'}
                      </button>
                      <button onClick={() => remove(wf)} disabled={busy === wf.id} className="rounded border px-2 py-1 text-xs text-red-600 disabled:opacity-40">
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-4 space-y-2 border-t pt-4">
              <p className="text-sm font-semibold">New automation</p>
              <div className="flex flex-wrap gap-2">
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (e.g. Daily review check)" className="w-48 rounded-md border border-input px-3 py-1.5 text-sm" />
                <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Description" className="w-40 rounded-md border border-input px-3 py-1.5 text-sm" />
                <input value={cron} onChange={(e) => setCron(e.target.value)} placeholder="cron (e.g. 0 7 * * *)" className="w-36 rounded-md border border-input px-3 py-1.5 text-sm" />
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="accent-[hsl(var(--primary))]" /> active
                </label>
              </div>
              <button onClick={createWorkflow} disabled={creating || !name.trim()} className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">
                {creating ? <RefreshCw size={12} className="animate-spin" /> : <Plus size={13} />} Create automation
              </button>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Trigger an agent now</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <p className="text-xs text-muted-foreground">Queue a manual run of a specialist. It appears in your activity feed and logs.</p>
              {agentStatus?.agents?.length
                ? agentStatus.agents.slice(0, 6).map((a: any) => (
                    <button key={a.agentCode || a.code} onClick={() => runAgent(a.agentCode || a.code)} disabled={busy === a.agentCode} className="flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-xs disabled:opacity-50">
                      <span className="flex items-center gap-2"><Play size={12} /> {a.name || a.agentCode}</span>
                      <Zap size={12} className="text-muted-foreground" />
                    </button>
                  ))
                : <p className="text-xs text-muted-foreground">Run statuses appear once the scheduler is active in this environment.</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent task runs</CardTitle>
            </CardHeader>
            <CardContent>
              {recentTasks.length === 0 ? (
                <p className="text-xs text-muted-foreground">No recent runs yet.</p>
              ) : (
                <div className="space-y-2">
                  {recentTasks.slice(0, 8).map((t: any) => (
                    <div key={t.id} className="flex items-center justify-between text-xs">
                      <span className="truncate">{t.title || t.type}</span>
                      <StatusPill status={t.status} />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
