'use client';

import { Suspense, useState, useEffect } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import Link from 'next/link';
import { KeyRound, Loader2, CheckCircle2 } from 'lucide-react';
import { apiClient } from '@/lib/api';

function ResetInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) setError('Missing reset token. Please request a new link from the sign-in page.');
  }, [token]);

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await apiClient.post('/auth/reset-password', { token, password });
      setDone(true);
      setTimeout(() => router.replace('/login'), 1600);
    } catch (err: any) {
      setError(
        err.response?.data?.message ||
          'Could not reset the password. The link may have expired — request a new one.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background to-muted/30">
      <Card className="w-full max-w-md mx-4">
        <CardHeader className="text-center">
          <div className="flex items-center justify-center gap-2 mb-2">
            <div className="p-2 bg-primary rounded-lg text-primary-foreground">
              {done ? <CheckCircle2 className="size-5" /> : <KeyRound className="size-5" />}
            </div>
            <CardTitle className="text-2xl">{done ? 'Password updated' : 'Choose a new password'}</CardTitle>
          </div>
          <CardDescription>
            {done
              ? 'Your password has been changed. Redirecting to sign in…'
              : 'Enter a new password (min 8 characters) and confirm it.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {done ? (
            <Button onClick={() => router.replace('/login')} className="w-full">
              Go to sign in
            </Button>
          ) : (
            <>
              {error && (
                <div className="bg-destructive/10 text-destructive p-3 rounded-md text-sm mb-4">{error}</div>
              )}
              <form onSubmit={handleReset} className="space-y-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium">New password</label>
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    disabled={loading}
                    placeholder="Min 8 characters"
                    minLength={8}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Confirm password</label>
                  <Input
                    type="password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    required
                    disabled={loading}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading || !token}>
                  {loading ? <Loader2 className="animate-spin size-4 mr-2" /> : null}
                  {loading ? 'Updating…' : 'Update password'}
                </Button>
              </form>
            </>
          )}
          <p className="text-sm text-center text-muted-foreground mt-6">
            <Link href="/login" className="text-primary hover:underline">← Back to sign in</Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center">Loading…</div>}>
      <ResetInner />
    </Suspense>
  );
}
