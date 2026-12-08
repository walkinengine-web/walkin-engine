'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { RefreshCw, AlertTriangle, ShieldCheck, Server, Activity, Users, Bot, FileText, Loader2 } from 'lucide-react';
import { apiClient } from '@/lib/api';
import { Kpi, Pill, Empty, Busy } from '@/components/dash/primitives';

/* ── Honest card for capabilities whose backend endpoint does not exist yet ── */
export function NotWired({ title, detail }: { title: string; detail: string }) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center gap-2 text-sm font-medium text-amber-600">
          <AlertTriangle size={15} /> {title}
        </div>
        <p className="mt-2 text-sm text-muted-foreground">{detail}</p>
      </CardContent>
    </Card>
  );
}

/* ── PLATFORM OVERVIEW — real /admin/dashboard + /admin/clients ───── */
export function AdminOverview() {
  const [stats, setStats] = useState<any>(null);
  const [clients, setClients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    Promise.allSettled([
      apiClient.get('/admin/dashboard').then((r: any) => setStats(r?.data ?? null)),
      apiClient.get('/admin/clients').then((r: any) => setClients(r?.data?.clients || [])),
    ]).finally(() => setLoading(false));
  };
  useEffect(load, []);

  if (loading) return <Busy label="Loading platform stats…" />;
  if (!stats) return <Empty title="No stats" body="Could not reach the platform stats endpoint." />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Tenants" value={stats.tenants} />
        <Kpi label="Users" value={stats.users} />
        <Kpi label="Agents registered" value={stats.agents} foot={`${stats.tasks} tasks total`} />
        <Kpi label="Active subscriptions" value={stats.subscriptions?.active ?? '—'} foot={`${stats.subscriptions?.total ?? 0} total`} tone="up" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>SaaS client work (real, per business)</CardTitle>
          <p className="text-xs text-muted-foreground">
            Observed autonomous work — profile audits, health, recommendations, leads, tasks. Empty cells mean not yet
            recorded, never invented.
          </p>
        </CardHeader>
        <CardContent>
          {clients.length === 0 ? (
            <Empty title="No client businesses yet" body="When a tenant adds a business, its observed work shows up here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="py-2">Business</th>
                    <th>Health</th>
                    <th>Open recs</th>
                    <th>Leads</th>
                    <th>Agent tasks</th>
                  </tr>
                </thead>
                <tbody>
                  {clients.slice(0, 20).map((c: any) => (
                    <tr key={c.businessId} className="border-b last:border-0">
                      <td className="py-2">
                        <div className="font-medium">{c.name}</div>
                        <div className="text-xs text-muted-foreground">{c.city}{c.city ? ' · ' : ''}tenant {c.tenantId?.slice(0, 8)}</div>
                      </td>
                      <td>
                        {c.health?.overallScore != null ? `${c.health.overallScore}/100` : c.profile?.completionScore != null ? `profile ${c.profile.completionScore}%` : '—'}
                      </td>
                      <td>{c.openRecommendations ?? 0} open</td>
                      <td>{c.leads?.total ?? 0}</td>
                      <td>{c.agentTasks?.total ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* ── TENANTS — real /admin/tenants ────────────────────────────── */
export function AdminTenants() {
  const [tenants, setTenants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const load = () => {
    setLoading(true);
    apiClient.get('/admin/tenants', { params: { limit: 50 } }).then((r: any) => setTenants(r?.data || [])).catch(() => setTenants([])).finally(() => setLoading(false));
  };
  useEffect(load, []);

  if (loading) return <Busy label="Loading tenants…" />;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Customer workspaces</CardTitle>
        <Button variant="outline" size="sm" onClick={load}><RefreshCw size={13} /> Refresh</Button>
      </CardHeader>
      <CardContent>
        {tenants.length === 0 ? (
          <Empty title="No tenants yet" body="Tenant records appear here as businesses register." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="py-2">Tenant</th>
                  <th>Status</th>
                  <th>Businesses</th>
                  <th>Users</th>
                  <th>Tasks</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {tenants.map((t: any) => (
                  <tr key={t.id} className="border-b last:border-0">
                    <td className="py-2 font-medium">{t.name || t.id}</td>
                    <td><Pill tone={t.status === 'ACTIVE' ? 'good' : 'warn'}>{t.status}</Pill></td>
                    <td>{t._count?.businesses ?? 0}</td>
                    <td>{t._count?.users ?? 0}</td>
                    <td>{t._count?.tasks ?? 0}</td>
                    <td className="text-muted-foreground">{new Date(t.createdAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/* ── USERS & ACCESS — real /admin/users + role/suspend actions ───── */
export function AdminUsers() {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    apiClient.get('/admin/users', { params: { limit: 50 } }).then((r: any) => setUsers(r?.data || [])).catch(() => setUsers([])).finally(() => setLoading(false));
  };
  useEffect(load, []);

  async function act(u: any, action: 'role' | 'suspend') {
    setBusy(u.id);
    setMsg('');
    try {
      if (action === 'role') {
        const next = prompt('Set new role for ' + u.email + ' (TENANT_ADMIN / BUSINESS_ADMIN / MEMBER):', u.role || 'MEMBER');
        if (!next) return;
        await apiClient.put(`/admin/users/${u.id}/role`, { role: next.trim().toUpperCase() });
        setMsg('Role updated.');
      } else {
        if (!confirm('Suspend ' + u.email + '?')) return;
        await apiClient.put(`/admin/users/${u.id}/suspend`, {});
        setMsg('User suspended.');
      }
      load();
    } catch (e: any) {
      setMsg(e?.response?.data?.message || 'Action failed.');
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <Busy label="Loading users…" />;
  return (
    <div className="space-y-3">
      {msg && <div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm">{msg}</div>}
      <Card>
        <CardHeader>
          <CardTitle>Platform users</CardTitle>
          <Button variant="outline" size="sm" onClick={load}><RefreshCw size={13} /> Refresh</Button>
        </CardHeader>
        <CardContent>
          {users.length === 0 ? (
            <Empty title="No users found" body="Users appear here as they register or are invited." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="py-2">User</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u: any) => (
                    <tr key={u.id} className="border-b last:border-0">
                      <td className="py-2 font-medium">{u.email}</td>
                      <td><Pill tone="info">{u.role}</Pill></td>
                      <td><Pill tone={u.status === 'SUSPENDED' ? 'bad' : 'good'}>{u.status || 'ACTIVE'}</Pill></td>
                      <td>
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" disabled={busy === u.id} onClick={() => act(u, 'role')}>Role</Button>
                          <Button size="sm" variant="outline" className="text-red-600" disabled={busy === u.id} onClick={() => act(u, 'suspend')}>Suspend</Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* ── AGENT WORKFORCE — real /agents + activate/deactivate ─────── */
export function AdminAgents() {
  const [agents, setAgents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    apiClient.get('/agents', { params: { limit: 100 } }).then((r: any) => setAgents(r?.data || [])).catch(() => setAgents([])).finally(() => setLoading(false));
  };
  useEffect(load, []);

  async function toggle(a: any) {
    setBusy(a.id);
    setMsg('');
    const verb = a.status === 'ACTIVE' ? 'deactivate' : 'activate';
    try {
      await apiClient.post(`/agents/${a.id}/${verb}`, {});
      setMsg(`Agent ${verb === 'activate' ? 'activated' : 'deactivated'}.`);
      load();
    } catch (e: any) {
      setMsg(e?.response?.data?.message || 'Action failed.');
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <Busy label="Loading agents…" />;
  return (
    <div className="space-y-3">
      {msg && <div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm">{msg}</div>}
      <Card>
        <CardHeader>
          <CardTitle>Registered agents</CardTitle>
          <Button variant="outline" size="sm" onClick={load}><RefreshCw size={13} /> Refresh</Button>
        </CardHeader>
        <CardContent>
          {agents.length === 0 ? (
            <Empty title="No agents registered" body="Agents are initialized per tenant. Initialize them from a tenant workspace to spin them up." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="py-2">Agent</th>
                    <th>Code</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {agents.map((a: any) => (
                    <tr key={a.id} className="border-b last:border-0">
                      <td className="py-2 font-medium">{a.name}</td>
                      <td className="text-muted-foreground">{a.code}</td>
                      <td><Pill tone={a.status === 'ACTIVE' ? 'good' : 'default'}>{a.status}</Pill></td>
                      <td>
                        <Button size="sm" variant="outline" disabled={busy === a.id} onClick={() => toggle(a)}>
                          {a.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* ── SYSTEM HEALTH — real /health/dependencies ─────────────────── */
export function AdminHealth() {
  const [deps, setDeps] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    apiClient.get('/health/dependencies').then((r: any) => setDeps(r ?? null)).catch(() => setDeps(null)).finally(() => setLoading(false));
  };
  useEffect(load, []);

  if (loading) return <Busy label="Checking services…" />;

  // Shape: { taskProcessingHealthy: boolean, redis: { status, pong?|error? }, queue: { status, counts?|note? }, timestamp }
  const entries: Array<{ key: string; value: any; ok: boolean; note?: string }> = deps
    ? (['redis', 'queue'] as const).map((k) => {
        const v: any = deps[k];
        return {
          key: k,
          value: v?.status ?? 'unknown',
          ok: v?.status === 'up',
          note: v?.note || (k === 'redis' && v?.error ? String(v.error) : undefined),
        };
      })
    : [];

  return (
    <div className="space-y-4">
      {deps?.taskProcessingHealthy != null && (
        <Card>
          <CardContent className="flex items-center justify-between p-5">
            <p className="text-sm">Task-processing path (Redis + queue)</p>
            <Pill tone={deps.taskProcessingHealthy ? 'good' : 'bad'}>{deps.taskProcessingHealthy ? 'HEALTHY' : 'UNHEALTHY'}</Pill>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Dependency health</CardTitle>
          <Button variant="outline" size="sm" onClick={load}><RefreshCw size={13} /> Refresh</Button>
        </CardHeader>
        <CardContent>
          {entries.length === 0 ? (
            <Empty title="Health report unavailable" body="The health endpoint did not return a dependency report." />
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {entries.map((e) => (
                <div key={e.key} className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <p className="text-sm font-medium capitalize">{e.key.replace(/([A-Z])/g, ' $1')}</p>
                    {e.note && <p className="text-xs text-muted-foreground">{e.note}</p>}
                  </div>
                  <Pill tone={e.ok ? 'good' : 'bad'}>{String(e.value)}</Pill>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">
        Reported exactly as the API reports it — a Redis outage is shown as “task processing unhealthy”, never masked
        as healthy.
      </p>
    </div>
  );
}

/* ── AUDIT LOGS — real /admin/audit-logs ───────────────────────── */
export function AdminAudit() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tenantId, setTenantId] = useState('');

  const load = () => {
    setLoading(true);
    apiClient.get('/admin/audit-logs', { params: { limit: 50, ...(tenantId ? { tenantId } : {}) } }).then((r: any) => setLogs(r?.data || [])).catch(() => setLogs([])).finally(() => setLoading(false));
  };
  useEffect(load, []);

  if (loading) return <Busy label="Loading audit logs…" />;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Platform audit trail</CardTitle>
        <div className="flex gap-2">
          <input value={tenantId} onChange={(e) => setTenantId(e.target.value)} placeholder="Filter by tenant ID" className="w-48 rounded-md border border-input px-3 py-1.5 text-sm" />
          <Button variant="outline" size="sm" onClick={load}><RefreshCw size={13} /> Reload</Button>
        </div>
      </CardHeader>
      <CardContent>
        {logs.length === 0 ? (
          <Empty title="No audit events yet" body="Admin and agent actions are recorded as they happen." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="py-2">Time</th>
                  <th>Agent</th>
                  <th>Action</th>
                  <th>Tenant / Business</th>
                  <th>Result</th>
                  <th>Verified</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l: any, i: number) => (
                  <tr key={l.id || i} className="border-b last:border-0">
                    <td className="py-2 text-muted-foreground">{new Date(l.createdAt || Date.now()).toLocaleString()}</td>
                    <td>{l.agentName || l.agentId || '—'}</td>
                    <td className="font-medium">{l.actionType || '—'}</td>
                    <td className="text-muted-foreground">{(l.businessId || l.tenantId || '—').slice(0, 8)}</td>
                    <td><Pill tone={l.status === 'SUCCESS' || l.status === 'COMPLETED' ? 'good' : l.status === 'FAILED' || l.status === 'ERROR' ? 'bad' : 'default'}>{l.status || '—'}</Pill></td>
                    <td>{l.verified ? <Pill tone="good">yes</Pill> : <span className="text-xs text-muted-foreground">no</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/* ── "MORE" — design sections whose backend endpoint does not exist yet ── */
export function AdminMore() {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        These platform capabilities follow the same honest rule as the product: they are not shown with fake data.
        They become live when the matching backend endpoint exists.
      </p>
      <NotWired
        title="Plans & Subscriptions management"
        detail="Subscription counts are on the overview. Creating plans, trialing cohorts and invoice issuance need a dedicated billing-admin endpoint before this screen is wired."
      />
      <NotWired
        title="AI Models & Routing"
        detail="Model aliases and provider routing run inside the LLM service. A model-governance endpoint (register provider, set default, spend limits) is required to expose it here."
      />
      <NotWired
        title="Usage & Cost Control"
        detail="Provider spend metering exists per execution in the LLM service. A usage aggregation endpoint (per-tenant, per-provider, budgets) is required for this screen."
      />
      <NotWired
        title="Feature Flags"
        detail="Flags must be evaluated server-side (a FlagService + rollout by tenant/plan/region). The console will manage them once that endpoint exists."
      />
      <NotWired
        title="Support Center"
        detail="Customer tickets need a ticketing store + assignment endpoint. Until then, support is handled through your channels, not from this console."
      />
      <NotWired
        title="Emergency pause / stop-the-world"
        detail="A platform-wide execution pause must be enforced by the worker runtime (a kill-switch flag read by every task pick), not by a button. Not exposed here until that exists."
      />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ShieldCheck size={16} /> Security & Policies (reference)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm text-muted-foreground">
          <p>• Tenant isolation: every query is scoped to the caller&apos;s tenant — enforced by the TenantGuard and the tenant-isolation test suite.</p>
          <p>• Least privilege: admin endpoints are SUPER_ADMIN-role-gated.</p>
          <p>• Human-approved AI writes: agents cannot publish to a Google Business Profile without an approved record.</p>
          <p>• Audit: admin and agent actions are recorded in the audit trail (see the Audit section).</p>
        </CardContent>
      </Card>
    </div>
  );
}

export const ADMIN_SECTIONS: Array<{ id: string; label: string; icon: any }> = [
  { id: 'overview', label: 'Platform Overview', icon: Activity },
  { id: 'tenants', label: 'Tenants & Businesses', icon: Server },
  { id: 'users', label: 'Users & Access', icon: Users },
  { id: 'agents', label: 'Agent Workforce', icon: Bot },
  { id: 'health', label: 'System Health', icon: Loader2 },
  { id: 'audit', label: 'Audit Logs', icon: FileText },
  { id: 'more', label: 'Governance & Flags', icon: ShieldCheck },
];

export function renderAdminSection(section: string) {
  switch (section) {
    case 'overview': return <AdminOverview />;
    case 'tenants': return <AdminTenants />;
    case 'users': return <AdminUsers />;
    case 'agents': return <AdminAgents />;
    case 'health': return <AdminHealth />;
    case 'audit': return <AdminAudit />;
    default: return <AdminMore />;
  }
}
