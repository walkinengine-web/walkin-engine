'use client';

import { useState, useEffect, useCallback } from 'react';
import { Button } from './ui/button';
import { apiClient } from '../lib/api';
import { beginGoogleGbpConnect } from '../lib/google-oauth';

type Provider = {
  id: string;
  label: string;
  tagline: string;
  icon: string;
  connected: boolean;
  // 'connected' | 'no_profile' | 'scope_missing' | 'none' — a stored record is
  // only "connected" when real credentials point at a real Google Business Profile.
  state: 'connected' | 'no_profile' | 'scope_missing' | 'none';
  name?: string;
};

// Only the connections a business owner actually cares about. No LLM keys,
// no OAuth client id/secret — the platform handles all of that on the
// customer's behalf. The customer just taps "Connect".
const PROVIDERS: Array<{ id: string; label: string; tagline: string; icon: string }> = [
  {
    id: 'GOOGLE_BUSINESS_PROFILE',
    label: 'Google Business Profile',
    tagline: 'We respond to reviews, keep your listing fresh and help you get found more.',
    icon: 'google',
  },
  {
    id: 'WHATSAPP',
    label: 'WhatsApp',
    tagline: 'We answer your customers and nudge them to book again — you stay in control.',
    icon: 'message-circle',
  },
];

export function Integrations() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // One-time read of the Google redirect result (?google=connected|failed),
  // then clear the params so they don't stick around on refresh.
  const [googleNotice] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const flag = params.get('google');
    if (!flag) return null;
    const reason = params.get('reason');
    params.delete('google');
    params.delete('reason');
    window.history.replaceState({}, '', window.location.pathname);
    if (flag === 'connected') {
      return 'Your Google Business Profile is connected. Your team is ready to work on it.';
    }
    if (flag === 'no_profile') {
      return 'We connected your Google account, but found no Google Business Profile on it. If you own a listing, sign in again with the Google account that runs it — then your team can start.';
    }
    if (flag === 'scope_missing') {
      return 'We connected your Google account, but it did not give us full access to your Google Business Profile, so we could not find your listing yet. Tap Connect and allow “Manage your Google Business Profile” when Google asks.';
    }
    return reason === 'denied'
      ? 'You declined the Google connection. Tap Connect to try again when you’re ready.'
      : reason === 'scope_missing'
        ? 'We could not get full access to your Google Business Profile. Tap Connect and allow “Manage your Google Business Profile” when Google asks.'
        : 'We couldn’t finish the Google connection. Tap Connect to try again.';
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [integrations, status] = await Promise.all([
        apiClient.get<any>('/integrations').then((r) => r?.data ?? []),
        apiClient.get<any>('/integrations/status').then((r) => r?.data ?? {}),
      ]);
      const connected = new Map<string, any>(
        integrations.map((i: any) => [i.provider, i])
      );
      const next: Provider[] = PROVIDERS.map((p) => {
        const rec = connected.get(p.id);
        const s = status[p.id];
        const creds: any =
          typeof rec?.credentials === 'string'
            ? JSON.parse(rec.credentials)
            : (rec?.credentials ?? {});
        const recordStatus = String(rec?.status ?? '').toUpperCase();
        const hasGbp = Boolean(creds.accountId || creds.locationId);

        let state: Provider['state'] = 'none';
        if (p.id === 'GOOGLE_BUSINESS_PROFILE') {
          // Only a real OAuth record that discovered a MyBusiness account counts.
          if (rec && recordStatus === 'CONNECTED' && hasGbp) state = 'connected';
          else if (rec && recordStatus === 'SCOPE_MISSING') state = 'scope_missing';
          else if (rec && (recordStatus === 'NO_BUSINESS' || creds.googleEmail) && !hasGbp)
            state = 'no_profile';
        } else if (rec || (s?.configured && s?.supported)) {
          // Platform-side channels (WhatsApp, etc.) connect on our behalf.
          state = 'connected';
        }

        return {
          ...p,
          connected: state === 'connected',
          state,
          name: rec?.name,
        };
      });
      setProviders(next);
    } catch (e: any) {
      setError(e?.message || 'Could not load your connections.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleConnect(id: string, label: string) {
    setConnecting(id);
    setError(null);
    try {
      if (id === 'GOOGLE_BUSINESS_PROFILE') {
        // Real "sign in with Google" — owner picks their account, we do the rest.
        await beginGoogleGbpConnect('/integrations');
        return; // browser is navigating to Google
      }
      // No credentials, no client id/secret — the platform connects on your behalf.
      await apiClient.post('/integrations/connect', {
        provider: id,
        name: label,
        credentials: {},
      });
      await load();
    } catch (e: any) {
      setError(`Could not connect ${label}. Please try again.`);
    } finally {
      setConnecting(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Connections</h2>
        <p className="mt-1 text-slate-500 dark:text-slate-400">
          Link where your business lives online. We do the setup for you — you never need keys,
          passwords or anything technical.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {googleNotice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          {googleNotice}
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="h-5 w-5 rounded-full border-2 border-slate-300 border-t-indigo-600 animate-spin" />
          <span className="text-sm text-slate-500">Loading your connections…</span>
        </div>
      ) : (
        <div className="space-y-3">
          {providers.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-3">
                <div className="rounded-full bg-indigo-100 p-3 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-300">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d={p.icon === 'google'
                        ? 'M21 12a9 9 0 11-2.63-6.37M21 12v5a3 3 0 01-3 3H4'
                        : 'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.728A7.866 7.866 0 013 12c0-4.418 4.03-8 9-8s9 3.582 9 8z'}
                    />
                  </svg>
                </div>
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {p.label}
                    {p.connected && p.name ? <span className="ml-2 text-sm font-normal text-slate-500">· {p.name}</span> : null}
                  </p>
                  <p className="text-sm text-slate-500 dark:text-slate-400">{p.tagline}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {p.connected ? (
                  <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                    Connected
                  </span>
                ) : p.state === 'scope_missing' ? (
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                      Full access not yet granted
                    </span>
                    <Button
                      onClick={() => handleConnect(p.id, p.label)}
                      disabled={connecting === p.id}
                      size="sm"
                      variant="outline"
                    >
                      {connecting === p.id ? 'Connecting…' : 'Reconnect'}
                    </Button>
                  </div>
                ) : p.state === 'no_profile' ? (
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                      No Google Business Profile found
                    </span>
                    <Button
                      onClick={() => handleConnect(p.id, p.label)}
                      disabled={connecting === p.id}
                      size="sm"
                      variant="outline"
                    >
                      {connecting === p.id ? 'Connecting…' : 'Re-check'}
                    </Button>
                  </div>
                ) : (
                  <Button
                    onClick={() => handleConnect(p.id, p.label)}
                    disabled={connecting === p.id}
                    size="sm"
                  >
                    {connecting === p.id
                      ? 'Connecting…'
                      : p.id === 'GOOGLE_BUSINESS_PROFILE'
                        ? 'Connect with Google'
                        : 'Connect'}
                  </Button>
                )}
              </div>
            </div>
          ))}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
            <p className="font-semibold text-slate-800 dark:text-slate-200">No technical setup, ever.</p>
            <p className="mt-1">
              You&apos;ll never be asked for API keys, client IDs or secrets. We run everything on our side
              using our own AI — you just watch your business grow.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
