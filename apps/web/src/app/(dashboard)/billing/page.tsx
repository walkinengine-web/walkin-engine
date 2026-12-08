'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useBusiness, PageHead, EmptyState, LoadingBlock } from '@/components/dash/primitives';
import { apiClient } from '@/lib/api';
import { CreditCard, CheckCircle2, ExternalLink } from 'lucide-react';

type Plan = {
  id: string;
  name: string;
  price: number;
  features: string[];
};

type Subscription = {
  plan: Plan;
  status: string;
  renewalDate: string;
};

export default function BillingPage() {
  const { business, loading: bizLoading } = useBusiness();
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    if (!business) return;
    setLoading(true);
    try {
      const res = await apiClient.get(`/billing/subscription/${business.id}`);
      setSubscription(res.data || null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [business?.id]);

  if (bizLoading) return <LoadingBlock />;
  if (!business) {
    return (
      <div className="space-y-4">
        <PageHead title="Billing & Subscription" sub="Manage your plan and billing" />
        <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">Please set up your business first.</CardContent></Card>
      </div>
    );
  }

  const statusColor = subscription?.status === 'ACTIVE' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700';

  return (
    <div className="space-y-6">
      <PageHead title="Billing & Subscription" sub="Manage your plan and billing" />

      {subscription ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>Current Plan</span>
              <Badge className={statusColor}>{subscription.status}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div>
                <h3 className="text-2xl font-bold">{subscription.plan.name}</h3>
                <p className="text-3xl font-bold text-primary mt-2">${subscription.plan.price}<span className="text-sm text-muted-foreground">/mo</span></p>
              </div>
              <div className="space-y-2">
                {subscription.plan.features.map((feature, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    <CheckCircle2 size={14} className="text-green-600" />
                    {feature}
                  </div>
                ))}
              </div>
              <div className="pt-4 border-t">
                <p className="text-sm text-muted-foreground">Next renewal: {new Date(subscription.renewalDate).toLocaleDateString()}</p>
                <div className="flex gap-2 mt-3">
                  <Button size="sm" variant="outline">Manage Payment</Button>
                  <Button size="sm" variant="outline"><ExternalLink size={14} className="mr-1" />View Invoices</Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : (
        <EmptyState
          title="No active subscription"
          body="Choose a plan to start growing your business with WALKIN AI."
          icon={<CreditCard size={32} className="text-primary" />}
        />
      )}
    </div>
  );
}
