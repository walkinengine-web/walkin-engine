'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useBusiness, PageHead, EmptyState, LoadingBlock } from '@/components/dash/primitives';
import { apiClient } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Users, Mail, Phone, Calendar, ExternalLink } from 'lucide-react';
import { format } from 'date-fns';

type Lead = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  source: string;
  status: string;
  createdAt: string;
};

export default function LeadsPage() {
  const { business, loading: bizLoading } = useBusiness();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    if (!business) return;
    setLoading(true);
    try {
      const res = await apiClient.get(`/leads`, { params: { businessId: business.id, limit: 50 } });
      setLeads(res.data || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [business?.id]);

  if (bizLoading) return <LoadingBlock />;
  if (!business) {
    return (
      <div className="space-y-4">
        <PageHead title="Leads & CRM" sub="Track and manage your customer leads" />
        <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">Please set up your business first.</CardContent></Card>
      </div>
    );
  }

  const statusConfig: Record<string, { color: string }> = {
    NEW: { color: 'bg-blue-100 text-blue-700' },
    CONTACTED: { color: 'bg-amber-100 text-amber-700' },
    QUALIFIED: { color: 'bg-primary/10 text-primary' },
    CONVERTED: { color: 'bg-green-100 text-green-700' },
    LOST: { color: 'bg-gray-100 text-gray-700' },
  };

  return (
    <div className="space-y-6">
      <PageHead title="Leads & CRM" sub="Track and manage your customer leads" actions={
        <Button size="sm" variant="outline" onClick={load} disabled={loading}>
          <Users size={14} />
        </Button>
      } />

      {leads.length === 0 ? (
        <EmptyState
          title="No leads yet"
          body="Leads will appear here when customers contact you through your GBP or website."
          icon={<Users size={32} className="text-primary" />}
        />
      ) : (
        <div className="space-y-3">
          {leads.map((lead) => {
            const cfg = statusConfig[lead.status] || { color: 'bg-gray-100 text-gray-700' };
            return (
              <Card key={lead.id}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <p className="font-medium text-sm">{lead.name}</p>
                        <Badge className={cn('text-xs', cfg.color)}>{lead.status}</Badge>
                      </div>
                      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                        {lead.email && (
                          <span className="flex items-center gap-1">
                            <Mail size={12} />
                            {lead.email}
                          </span>
                        )}
                        {lead.phone && (
                          <span className="flex items-center gap-1">
                            <Phone size={12} />
                            {lead.phone}
                          </span>
                        )}
                        <span className="flex items-center gap-1">
                          <Calendar size={12} />
                          {format(new Date(lead.createdAt), 'MMM d, yyyy')}
                        </span>
                        <span className="flex items-center gap-1">
                          <ExternalLink size={12} />
                          {lead.source}
                        </span>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
