'use client';

import { useState, useEffect } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Building2, Save, CheckCircle2, Loader2 } from 'lucide-react';
import { apiClient } from '@/lib/api';

export function BusinessProfile() {
  const [profile, setProfile] = useState({
    name: '',
    description: '',
    email: '',
    phone: '',
    website: '',
    address: '',
    category: 'other',
  });
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      const data = await apiClient.get('/businesses', { params: { limit: 1 } });
      const biz = (data.data || [])[0];
      if (biz) {
        setBusinessId(biz.id);
        setProfile({
          name: biz.name || '',
          description: biz.description || '',
          email: biz.email || '',
          phone: biz.phone || '',
          website: biz.website || '',
          address: biz.address || '',
          category: biz.category || biz.industry || 'other',
        });
      }
    } catch (error) {
      console.error('Failed to fetch profile:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const updateField = (key: keyof typeof profile, value: string) =>
    setProfile((p) => ({ ...p, [key]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId) return;
    setIsSaving(true);
    setSaved(false);
    try {
      await apiClient.put(`/businesses/${businessId}`, profile);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (error: any) {
      alert(error?.response?.data?.message || 'Failed to update profile');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading business profile…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">My Business</h1>
        <p className="text-muted-foreground">
          This is how your business shows up to customers. Keep it up to date and we&apos;ll use it to work for you.
        </p>
      </div>

      <Card>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="flex items-center gap-3 rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">
            <Building2 size={18} />
            {profile.name ? `${profile.name} is set up and your team is working on it.` : 'No business yet — complete onboarding to set one up.'}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Business Name</label>
              <Input value={profile.name} onChange={(e) => updateField('name', e.target.value)} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Industry</label>
              <select
                value={profile.category}
                onChange={(e) => updateField('category', e.target.value)}
                className="w-full px-3 py-2 border border-input rounded-md"
              >
                <option value="restaurant_cafe">Restaurant / Cafe</option>
                <option value="salon_beauty">Salon / Beauty</option>
                <option value="pet_services">Pet Services</option>
                <option value="clinic">Clinic / Health</option>
                <option value="gym_fitness">Gym / Fitness</option>
                <option value="retail">Retail</option>
                <option value="home_services">Home Services</option>
                <option value="professional_services">Professional Services</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium mb-1">Description</label>
              <textarea
                value={profile.description}
                onChange={(e) => updateField('description', e.target.value)}
                className="w-full px-3 py-2 border border-input rounded-md"
                rows={3}
                placeholder="Short description of what your business does"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Email</label>
              <Input type="email" value={profile.email} onChange={(e) => updateField('email', e.target.value)} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Phone</label>
              <Input value={profile.phone} onChange={(e) => updateField('phone', e.target.value)} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Website</label>
              <Input value={profile.website} onChange={(e) => updateField('website', e.target.value)} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Address</label>
              <Input value={profile.address} onChange={(e) => updateField('address', e.target.value)} />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={isSaving || !businessId}>
              <Save size={16} />
              {isSaving ? 'Saving…' : 'Save Changes'}
            </Button>
            {saved && (
              <span className="flex items-center gap-1 text-sm text-green-600">
                <CheckCircle2 size={16} /> Saved
              </span>
            )}
          </div>
        </form>
      </Card>
    </div>
  );
}
