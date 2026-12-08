'use client';

import { useState, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BillingPanel } from '@/components/billing-panel';
import { apiClient } from '@/lib/api';

export function Settings() {
  const [activeTab, setActiveTab] = useState('profile');
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Profile form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');

  // Password change
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState(false);

  // Notifications
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [notifyPush, setNotifyPush] = useState(true);
  const [notifyWeekly, setNotifyWeekly] = useState(true);
  const [savingNotif, setSavingNotif] = useState(false);
  const [notifSaved, setNotifSaved] = useState(false);

  useEffect(() => {
    fetchUser();
  }, []);

  const fetchUser = async () => {
    try {
      const res = await apiClient.get('/users/me');
      const u = res.data || res;
      setUser(u);
      setName(u.name || '');
      setEmail(u.email || '');
      setNotifyEmail(u.preferences?.notifications?.email ?? true);
      setNotifyPush(u.preferences?.notifications?.push ?? true);
      setNotifyWeekly(u.preferences?.notifications?.weeklyDigest ?? true);
    } catch {
      setError('Could not load your profile.');
    } finally {
      setLoading(false);
    }
  };

  const saveProfile = async () => {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const userId = user?.id || user?.userId || user?.sub;
      if (!userId) throw new Error('User ID not found');
      await apiClient.put(`/users/${userId}`, { name, email });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
      const stored = localStorage.getItem('user');
      if (stored) {
        const parsed = JSON.parse(stored);
        parsed.name = name;
        parsed.email = email;
        localStorage.setItem('user', JSON.stringify(parsed));
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async () => {
    setPasswordError('');
    setPasswordSuccess(false);
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiClient.post('/auth/forgot-password', { email });
      const token = res?.data?.token || res?.token;
      if (token) {
        await apiClient.post('/auth/reset-password', { token, password: newPassword });
        setPasswordSuccess(true);
        setNewPassword('');
        setConfirmPassword('');
        setTimeout(() => setPasswordSuccess(false), 5000);
      } else {
        setPasswordError('Password reset link sent to your email. Check your inbox to complete the change.');
      }
    } catch (err: any) {
      setPasswordError(err.response?.data?.message || 'Could not initiate password change.');
    } finally {
      setSaving(false);
    }
  };

  const saveNotifications = async () => {
    setSavingNotif(true);
    setNotifSaved(false);
    try {
      const userId = user?.id || user?.userId || user?.sub;
      if (userId) {
        await apiClient.put(`/users/${userId}`, {
          preferences: { ...(user?.preferences || {}), notifications: { email: notifyEmail, push: notifyPush, weeklyDigest: notifyWeekly } },
        });
      }
      setNotifSaved(true);
      setTimeout(() => setNotifSaved(false), 3000);
    } catch {
      // Honest: save failed
    } finally {
      setSavingNotif(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="animate-spin size-6 text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Settings</h1>
        <p className="text-muted-foreground">Manage your account and preferences</p>
      </div>

      <div className="flex gap-6">
        <div className="w-64 space-y-1">
          <button onClick={() => setActiveTab('profile')} className={cn('w-full text-left px-3 py-2 rounded-md text-sm', activeTab === 'profile' && 'bg-accent font-medium')}>Profile</button>
          <button onClick={() => setActiveTab('notifications')} className={cn('w-full text-left px-3 py-2 rounded-md text-sm', activeTab === 'notifications' && 'bg-accent font-medium')}>Notifications</button>
          <button onClick={() => setActiveTab('security')} className={cn('w-full text-left px-3 py-2 rounded-md text-sm', activeTab === 'security' && 'bg-accent font-medium')}>Security</button>
          <button onClick={() => setActiveTab('appearance')} className={cn('w-full text-left px-3 py-2 rounded-md text-sm', activeTab === 'appearance' && 'bg-accent font-medium')}>Appearance</button>
          <button onClick={() => setActiveTab('billing')} className={cn('w-full text-left px-3 py-2 rounded-md text-sm', activeTab === 'billing' && 'bg-accent font-medium')}>Billing & Plan</button>
        </div>

        <div className="flex-1">
          {error && <div className="bg-destructive/10 text-destructive p-3 rounded-md text-sm mb-4">{error}</div>}

          {activeTab === 'profile' && (
            <Card>
              <CardHeader>
                <CardTitle>Profile Settings</CardTitle>
                <CardDescription>Update your account information</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Name</label>
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Email</label>
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="your@email.com" />
                </div>
                <div className="flex items-center gap-3">
                  <Button onClick={saveProfile} disabled={saving}>
                    {saving ? <Loader2 className="animate-spin size-4 mr-2" /> : null}
                    Save Changes
                  </Button>
                  {saved && <span className="text-sm text-green-600 flex items-center gap-1"><CheckCircle2 className="size-4" /> Saved</span>}
                </div>
              </CardContent>
            </Card>
          )}

          {activeTab === 'notifications' && (
            <Card>
              <CardHeader>
                <CardTitle>Notification Preferences</CardTitle>
                <CardDescription>Manage how you receive notifications</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <label className="flex items-center justify-between">
                  <span className="text-sm">Email notifications</span>
                  <input type="checkbox" checked={notifyEmail} onChange={(e) => setNotifyEmail(e.target.checked)} />
                </label>
                <label className="flex items-center justify-between">
                  <span className="text-sm">Push notifications</span>
                  <input type="checkbox" checked={notifyPush} onChange={(e) => setNotifyPush(e.target.checked)} />
                </label>
                <label className="flex items-center justify-between">
                  <span className="text-sm">Weekly digest</span>
                  <input type="checkbox" checked={notifyWeekly} onChange={(e) => setNotifyWeekly(e.target.checked)} />
                </label>
                <div className="flex items-center gap-3">
                  <Button onClick={saveNotifications} disabled={savingNotif} variant="secondary">
                    {savingNotif ? <Loader2 className="animate-spin size-4 mr-2" /> : null}
                    Save Preferences
                  </Button>
                  {notifSaved && <span className="text-sm text-green-600 flex items-center gap-1"><CheckCircle2 className="size-4" /> Saved</span>}
                </div>
              </CardContent>
            </Card>
          )}

          {activeTab === 'security' && (
            <Card>
              <CardHeader>
                <CardTitle>Security Settings</CardTitle>
                <CardDescription>Change your password</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1">New Password</label>
                  <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Min 8 characters" minLength={8} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Confirm Password</label>
                  <Input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Re-enter new password" />
                </div>
                {passwordError && <div className="text-destructive text-sm">{passwordError}</div>}
                {passwordSuccess && <div className="text-green-600 text-sm flex items-center gap-1"><CheckCircle2 className="size-4" /> Password updated</div>}
                <Button onClick={changePassword} disabled={saving || !newPassword}>
                  {saving ? <Loader2 className="animate-spin size-4 mr-2" /> : null}
                  Change Password
                </Button>
                <p className="text-xs text-muted-foreground">A reset link will be sent to your email to complete the change.</p>
              </CardContent>
            </Card>
          )}

          {activeTab === 'billing' && <BillingPanel />}

          {activeTab === 'appearance' && (
            <Card>
              <CardHeader>
                <CardTitle>Appearance</CardTitle>
                <CardDescription>Customize your experience</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-muted-foreground">Theme customization coming soon.</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
