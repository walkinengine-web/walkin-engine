'use client';

import { Suspense, useState, useEffect } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import Link from 'next/link';
import { MailCheck, Loader2, CheckCircle2, Copy } from 'lucide-react';
import { apiClient } from '@/lib/api';

function VerifyInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token') || '';

  const [state, setState] = useState<'working' | 'ok' | 'error'>('working');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const verify = async (tok: string) => {
    setBusy(true);
    setState('working');
    setMessage('');
    try {
      await apiClient.post('/auth/email/verify', { token: tok });
      setState('ok');
      setTimeout(() => router.replace('/onboarding'), 1600);
    } catch (err: any) {
      setState('error');
      setMessage(err.response?.data?.message || 'Verification failed. The link may have expired.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (token) verify(token);
    else {
      setState('error');
      setMessage('Missing verification token. Request a new link to verify your email.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background to-muted/30">
      <Card className="w-full max-w-md mx-4">
        <CardHeader className="text-center">
          <div className="flex items-center justify-center gap-2 mb-2">
            <div className="p-2 bg-primary rounded-lg text-primary-foreground">
              {state === 'ok' ? <CheckCircle2 className="size-5" /> : <MailCheck className="size-5" />}
            </div>
            <CardTitle className="text-2xl">
              {state === 'working' ? 'Verifying…' : state === 'ok' ? 'Email verified' : 'Verification'}
            </CardTitle>
          </div>
          <CardDescription>
            {state === 'working'
              ? 'Confirming your account. Redirecting shortly…'
              : state === 'ok'
                ? 'Your email is confirmed. Taking you to setup…'
                : 'Confirm your account to continue setting up your workspace.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {message && (
            <div className="bg-destructive/10 text-destructive p-3 rounded-md text-sm mb-4">{message}</div>
          )}

          {state === 'error' && token && (
            <Button onClick={() => verify(token)} disabled={busy} className="w-full">
              {busy ? <Loader2 className="animate-spin size-4 mr-2" /> : null}
              Retry verification
            </Button>
          )}

          {state === 'error' && !token && (
            <Button
              onClick={async () => {
                setBusy(true);
                try {
                  const stored = localStorage.getItem('user');
                  const email = stored ? ((JSON.parse(stored) as any)?.email as string) : '';
                  if (email) await apiClient.post('/auth/email/verify-link', { email });
                } catch {
                  /* honest: surface below */
                } finally {
                  setBusy(false);
                  setMessage('Request a new verification link from your sign-in email, then try again.');
                }
              }}
              disabled={busy}
              className="w-full"
            >
              {busy ? <Loader2 className="animate-spin size-4 mr-2" /> : <Copy className="size-4 mr-2" />}
              Request a new link
            </Button>
          )}

          <p className="text-sm text-center text-muted-foreground mt-6">
            <Link href="/login" className="text-primary hover:underline">← Back to sign in</Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center">Verifying…</div>}>
      <VerifyInner />
    </Suspense>
  );
}
