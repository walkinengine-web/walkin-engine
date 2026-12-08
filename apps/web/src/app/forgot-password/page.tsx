'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import Link from 'next/link';
import { KeyRound, Loader2, MailCheck, Copy } from 'lucide-react';
import { apiClient } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [devLink, setDevLink] = useState<string | null>(null);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      setError('Please enter your account email');
      return;
    }
    setLoading(true);
    setError('');
    try {
      // apiClient unwraps response.data → the ApiResponse body lands here.
      const res: any = await apiClient.post('/auth/forgot-password', { email });
      setSent(true);
      // Dev-mode honesty: when SMTP isn't configured the API returns the
      // signed link instead of emailing it — surface it so the flow can be
      // completed locally without pretending an email was delivered.
      if (res?.link) setDevLink(res.link);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not send the reset link. Please try again.');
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
              <KeyRound className="size-5" />
            </div>
            <CardTitle className="text-2xl">Reset your password</CardTitle>
          </div>
          <CardDescription>
            Enter your account email. If it exists, you&apos;ll get a reset link valid for 1 hour.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error && !sent && (
            <div className="bg-destructive/10 text-destructive p-3 rounded-md text-sm mb-4">{error}</div>
          )}

          {!sent ? (
            <form onSubmit={handleSend} className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Email</label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={loading}
                  placeholder="you@business.com"
                />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? <Loader2 className="animate-spin size-4 mr-2" /> : null}
                {loading ? 'Sending…' : 'Send reset link'}
              </Button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="bg-primary/10 p-4 rounded-md text-sm flex items-start gap-3">
                <MailCheck className="size-5 text-primary shrink-0 mt-0.5" />
                <div>
                  A reset link has been sent to <b>{email}</b> if that email is registered. The link is valid
                  for 1 hour.
                </div>
              </div>
              {devLink && (
                <div className="bg-secondary p-4 rounded-md text-sm space-y-2">
                  <div className="font-medium flex items-center gap-2">
                    <Copy className="size-4" /> Developer mode (no SMTP configured)
                  </div>
                  <p className="text-muted-foreground text-xs">
                    Email delivery isn&apos;t set up in this environment, so here is the signed link directly:
                  </p>
                  <a
                    href={devLink}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary break-all hover:underline text-xs font-mono"
                  >
                    {devLink}
                  </a>
                </div>
              )}
              <div className="text-sm text-muted-foreground text-center">
                Remembered it? <Link href="/login" className="text-primary hover:underline">Sign in</Link>
              </div>
            </div>
          )}

          <p className="text-sm text-center text-muted-foreground mt-6">
            <Link href="/login" className="text-primary hover:underline">← Back to sign in</Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
