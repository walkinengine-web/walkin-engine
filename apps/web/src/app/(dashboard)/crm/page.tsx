'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Plus, RefreshCw, Users } from 'lucide-react';
import { apiClient } from '@/lib/api';
import { useBusiness, PageHead, KpiCard, StatusPill, EmptyState, LoadingBlock, RefreshButton } from '@/components/dash/primitives';

const STAGES = ['NEW', 'CONTACTED', 'QUALIFIED', 'CONVERTED', 'LOST'];

export default function CrmPage() {
  const { business, loading: bizLoading } = useBusiness();
  const [leads, setLeads] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [adding, setAdding] = useState(false);
  const [busyLead, setBusyLead] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', email: '', phone: '', source: 'MANUAL', notes: '' });

  const load = () => {
    if (!business) return;
    setLoading(true);
    apiClient
      .get('/marketing/leads', { params: { businessId: business.id, limit: 50 } })
      .then((r: any) => setLeads(r?.data || []))
      .catch(() => setLeads([]))
      .finally(() => setLoading(false));
  };

  useEffect(load, [business?.id]);

  async function addLead() {
    if (!form.name.trim()) return;
    setAdding(true);
    setMsg('');
    try {
      await apiClient.post('/marketing/leads', { businessId: business.id, ...form, source: form.source || 'MANUAL', status: 'NEW' });
      setForm({ name: '', email: '', phone: '', source: 'MANUAL', notes: '' });
      setMsg('Lead added.');
      load();
    } catch (e: any) {
      setMsg(e?.response?.data?.message || 'Could not add the lead.');
    } finally {
      setAdding(false);
    }
  }

  async function advance(lead: any, dir: 1 | -1) {
    const idx = STAGES.indexOf((lead.status || 'NEW').toUpperCase());
    const next = STAGES[Math.max(0, Math.min(STAGES.length - 1, idx + dir))];
    setBusyLead(lead.id);
    setMsg('');
    try {
      await apiClient.put(`/marketing/leads/${lead.id}`, { status: next });
      setMsg(`Moved to ${next}.`);
      load();
    } catch (e: any) {
      setMsg(e?.response?.data?.message || 'Could not move the lead.');
    } finally {
      setBusyLead(null);
    }
  }

  if (bizLoading) return <LoadingBlock />;
  if (!business)
    return (
      <div className="space-y-4">
        <PageHead title="CRM & Leads" />
        <EmptyState title="No business yet" body="Complete onboarding first to manage enquiries." />
      </div>
    );

  const counts = {
    new: leads.filter((l) => l.status === 'NEW').length,
    contacted: leads.filter((l) => l.status === 'CONTACTED').length,
    qualified: leads.filter((l) => l.status === 'QUALIFIED').length,
    total: leads.length,
  };

  return (
    <div className="space-y-4">
      <PageHead title="CRM & Leads" sub="Organize enquiries and consent-based follow-ups.">
        <RefreshButton onRefresh={load} loading={loading} />
      </PageHead>

      {msg && <div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm">{msg}</div>}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="New leads" value={counts.new} />
        <KpiCard label="Contacted" value={counts.contacted} />
        <KpiCard label="Qualified" value={counts.qualified} />
        <KpiCard label="Total leads" value={counts.total} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Add a lead</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" className="w-full rounded-md border border-input px-3 py-1.5 text-sm" />
            <input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Email" className="w-full rounded-md border border-input px-3 py-1.5 text-sm" />
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Phone" className="w-full rounded-md border border-input px-3 py-1.5 text-sm" />
            <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className="w-full rounded-md border border-input px-3 py-1.5 text-sm bg-background">
              <option>MANUAL</option>
              <option>WEB_FORM</option>
              <option>WHATSAPP</option>
              <option>CALL</option>
              <option>REFERRAL</option>
            </select>
            <button onClick={addLead} disabled={adding || !form.name.trim()} className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">
              {adding ? <RefreshCw size={12} className="animate-spin" /> : <Plus size={13} />} Add lead
            </button>
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Pipeline</CardTitle>
          </CardHeader>
          <CardContent>
            {leads.length === 0 ? (
              <EmptyState title="No leads yet" body="Add your first enquiry, or let inbound channels (web form, WhatsApp) create leads automatically." />
            ) : (
              <div className="space-y-2">
                {leads.map((l: any) => (
                  <div key={l.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{l.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {l.source}{l.email ? ` · ${l.email}` : ''}{l.phone ? ` · ${l.phone}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button onClick={() => advance(l, -1)} disabled={busyLead === l.id || l.status === 'NEW'} className="rounded border px-2 py-1 text-xs disabled:opacity-30">◀</button>
                      <StatusPill status={l.status} />
                      <button onClick={() => advance(l, 1)} disabled={busyLead === l.id || l.status === 'CONVERTED' || l.status === 'LOST'} className="rounded border px-2 py-1 text-xs disabled:opacity-30">▶</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
