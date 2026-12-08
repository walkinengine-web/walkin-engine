'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { RefreshCw, CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import { useBusiness, PageHead, LoadingBlock } from '@/components/dash/primitives';
import { Settings } from '@/components/settings';
import { apiClient } from '@/lib/api';

export default function SettingsPage({ searchParams }: { searchParams?: { tab?: string } }) {
  const { business, loading: bizLoading } = useBusiness();
  const [activeTab, setActiveTab] = useState(searchParams?.tab || 'profile');

  // Integrations live data
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [providerStatus, setProviderStatus] = useState<any>(null);
  const [loadingIntegrations, setLoadingIntegrations] = useState(false);

  const loadIntegrations = async () => {
    if (!business) return;
    setLoadingIntegrations(true);
    try {
      const [intRes, statusRes] = await Promise.allSettled([
        apiClient.get('/integrations'),
        apiClient.get('/integrations/status'),
      ]);
      setIntegrations(intRes.status === 'fulfilled' ? (intRes.value?.data || intRes.value || []) : []);
      setProviderStatus(statusRes.status === 'fulfilled' ? (statusRes.value?.data || statusRes.value) : null);
    } finally {
      setLoadingIntegrations(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'integrations') {
      loadIntegrations();
    }
  }, [activeTab, business?.id]);

  if (bizLoading) return <LoadingBlock />;
  if (!business) {
    return (
      <div className="space-y-4">
        <PageHead title="Settings" sub="Manage your profile, integrations, plan, and team" />
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <p className="text-sm text-muted-foreground">Please set up your business first.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const gbpIntegration = integrations.find((i: any) => i.provider === 'GOOGLE_BUSINESS_PROFILE' || i.name?.toLowerCase().includes('google'));
  const gbpConnected = gbpIntegration?.status === 'CONNECTED' || providerStatus?.googleBusiness?.connected;

  return (
    <div className="space-y-6">
      <PageHead title="Settings" sub="Manage your profile, integrations, plan, and team" />

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="integrations">Integrations</TabsTrigger>
          <TabsTrigger value="plan">Plan</TabsTrigger>
          <TabsTrigger value="team">Team</TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Card>
            <CardHeader>
              <CardTitle>Business Profile</CardTitle>
            </CardHeader>
            <CardContent>
              <Settings />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="integrations">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Integrations</CardTitle>
                <Button variant="ghost" size="sm" onClick={loadIntegrations} disabled={loadingIntegrations}>
                  <RefreshCw size={14} className={loadingIntegrations ? 'animate-spin' : ''} />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {/* Google Business Profile */}
                <div className="flex items-center justify-between border-b border-border pb-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <p className="font-medium">Google Business Profile</p>
                      {gbpConnected ? (
                        <span className="flex items-center gap-1 text-xs text-green-600">
                          <CheckCircle2 size={14} /> Connected
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <XCircle size={14} /> Not connected
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">
                      {gbpConnected
                        ? `Connected${gbpIntegration?.connectedAt ? ` on ${new Date(gbpIntegration.connectedAt).toLocaleDateString()}` : ''}`
                        : 'Connect your GBP to sync reviews and insights'}
                    </p>
                    {gbpIntegration?.lastError && (
                      <p className="text-xs text-red-600 mt-1">Last error: {gbpIntegration.lastError}</p>
                    )}
                  </div>
                  {gbpConnected ? (
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => window.open('https://business.google.com', '_blank')}>
                        Open GBP
                      </Button>
                    </div>
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => window.location.href = '/onboarding'}>
                      Connect
                    </Button>
                  )}
                </div>

                {/* WhatsApp */}
                <div className="flex items-center justify-between border-b border-border pb-4">
                  <div>
                    <p className="font-medium">WhatsApp</p>
                    <p className="text-sm text-muted-foreground">Connect WhatsApp for customer messaging</p>
                  </div>
                  <Button variant="outline" size="sm">Connect</Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="plan">
          <Card>
            <CardHeader>
              <CardTitle>Plan & Usage</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div>
                  <p className="text-sm text-muted-foreground">Current Plan</p>
                  <p className="text-2xl font-bold">Growth</p>
                  <p className="text-sm text-muted-foreground">₹7,499/month</p>
                </div>
                <div className="space-y-2">
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span>Businesses</span>
                      <span>1/10</span>
                    </div>
                    <div className="h-2 bg-muted rounded-full overflow-hidden">
                      <div className="h-full bg-primary rounded-full" style={{ width: '10%' }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span>API Calls</span>
                      <span>234/50,000</span>
                    </div>
                    <div className="h-2 bg-muted rounded-full overflow-hidden">
                      <div className="h-full bg-primary rounded-full" style={{ width: '0.5%' }} />
                    </div>
                  </div>
                </div>
                <Button>Upgrade Plan</Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="team">
          <Card>
            <CardHeader>
              <CardTitle>Team</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div>
                  <p className="text-sm font-medium mb-2">Invite team member</p>
                  <div className="flex gap-2">
                    <input type="email" placeholder="email@example.com" className="flex-1 rounded-md border border-input px-3 py-2 text-sm" />
                    <Button size="sm">Send invite</Button>
                  </div>
                </div>
                <div className="border-t border-border pt-4">
                  <p className="text-sm font-medium mb-2">Team members</p>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm">you@email.com</span>
                      <span className="text-xs text-muted-foreground">Owner</span>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
