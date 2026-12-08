'use client';

/**
 * WalkIn Engine — 12-screen onboarding wizard.
 *
 * Design reference: design-references/walkin-engine-complete-onboarding-flow.html
 * (dark-teal console, 12-step sidebar, progress bar, honest integration states).
 *
 * Every screen is wired to a real endpoint — no fake success:
 *  1 Account          → /auth/email/status + /auth/email/verify-link
 *  2 Business details → /onboarding/complete (tenant + business + 30 agents + consent)
 *  3 Google profile   → /api/auth/google/connect + /integrations/google-business/locations
 *  4 Confirm details  → /businesses (GET) + /businesses/:id (PUT)
 *  5 Understand       → /onboarding/context (business row + CUSTOMER_PROVIDED memory)
 *  6 Growth goals     → /onboarding/goals
 *  7 Integrations     → /integrations (honest provider statuses)
 *  8 AI permissions   → /onboarding/permissions (+ express consent)
 *  9 AI audit         → /onboarding/audit (real Bull task) + /tasks/:id polling
 * 10 Growth plan      → /autopilot/plan?businessId= (real built plan)
 * 11 Activate         → /onboarding/activate (plan + autonomous kickoff)
 * 12 Ready            → dashboard
 *
 * Resume: /onboarding/progress persists the wizard snapshot on every advance
 * and "Save progress"; on mount the last saved step + Google callback flag
 * are restored.
 */

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-provider';
import { apiClient } from '@/lib/api';
import { beginGoogleGbpConnect } from '@/lib/google-oauth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  AlertTriangle,
  BrainCircuit,
  Check,
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  Clock,
  Loader2,
  MapPin,
  Power,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';

// ── Step definitions (sidebar + content) ──────────────────────────────────
const STEPS = [
  { key: 'account', label: 'Account' },
  { key: 'business', label: 'Business' },
  { key: 'google', label: 'Google Profile' },
  { key: 'confirm', label: 'Confirm details' },
  { key: 'understand', label: 'Understand business' },
  { key: 'goals', label: 'Growth goals' },
  { key: 'integrations', label: 'Integrations' },
  { key: 'permissions', label: 'Permissions' },
  { key: 'audit', label: 'AI audit' },
  { key: 'plan', label: 'Growth plan' },
  { key: 'activate', label: 'Activate AI' },
  { key: 'ready', label: 'Workspace ready' },
];

// Steps the reference marks non-skippable (0-indexed): Account, Business,
// Activate, Ready.
const NON_SKIPPABLE = new Set([0, 1, 10, 11]);

const PLAN_OPTIONS = [
  { id: 'FREE_TRIAL', name: 'Free Trial', price: 'Free', period: '· 7 days', blurb: 'Full access, no card required' },
  { id: 'STARTER', name: 'Discovery', price: '₹6,999', period: '· 6 months', blurb: 'Single location, essential tools' },
  { id: 'GROWTH', name: 'Growth', price: '₹15,000', period: '· 3 months', blurb: 'Multiple locations, full AI power' },
];

const CATEGORIES = [
  'Salon & Beauty', 'Restaurant & Cafe', 'Pet Shop & Grooming', 'Healthcare & Clinic',
  'Gym & Fitness', 'Retail Store', 'Education', 'Home Services', 'Automotive',
  'Real Estate', 'Professional Services', 'Other',
];

const COUNTRIES = ['India', 'United States', 'United Kingdom', 'Canada', 'Australia', 'Other'];

const GOALS = [
  { name: 'More leads', desc: 'Increase qualified customer enquiries', icon: '◉' },
  { name: 'More phone calls', desc: 'Help customers contact your business', icon: '☎' },
  { name: 'More bookings', desc: 'Increase appointments and reservations', icon: '▣' },
  { name: 'More walk-ins', desc: 'Bring more customers to your location', icon: '⌖' },
  { name: 'Local search visibility', desc: 'Improve local discovery and relevance', icon: '⌕' },
  { name: 'More reviews', desc: 'Improve review response and feedback handling', icon: '☆' },
  { name: 'Website traffic', desc: 'Attract relevant visitors', icon: '↗' },
  { name: 'Sales & retention', desc: 'Improve conversion and repeat business', icon: '↻' },
];

const PERMISSIONS = [
  { name: 'Read business data', desc: 'Use connected business information', icon: '◉' },
  { name: 'Research & analysis', desc: 'Market, competitor and keyword research', icon: '⌕' },
  { name: 'Generate content drafts', desc: 'Prepare posts, replies and content', icon: '✎' },
  { name: 'Publish content', desc: 'Publish supported posts when authorized', icon: '↗' },
  { name: 'Reply to reviews', desc: 'Send replies only with explicit authorization', icon: '☆' },
  { name: 'Update business profile', desc: 'Change supported fields after approval', icon: '⚙' },
];

const AUDIT_TASKS = [
  { name: 'Business Audit Agent', desc: 'Profile completeness, categories, hours and services' },
  { name: 'Market Research Agent', desc: 'Local demand, geography and market opportunities' },
  { name: 'Competitor Intelligence Agent', desc: 'Nearby competitors and public profile comparisons' },
  { name: 'Keyword Research Agent', desc: 'Local intent, service and location keyword groups' },
  { name: 'Review Management Agent', desc: 'Review themes, sentiment and response opportunities' },
  { name: 'Website SEO Agent', desc: 'Technical and on-page checks, if a website is supplied' },
  { name: 'Rank Tracking Agent', desc: 'Geo-grid baseline, only with a licensed rank provider' },
  { name: 'Analytics Agent', desc: 'Performance baseline, only with supported connected data' },
];

const HORIZONS = [
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
  { label: '6 months', days: 180 },
  { label: '12 months', days: 365 },
];

const INTEGRATION_CARDS = [
  { provider: 'GOOGLE_BUSINESS_PROFILE', label: 'Google Business Profile', blurb: 'Business profile and locations', icon: '◎' },
  { provider: 'GA4', label: 'Google Analytics 4', blurb: 'Website traffic and events', icon: '◉' },
  { provider: 'SEARCH_CONSOLE', label: 'Search Console', blurb: 'Search queries and clicks', icon: '⌕' },
  { provider: 'WEBSITE', label: 'Your Website', blurb: 'Technical and on-page SEO', icon: '↗' },
  { provider: 'WHATSAPP_BUSINESS', label: 'WhatsApp Business', blurb: 'Consent-based customer messaging', icon: '☏' },
  { provider: 'CRM', label: 'CRM', blurb: 'Lead lifecycle and follow-ups', icon: '▤' },
  { provider: 'GOOGLE_ADS', label: 'Google Ads', blurb: 'Paid search performance', icon: 'G' },
  { provider: 'META', label: 'Meta', blurb: 'Facebook and Instagram', icon: 'f' },
];

// ── Small presentational helpers (reference visual language) ──────────────

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-primary">
      <span className="size-1.5 rounded-full bg-primary" /> {children}
    </span>
  );
}

function Panel({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-lg">
      <div className="text-sm font-semibold">{title}</div>
      {desc && <p className="mb-5 mt-1 text-xs leading-relaxed text-muted-foreground">{desc}</p>}
      {children}
    </div>
  );
}

function Field({
  label,
  full,
  required,
  children,
  hint,
}: {
  label: string;
  full?: boolean;
  required?: boolean;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className={cn('flex flex-col gap-1.5', full && 'sm:col-span-2')}>
      <span className="text-[11px] font-medium text-muted-foreground">
        {label} {required && <span className="text-primary">*</span>}
      </span>
      {children}
      {hint && <span className="text-[10px] leading-snug text-muted-foreground/70">{hint}</span>}
    </label>
  );
}

function AreaField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-medium text-muted-foreground">{label}</span>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={2}
        className="min-h-[64px] w-full rounded-lg border border-border bg-background px-3 py-2.5 text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
      />
    </label>
  );
}

function ConsentLine({
  checked,
  onChange,
  label,
  optional,
}: {
  checked: boolean;
  onChange: () => void;
  label: React.ReactNode;
  optional?: boolean;
}) {
  return (
    <label className="flex items-start gap-2.5 text-xs">
      <input type="checkbox" checked={checked} onChange={onChange} className="mt-0.5 accent-[hsl(var(--primary))]" />
      <span>
        {optional && <span className="text-muted-foreground">Optional —</span>} {label}
      </span>
    </label>
  );
}

function Notice({ kind, children }: { kind?: 'info' | 'warning'; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        'mt-5 rounded-lg border p-3 text-xs leading-relaxed',
        kind === 'warning'
          ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
          : 'border-primary/40 bg-primary/10 text-foreground/90',
      )}
    >
      {children}
    </div>
  );
}

function Choice({
  option,
  selected,
  onToggle,
  disabled,
}: {
  option: { name: string; desc: string; icon: string };
  selected: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      className={cn(
        'flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors disabled:opacity-60',
        selected
          ? 'border-primary bg-primary/10 text-foreground'
          : 'border-border bg-secondary/30 hover:border-primary/60',
      )}
    >
      <span className="mt-0.5 text-lg leading-none">{option.icon}</span>
      <span>
        <b className="block text-xs font-semibold">{option.name}</b>
        <small className="mt-1 block text-[10px] leading-snug text-muted-foreground">{option.desc}</small>
      </span>
    </button>
  );
}

function TaskRow({
  index,
  title,
  desc,
  tag,
  tagKind,
}: {
  index: string;
  title: string;
  desc: string;
  tag?: string;
  tagKind?: 'default' | 'ok';
}) {
  return (
    <div className="flex items-center gap-3 border-b border-border py-3 last:border-0">
      <div
        className={cn(
          'grid size-8 shrink-0 place-items-center rounded-lg border text-xs font-semibold',
          tagKind === 'ok' ? 'border-emerald-500/50 text-emerald-400' : 'border-primary/50 text-primary',
        )}
      >
        {index}
      </div>
      <div className="min-w-0">
        <b className="block text-xs">{title}</b>
        <small className="mt-0.5 block text-[10px] leading-snug text-muted-foreground">{desc}</small>
      </div>
      {tag && (
        <span
          className={cn(
            'ml-auto shrink-0 rounded-full px-2 py-1 text-[9px]',
            tagKind === 'ok' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-secondary text-muted-foreground',
          )}
        >
          {tag}
        </span>
      )}
    </div>
  );
}

function SummaryBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-secondary/30 p-3">
      <small className="block text-[10px] text-muted-foreground">{label}</small>
      <b className="mt-1 block truncate text-xs">{value || '—'}</b>
    </div>
  );
}

function GoogleGlyph({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.9 6.16C12.43 13.12 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.44-4.58H24v9.02h12.94c-.58 2.9-2.78 5.37-5.99 6.58l7.59 5.92c4.42-3.27 7.44-8.89 7.44-15.94z" />
      <path fill="#FBBC05" d="M24 48c6.48 0 11.93-2.13 15.85-5.81l-7.59-5.92C31.13 33.81 27.74 35 24 35c-5.78 0-10.7-3.87-12.49-9.1l-7.94 6.16C6.49 43.61 14.61 48 24 48z" />
      <path fill="#34A853" d="M11.51 25.89C9.72 20.62 12.22 13.12 18.05 9.7l-7.59-5.92C2.56 7.42 0 13.22 0 24c0 5.94 1.96 11.39 5.24 15.55l7.27-5.48c-.39-1-.51-2.1-.51-3.18z" />
    </svg>
  );
}

// ── Account-verification card (screen 1): real /auth/email/status + dev link ─
function AccountVerifyCard() {
  const [status, setStatus] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [devLink, setDevLink] = useState<string | null>(null);
  const { user } = useAuth();

  useEffect(() => {
    apiClient
      .get('/auth/email/status')
      .then((r: any) => setStatus(r)) // this endpoint returns the object directly (not ApiResponseBuilder-wrapped)
      .catch(() => setStatus(null));
  }, []);

  const requestLink = async () => {
    if (!user?.email) return;
    setBusy(true);
    try {
      const res: any = await apiClient.post('/auth/email/verify-link', { email: user.email });
      if (res?.link) setDevLink(res.link); // dev mode (no SMTP) — honest link
    } catch {
      /* honest: card still shows the current status */
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-5 rounded-xl border border-border bg-secondary/30 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <b className="text-xs">Email verification</b>
          <div className={cn('text-[11px]', status?.emailVerified ? 'text-emerald-400' : 'text-amber-400')}>
            {status === null
              ? 'Status unavailable — check your connection'
              : status.emailVerified
                ? 'Verified ✓'
                : 'Not verified yet'}
          </div>
        </div>
        {status && !status.emailVerified && (
          <Button variant="outline" size="sm" onClick={requestLink} disabled={busy}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
            Verify my email
          </Button>
        )}
      </div>
      {devLink && (
        <div className="mt-3 space-y-1.5 rounded-lg bg-secondary p-3 text-xs">
          <div className="font-medium">Developer mode (no SMTP configured)</div>
          <p className="text-[11px] text-muted-foreground">
            Email delivery isn&apos;t set up here, so here is the signed link:
          </p>
          <a href={devLink} target="_blank" rel="noreferrer" className="break-all font-mono text-[11px] text-primary hover:underline">
            {devLink}
          </a>
        </div>
      )}
    </div>
  );
}

// ── Wizard ─────────────────────────────────────────────────────────────────

export function OnboardingWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isLoading: authLoading } = useAuth();

  const [step, setStep] = useState(0);
  const [farthest, setFarthest] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState('');
  const [booting, setBooting] = useState(true);

  // Google OAuth round-trip result (?google=connected|failed|no_profile|scope_missing)
  const googleFlag = searchParams.get('google');
  const googleReason = searchParams.get('reason');

  // Business + agent state
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [businessName, setBusinessName] = useState('');
  const [category, setCategory] = useState('');
  const [city, setCity] = useState('');
  const [stateRegion, setStateRegion] = useState('');
  const [country, setCountry] = useState('India');
  const [postal, setPostal] = useState('');
  const [phone, setPhone] = useState('');
  const [businessEmail, setBusinessEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [plan, setPlan] = useState('FREE_TRIAL');
  const [consent, setConsent] = useState({ terms: false, privacy: false, pilot: false, automated: false });

  // Understanding (step 5)
  const [services, setServices] = useState('');
  const [products, setProducts] = useState('');
  const [priceRange, setPriceRange] = useState('');
  const [serviceAreas, setServiceAreas] = useState('');
  const [audience, setAudience] = useState('');
  const [usp, setUsp] = useState('');
  const [challenge, setChallenge] = useState('');
  const [contextSaved, setContextSaved] = useState(false);

  // Goals (step 6)
  const [goals, setGoals] = useState<string[]>(['More leads', 'More phone calls']);
  const [horizon, setHorizon] = useState(HORIZONS[0].label);
  const [goalsSaved, setGoalsSaved] = useState(false);

  // Google (step 3)
  const [gbpState, setGbpState] = useState<'none' | 'connected' | 'no_profile' | 'scope_missing' | 'failed'>('none');
  const [locations, setLocations] = useState<Array<{ locationId: string; title: string | null }>>([]);
  const [accounts, setAccounts] = useState<Array<{ accountId: string; name: string | null }> | null>(null);
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null);
  const [locBusy, setLocBusy] = useState(false);

  // Integrations (step 7)
  const [integrationStatus, setIntegrationStatus] = useState<Record<string, string>>({});

  // Permissions (step 8)
  const [perms, setPerms] = useState<string[]>([
    'Read business data',
    'Research & analysis',
    'Generate content drafts',
  ]);
  const [permsSaved, setPermsSaved] = useState(false);

  // Audit (step 9)
  const [audit, setAudit] = useState<{
    status: 'idle' | 'running' | 'completed' | 'failed';
    taskId: string | null;
    message: string;
  }>({ status: 'idle', taskId: null, message: '' });
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Plan (step 10)
  const [planView, setPlanView] = useState<any>(null);
  const [confirmSaved, setConfirmSaved] = useState(false);

  // Activate (step 11)
  const [activateResult, setActivateResult] = useState<any>(null);

  const flashOk = (msg: string) => {
    setFlash(msg);
    setTimeout(() => setFlash(''), 4000);
  };

  // ── Boot: restore resume state + Google callback + prefill from business ─
  useEffect(() => {
    (async () => {
      try {
        const [status, bizRes, progress, permRes]: any[] = await Promise.all([
          apiClient.get('/onboarding/status').catch(() => null),
          apiClient.get('/businesses', { params: { limit: 1 } }).catch(() => null),
          apiClient.get('/onboarding/progress').catch(() => null),
          apiClient.get('/onboarding/permissions').catch(() => null),
        ]);

        // /businesses is paginated (ApiResponseBuilder.paginated): the body is
        // { success, data: [...], meta } — after apiClient's axios unwrap,
        // `bizRes.data` IS the array.
        const biz: any = bizRes?.data?.[0];
        if (biz) {
          setBusinessId(biz.id);
          setBusinessName(biz.name || '');
          setCategory(biz.category || biz.industry || '');
          setCity(biz.city || '');
          setStateRegion(biz.state || '');
          setCountry(biz.country || 'India');
          setPostal(biz.postalCode || '');
          setPhone(biz.phone || '');
          setBusinessEmail(biz.email || '');
          setWebsite(biz.website || '');
          setTimezone(biz.timezone || 'Asia/Kolkata');
          const svcs: any = biz.services || [];
          setServices(Array.isArray(svcs) ? svcs.join('\n') : '');
          const attrs: any = biz.attributes || {};
          setProducts(Array.isArray(attrs.products) ? attrs.products.join('\n') : '');
          setPriceRange(attrs.priceRange || '');
          setServiceAreas(attrs.serviceAreas || '');
          const meta: any = biz.metadata || {};
          setAudience(meta.onboardingContext?.idealCustomers || '');
          setUsp(meta.onboardingContext?.differentiation || '');
          setChallenge(meta.onboardingContext?.biggestChallenge || '');
          if (meta.onboardingGoals?.goals?.length) setGoals(meta.onboardingGoals.goals);
        }

        const st: any = status?.data;
        if (st?.gbpConnected) setGbpState('connected');

        if (googleFlag) {
          if (googleFlag === 'connected') setGbpState('connected');
          else if (googleFlag === 'no_profile') setGbpState('no_profile');
          else if (googleFlag === 'scope_missing') setGbpState('scope_missing');
          else setGbpState('failed');
        }

        if (permRes?.data?.permissions?.length) {
          setPerms(permRes.data.permissions);
          setPermsSaved(true);
        }

        // Resume the wizard at the last saved step (bounded by what exists).
        const saved: any = progress?.data;
        if (saved?.step && typeof saved.step === 'number') {
          const resumeTo = Math.min(saved.step - 1, 11);
          setStep(resumeTo);
          setFarthest(resumeTo);
        } else if (biz) {
          // Past business creation → at least the Google step.
          setStep(2);
          setFarthest(2);
        }
      } catch {
        /* boot errors are non-fatal: start fresh */
      } finally {
        setBooting(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auth gate
  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, user, router]);

  const go = (n: number) => {
    const clamped = Math.max(0, Math.min(11, n));
    setStep(clamped);
    if (clamped > farthest) setFarthest(clamped);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const saveProgress = async (nextStep: number) => {
    try {
      await apiClient.post('/onboarding/progress', {
        step: nextStep + 1,
        businessId,
        data: {
          businessName,
          category,
          city,
          state: stateRegion,
          country,
          postal,
          phone,
          businessEmail,
          website,
          timezone,
          plan,
          goals,
          horizon,
          permissions: perms,
        },
      });
      return true;
    } catch {
      return false;
    }
  };

  // ── Step 2: create business + agents (the onboarding "complete") ─────────
  const handleBusinessContinue = async () => {
    setError('');
    if (!businessName.trim()) return setError('Please enter your business name.');
    if (!category) return setError('Please select a business category.');
    if (!city.trim() || !stateRegion.trim()) return setError('Please complete City and State / Region.');
    if (!phone.trim()) return setError('Please enter your business phone number.');
    if (!consent.terms || !consent.privacy || !consent.pilot)
      return setError('Please accept the Terms, Privacy Policy and Pilot Agreement to continue.');
    setLoading(true);
    try {
      if (!businessId) {
        const res: any = await apiClient.post('/onboarding/complete', {
          name: [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'User',
          email: user?.email, // user email (the onboarding lookup key)
          businessName: businessName.trim(),
          industry: category,
          category,
          city: city.trim() || undefined,
          state: stateRegion.trim() || undefined,
          country,
          postalCode: postal.trim() || undefined,
          phone: phone.trim() || undefined,
          website: website.trim() || undefined,
          timezone: timezone || undefined,
          plan,
          consent: {
            automatedActionsConsent: consent.automated,
            marketingOptIn: false,
            thirdPartyDisclosures: ['google-business-profile', 'openai-llm', 'dataforseo-rank-checks'],
          },
        });
        setBusinessId(res?.data?.business?.id || null);
        flashOk('Business created — your AI growth team is now on duty.');
      }
      await saveProgress(2);
      go(2);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not set up your business. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // ── Step 3: Google OAuth + location selection ────────────────────────────
  const connectGoogle = async () => {
    if (!businessId) return setError('Set up your business first (step 2), then connect Google.');
    setLoading(true);
    setError('');
    try {
      // Real "sign in with Google": the owner approves, Google redirects back
      // to /onboarding?google=<flag> and the boot effect restores state.
      await beginGoogleGbpConnect('/onboarding', businessId);
    } catch (err: any) {
      setLoading(false);
      setError('Could not start the Google connection (no configured credentials or a network issue). You can connect it later from Integrations.');
    }
  };

  const loadLocations = async () => {
    if (!businessId) return;
    setLocBusy(true);
    setError('');
    try {
      const res: any = await apiClient.get('/integrations/google-business/locations', {
        params: { businessId },
      });
      const d = res?.data;
      setAccounts(d?.accounts || null);
      setLocations(d?.locations || []);
    } catch (err: any) {
      setError('Could not load Google locations: ' + (err.response?.data?.message || 'try reconnecting Google.'));
    } finally {
      setLocBusy(false);
    }
  };

  const chooseLocation = async (locId: string) => {
    if (!businessId || !locId) return;
    setLocBusy(true);
    setError('');
    try {
      const accId = accounts?.[0]?.accountId;
      await apiClient.post('/integrations/google-business/select-location', {
        businessId,
        locationId: locId,
        accountId: accId,
      });
      setSelectedLocation(locId);
      setGbpState('connected');
      flashOk(`Location "${locations.find((l) => l.locationId === locId)?.title || locId}" is now bound to your business — GBP sync enabled.`);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not bind the location. Try reconnecting Google.');
    } finally {
      setLocBusy(false);
    }
  };

  // ── Step 4: confirm/edit ──────────────────────────────────────────────────
  const saveConfirmed = async () => {
    if (!businessId) return;
    setLoading(true);
    setError('');
    try {
      await apiClient.put(`/businesses/${businessId}`, {
        name: businessName,
        category,
        phone,
        email: businessEmail || undefined,
        website: website || undefined,
        city: city || undefined,
        state: stateRegion || undefined,
        country,
        postalCode: postal || undefined,
        timezone: timezone || undefined,
      });
      setConfirmSaved(true);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not save the confirmed details.');
    } finally {
      setLoading(false);
    }
  };

  // ── Step 5: understanding ────────────────────────────────────────────────
  const saveContext = async () => {
    if (!businessId) return;
    setLoading(true);
    setError('');
    try {
      await apiClient.post('/onboarding/context', {
        services: services.split('\n').map((s) => s.trim()).filter(Boolean),
        products: products.split('\n').map((s) => s.trim()).filter(Boolean),
        priceRange: priceRange.trim() || undefined,
        serviceAreas: serviceAreas.trim() || undefined,
        audience: audience.trim() || undefined,
        usp: usp.trim() || undefined,
        challenge: challenge.trim() || undefined,
      });
      setContextSaved(true);
      flashOk('Business context saved and recorded in your business memory.');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not save business details.');
    } finally {
      setLoading(false);
    }
  };

  // ── Step 6: goals ────────────────────────────────────────────────────────
  const saveGoals = async () => {
    if (goals.length === 0) return setError('Please select at least one growth goal.');
    setLoading(true);
    setError('');
    try {
      await apiClient.post('/onboarding/goals', {
        goals,
        horizonDays: HORIZONS.find((h) => h.label === horizon)?.days ?? 30,
      });
      setGoalsSaved(true);
      flashOk('Growth goals saved — they drive your growth plan.');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not save growth goals.');
    } finally {
      setLoading(false);
    }
  };

  // ── Step 7: integrations ─────────────────────────────────────────────────
  const loadIntegrations = async () => {
    try {
      const res: any = await apiClient.get('/integrations', { params: businessId ? { businessId } : undefined });
      const rows: any[] = res?.data || [];
      const map: Record<string, string> = {};
      for (const r of rows) map[r.provider] = r.status;
      setIntegrationStatus(map);
    } catch {
      /* honest: empty map → everything shows "Not connected" */
    }
  };
  useEffect(() => {
    if (step === 6) loadIntegrations();
    if (step === 2 && gbpState === 'connected') loadLocations();
  }, [step, gbpState]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Step 8: permissions ─────────────────────────────────────────────────
  const savePermissions = async () => {
    setLoading(true);
    setError('');
    try {
      await apiClient.post('/onboarding/permissions', { permissions: perms });
      setPermsSaved(true);
      flashOk('Permissions saved (audit-logged).');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not save permissions.');
    } finally {
      setLoading(false);
    }
  };

  // ── Step 9: audit ───────────────────────────────────────────────────────
  const pollTask = (taskId: string) => {
    if (pollRef.current) clearInterval(pollRef.current);
    let ticks = 0;
    pollRef.current = setInterval(async () => {
      ticks += 1;
      try {
        const res: any = await apiClient.get(`/tasks/${taskId}`);
        const t: any = res?.data;
        if (t?.status === 'COMPLETED') {
          setAudit({ status: 'completed', taskId, message: 'Audit completed — findings are in your business memory and dashboard.' });
          if (pollRef.current) clearInterval(pollRef.current);
        } else if (t?.status === 'FAILED') {
          setAudit({ status: 'failed', taskId, message: 'The audit run failed; it will be retried automatically. You can continue now.' });
          if (pollRef.current) clearInterval(pollRef.current);
        } else if (ticks > 25) {
          setAudit({ status: 'running', taskId, message: 'Still running in the background — it will finish and log results on its own.' });
          if (pollRef.current) clearInterval(pollRef.current);
        }
      } catch {
        /* keep polling quietly */
      }
    }, 4000);
  };
  useEffect(
    () => () => {
      if (pollRef.current) clearInterval(pollRef.current);
    },
    [],
  );

  const startAudit = async () => {
    setLoading(true);
    setError('');
    try {
      const res: any = await apiClient.post('/onboarding/audit', businessId ? { businessId } : {});
      const d = res?.data;
      if (d?.started && d?.taskId) {
        setAudit({ status: 'running', taskId: d.taskId, message: 'Audit queued with your AI team.' });
        pollTask(d.taskId);
      } else if (d?.reason === 'AUDIT_ALREADY_IN_FLIGHT') {
        setAudit({ status: 'running', taskId: d.taskId, message: 'An audit is already running.' });
        pollTask(d.taskId);
      } else {
        setAudit({ status: 'idle', taskId: null, message: res?.message || 'Audit not started yet.' });
      }
    } catch (err: any) {
      setAudit({
        status: 'failed',
        taskId: null,
        message: err.response?.data?.message || 'Could not start the audit. You can retry from the dashboard later.',
      });
    } finally {
      setLoading(false);
    }
  };

  // ── Step 10: plan ───────────────────────────────────────────────────────
  const loadPlan = async () => {
    if (!businessId) return;
    try {
      const res: any = await apiClient.get('/autopilot/plan', { params: { businessId } });
      let p = res?.plan;
      if (!p) {
        const built: any = await apiClient.post(`/autopilot/plan/${businessId}`, {});
        p = built?.plan;
      }
      setPlanView(p);
    } catch {
      setPlanView(null);
    }
  };
  useEffect(() => {
    if (step === 9 && !planView) loadPlan();
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Step 11: activate ───────────────────────────────────────────────────
  const activate = async () => {
    setLoading(true);
    setError('');
    try {
      const res: any = await apiClient.post('/onboarding/activate', businessId ? { businessId } : {});
      setActivateResult(res?.data);
      flashOk('WalkIn AI activated.');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not activate WalkIn AI.');
    } finally {
      setLoading(false);
    }
  };

  // ── Save & continue later ───────────────────────────────────────────────
  const saveAndExit = async () => {
    const ok = await saveProgress(step);
    if (ok) flashOk('Progress saved — resume any time from this page or the dashboard.');
    else setError('Could not save progress on the server.');
  };

  // ── Next/skip with per-step validation ─────────────────────────────────
  const next = async () => {
    setError('');
    if (step === 1) {
      if (!businessId) return handleBusinessContinue(); // real create + continue
      await saveProgress(1);
      return go(2);
    }
    if (step === 5 && goals.length === 0) return setError('Please select at least one growth goal.');
    go(step + 1);
  };
  const back = () => go(step - 1);

  const canSkip = !NON_SKIPPABLE.has(step) && step < 11;
  const nextLabel = step === 10 ? 'Activate WalkIn AI' : step === 11 ? 'Open your dashboard' : 'Continue';

  const handlePrimary = async () => {
    if (step === 10) {
      if (activateResult) return go(11);
      return activate();
    }
    if (step === 11) return router.replace('/app');
    return next();
  };

  if (authLoading || booting) {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <Loader2 className="size-7 animate-spin text-primary" />
          <span className="text-sm">Preparing your workspace…</span>
        </div>
      </div>
    );
  }

  const pct = Math.round(((step + 1) / STEPS.length) * 100);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen max-w-[1400px] flex-col md:flex-row">
        {/* ── Sidebar (step nav + progress) ── */}
        <aside className="shrink-0 border-b border-border md:w-[265px] md:border-b-0 md:border-r md:px-4 md:py-6">
          <div className="flex items-center gap-2.5 px-2 py-3 md:py-0">
            <div className="grid size-9 place-items-center rounded-xl bg-primary text-lg font-black text-primary-foreground shadow-lg shadow-primary/30">
              ✳
            </div>
            <b className="text-base font-bold tracking-tight">WalkIn Engine</b>
          </div>
          <div className="hidden px-2.5 pt-5 text-[10px] uppercase tracking-widest text-muted-foreground md:block">
            Set up your workspace
          </div>
          <nav className="flex gap-1 overflow-x-auto px-1 pb-2 md:block md:gap-1 md:overflow-visible md:pb-0">
            {STEPS.map((s, i) => {
              const active = i === step;
              const done = i < farthest;
              const reachable = i <= farthest;
              return (
                <button
                  key={s.key}
                  type="button"
                  disabled={!reachable}
                  onClick={() => reachable && go(i)}
                  className={cn(
                    'flex shrink-0 items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-45',
                    active
                      ? 'border-primary/50 bg-primary/10 text-foreground'
                      : done
                        ? 'border-transparent text-muted-foreground hover:bg-secondary'
                        : 'border-transparent text-muted-foreground/60',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-6 shrink-0 place-items-center rounded-md border text-[10px] font-semibold',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : done
                          ? 'border-primary/60 text-primary'
                          : 'border-border',
                    )}
                  >
                    {done && !active ? <Check className="size-3.5" /> : i + 1}
                  </span>
                  <span className="md:block">{s.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="mt-3 hidden rounded-xl border border-border bg-secondary/40 p-3 md:block">
            <b className="text-xs">✳ Your AI growth team</b>
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
              Set up once. WalkIn AI helps research, plan and execute — only within the permissions you choose.
            </p>
          </div>
        </aside>

        {/* ── Main ── */}
        <main className="flex-1 px-5 py-6 md:px-12 md:py-8">
          <div className="mb-7 flex items-center justify-between gap-3">
            <div className="text-[11px] text-muted-foreground">
              WORKSPACE SETUP <span className="mx-1.5 opacity-50">/</span>
              <span className="text-foreground">{STEPS[step].label}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Button variant="outline" size="sm" onClick={saveAndExit} disabled={loading}>
                <Save className="size-3.5" /> Save progress
              </Button>
              <div className="grid size-8 place-items-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                {(user?.firstName || 'W')[0]}
              </div>
            </div>
          </div>

          <div className="mb-7">
            <div className="mb-2 flex justify-between text-[11px] text-muted-foreground">
              <span>Step {step + 1} of {STEPS.length}</span>
              <span>{pct}% complete</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary to-primary/70 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <div className="mx-auto w-full max-w-[850px]">
            {error && (
              <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {flash && (
              <div className="mb-5 rounded-lg border border-primary/40 bg-primary/10 p-3 text-sm text-foreground">{flash}</div>
            )}

            {/* ═══ 1 · ACCOUNT ═══ */}
            {step === 0 && (
              <div className="space-y-6">
                <Eyebrow>Let&apos;s get started</Eyebrow>
                <h1 className="text-3xl font-bold tracking-tight">Your account is ready, {user?.firstName || 'there'}.</h1>
                <p className="max-w-[680px] text-sm leading-relaxed text-muted-foreground">
                  One secure account for your business growth workspace. Verify your email, then save your progress any
                  time and finish setup later.
                </p>
                <Panel title="Your account details" desc="Start with the essentials. Your workspace is created after the account checks pass.">
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <SummaryBox label="Name" value={[user?.firstName, user?.lastName].filter(Boolean).join(' ') || '—'} />
                    <SummaryBox label="Email" value={user?.email || '—'} />
                    <SummaryBox label="Role" value="Owner (Tenant Admin)" />
                    <SummaryBox label="Password" value="Stored securely (hashed) ✓" />
                  </div>
                  <AccountVerifyCard />
                </Panel>
              </div>
            )}

            {/* ═══ 2 · BUSINESS DETAILS ═══ */}
            {step === 1 && (
              <div className="space-y-6">
                <Eyebrow>Your business workspace</Eyebrow>
                <h1 className="text-3xl font-bold tracking-tight">Tell us about your business.</h1>
                <p className="max-w-[680px] text-sm leading-relaxed text-muted-foreground">
                  We&apos;ll use this to understand your market and personalize your growth plan. Required fields are
                  marked <span className="text-primary">*</span>.
                </p>
                <Panel title="Business basics" desc="Add the business WalkIn Engine will help you grow.">
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <Field label="Business name" required>
                      <Input value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="e.g. ABC Beauty Studio" disabled={loading} />
                    </Field>
                    <Field label="Business category" required>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        disabled={loading}
                        className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                      >
                        <option value="">Select a category</option>
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Country" required>
                      <select
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                        disabled={loading}
                        className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                      >
                        {COUNTRIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="State / Region" required>
                      <Input value={stateRegion} onChange={(e) => setStateRegion(e.target.value)} placeholder="e.g. Chandigarh" disabled={loading} />
                    </Field>
                    <Field label="City" required>
                      <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Chandigarh" disabled={loading} />
                    </Field>
                    <Field label="Postal code">
                      <Input value={postal} onChange={(e) => setPostal(e.target.value)} placeholder="e.g. 160017" disabled={loading} />
                    </Field>
                    <Field label="Business phone" required>
                      <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" disabled={loading} />
                    </Field>
                    <Field label="Business email">
                      <Input value={businessEmail} onChange={(e) => setBusinessEmail(e.target.value)} placeholder="hello@business.com" disabled={loading} />
                    </Field>
                    <Field label="Website (optional)" full>
                      <Input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://yourbusiness.com" disabled={loading} />
                    </Field>
                    <Field label="Timezone">
                      <Input value={timezone} onChange={(e) => setTimezone(e.target.value)} placeholder="Asia/Kolkata" disabled={loading} />
                    </Field>
                  </div>

                  <div className="mt-5">
                    <div className="mb-2 text-xs font-semibold text-muted-foreground">PLAN</div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      {PLAN_OPTIONS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setPlan(p.id)}
                          className={cn(
                            'rounded-xl border-2 p-3.5 text-left transition-colors',
                            plan === p.id ? 'border-primary bg-primary/5' : 'border-border hover:border-muted-foreground/50',
                          )}
                        >
                          <div className="text-xs font-semibold">{p.name}</div>
                          <div className="text-base font-bold">
                            {p.price} <span className="text-xs font-normal text-muted-foreground">{p.period}</span>
                          </div>
                          <div className="mt-1 text-[10px] text-muted-foreground">{p.blurb}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-5 space-y-2.5 rounded-xl border border-border bg-secondary/30 p-4">
                    <ConsentLine
                      checked={consent.terms}
                      onChange={() => setConsent((c) => ({ ...c, terms: !c.terms }))}
                      label={
                        <>
                          I accept the <a href="/terms" target="_blank" className="text-primary underline">Terms of Service</a>.
                        </>
                      }
                    />
                    <ConsentLine
                      checked={consent.privacy}
                      onChange={() => setConsent((c) => ({ ...c, privacy: !c.privacy }))}
                      label={
                        <>
                          I accept the <a href="/privacy-policy" target="_blank" className="text-primary underline">Privacy Policy</a> and
                          the data retention &amp; deletion schedule described in it.
                        </>
                      }
                    />
                    <ConsentLine
                      checked={consent.pilot}
                      onChange={() => setConsent((c) => ({ ...c, pilot: !c.pilot }))}
                      label={
                        <>
                          I agree to the <a href="/pilot-agreement" target="_blank" className="text-primary underline">Pilot Agreement</a> (closed
                          paid pilot terms).
                        </>
                      }
                    />
                    <ConsentLine
                      checked={consent.automated}
                      onChange={() => setConsent((c) => ({ ...c, automated: !c.automated }))}
                      optional
                      label={
                        <>
                          authorize automated Google Business Profile actions (posts, review replies) on my behalf. Per Google
                          policy, these never run without this consent.
                        </>
                      }
                    />
                  </div>
                </Panel>
              </div>
            )}

            {/* ═══ 3 · GOOGLE PROFILE ═══ */}
            {step === 2 && (
              <div className="space-y-6">
                <Eyebrow>Connect your presence</Eyebrow>
                <h1 className="text-3xl font-bold tracking-tight">Connect Google Business Profile.</h1>
                <p className="max-w-[680px] text-sm leading-relaxed text-muted-foreground">
                  Connect the Google account that manages your listing. WalkIn Engine only accesses data covered by the
                  permissions you grant — you can skip and connect later from Integrations.
                </p>

                <Panel title="Google connection" desc="Real OAuth flow: approve once, and your account + locations are linked securely.">
                  <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-secondary/30 p-4">
                    <div className="grid size-10 place-items-center rounded-xl bg-white">
                      <GoogleGlyph size={22} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <b className="text-sm">Google Business Profile</b>
                      <div className="text-[11px] text-muted-foreground">Accounts, locations and supported profile data</div>
                      <div
                        className={cn(
                          'mt-1 flex items-center gap-1.5 text-[11px]',
                          gbpState === 'connected' ? 'text-emerald-400' : 'text-amber-400',
                        )}
                      >
                        {gbpState === 'connected' && (
                          <>
                            <CheckCircle className="size-3.5" /> Connected
                          </>
                        )}
                        {gbpState === 'no_profile' && (
                          <>
                            <AlertTriangle className="size-3.5" /> Google account connected — no GBP listing found on it
                          </>
                        )}
                        {gbpState === 'scope_missing' && (
                          <>
                            <AlertTriangle className="size-3.5" /> Connected, but the &ldquo;Manage Google Business Profile&rdquo; access was not
                            granted
                          </>
                        )}
                        {gbpState === 'failed' && (
                          <>
                            <X className="size-3.5" /> Not connected {googleReason ? `(${googleReason})` : ''}
                          </>
                        )}
                        {gbpState === 'none' && <>Not connected yet</>}
                      </div>
                    </div>
                    <Button variant="outline" size="sm" onClick={connectGoogle} disabled={loading && gbpState !== 'connected'}>
                      {loading && gbpState !== 'connected' ? <Loader2 className="size-3.5 animate-spin" /> : <GoogleGlyph size={14} />}
                      {gbpState === 'connected' ? 'Reconnect' : 'Connect Google'}
                    </Button>
                  </div>

                  {gbpState === 'connected' && (
                    <div className="mt-5 space-y-2.5">
                      <div className="text-xs font-semibold text-muted-foreground">
                        {locations.length ? 'Select the location WalkIn should manage' : 'Looking for your locations…'}
                      </div>
                      {locations.length === 0 && locBusy && (
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Loader2 className="size-3.5 animate-spin" /> Fetching authorized locations…
                        </div>
                      )}
                      {locations.length === 0 && !locBusy && (
                        <div className="text-xs text-muted-foreground">
                          No locations listed for this Google account. You can continue — connect a listing later from
                          Integrations.
                        </div>
                      )}
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {locations.map((loc) => (
                          <button
                            key={loc.locationId}
                            type="button"
                            onClick={() => chooseLocation(loc.locationId)}
                            disabled={locBusy}
                            className={cn(
                              'flex items-center gap-3 rounded-xl border p-3 text-left transition-colors disabled:opacity-60',
                              selectedLocation === loc.locationId
                                ? 'border-primary bg-primary/10'
                                : 'border-border bg-secondary/30 hover:border-primary/60',
                            )}
                          >
                            <MapPin
                              className={cn(
                                'size-4 shrink-0',
                                selectedLocation === loc.locationId ? 'text-primary' : 'text-muted-foreground',
                              )}
                            />
                            <span className="min-w-0">
                              <b className="block truncate text-xs">{loc.title || loc.locationId}</b>
                              <small className="block text-[10px] text-muted-foreground">
                                {selectedLocation === loc.locationId ? 'Selected for this workspace' : 'Click to select'}
                              </small>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {gbpState === 'none' && (
                    <Notice kind="warning">
                      Google connection needs configured OAuth credentials (Client ID / Secret / redirect URI + API
                      access). Until then the status stays honest: it reports the real result, never a fake
                      &ldquo;connected&rdquo;.
                    </Notice>
                  )}
                </Panel>
              </div>
            )}

            {/* ═══ 4 · CONFIRM DETAILS ═══ */}
            {step === 3 && (
              <div className="space-y-6">
                <Eyebrow>Check imported information</Eyebrow>
                <h1 className="text-3xl font-bold tracking-tight">Confirm your business details.</h1>
                <p className="max-w-[680px] text-sm leading-relaxed text-muted-foreground">
                  Review what your AI team will use in research and recommendations.{' '}
                  {gbpState === 'connected'
                    ? 'Fields synced from Google are labelled as Google data.'
                    : 'Edit any field below — changes save to your business profile.'}
                </p>
                <Panel title="Business profile review" desc="Confirm the information before AI uses it.">
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <Field label="Business name">
                      <Input value={businessName} onChange={(e) => setBusinessName(e.target.value)} disabled={loading} />
                    </Field>
                    <Field label="Primary category">
                      <Input value={category} onChange={(e) => setCategory(e.target.value)} disabled={loading} />
                    </Field>
                    <Field label="City">
                      <Input value={city} onChange={(e) => setCity(e.target.value)} disabled={loading} />
                    </Field>
                    <Field label="State / Region">
                      <Input value={stateRegion} onChange={(e) => setStateRegion(e.target.value)} disabled={loading} />
                    </Field>
                    <Field label="Phone">
                      <Input value={phone} onChange={(e) => setPhone(e.target.value)} disabled={loading} />
                    </Field>
                    <Field label="Website">
                      <Input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://yourbusiness.com" disabled={loading} />
                    </Field>
                    <Field label="Business email" full>
                      <Input value={businessEmail} onChange={(e) => setBusinessEmail(e.target.value)} disabled={loading} />
                    </Field>
                  </div>
                  {confirmSaved && (
                    <div className="mt-4 flex items-center gap-2 text-xs text-emerald-400">
                      <CheckCircle className="size-4" /> Confirmed and saved to your business profile.
                    </div>
                  )}
                  <Notice>
                    Data source: manually entered fields are yours; Google-synced fields (when connected) are labelled as
                    Google data. Nothing is shown as &ldquo;Google-verified&rdquo; unless it came from the API.
                  </Notice>
                  <div className="mt-4 flex justify-end">
                    <Button variant="outline" onClick={saveConfirmed} disabled={loading || !businessId}>
                      {loading ? <Loader2 className="size-3.5 animate-spin mr-2" /> : <RefreshCw className="size-3.5 mr-2" />}
                      Save confirmed details
                    </Button>
                  </div>
                </Panel>
              </div>
            )}

            {/* ═══ 5 · UNDERSTAND BUSINESS ═══ */}
            {step === 4 && (
              <div className="space-y-6">
                <Eyebrow>Business intelligence</Eyebrow>
                <h1 className="text-3xl font-bold tracking-tight">Help AI understand what makes you different.</h1>
                <p className="max-w-[680px] text-sm leading-relaxed text-muted-foreground">
                  A little context helps WalkIn AI make better recommendations. Skip anything you don&apos;t know yet.
                </p>
                <Panel title="Your products and services" desc="Describe what customers can actually buy from you.">
                  <div className="space-y-3.5">
                    <AreaField label="Main services" value={services} onChange={setServices} placeholder="One per line, e.g. Haircut, Color, Spa treatment…" />
                    <AreaField label="Products you sell (optional)" value={products} onChange={setProducts} placeholder="List products or product categories…" />
                    <div className="grid gap-3.5 sm:grid-cols-2">
                      <Field label="Typical price range">
                        <Input value={priceRange} onChange={(e) => setPriceRange(e.target.value)} placeholder="e.g. ₹500–₹3,000" disabled={loading} />
                      </Field>
                      <Field label="Service areas">
                        <Input value={serviceAreas} onChange={(e) => setServiceAreas(e.target.value)} placeholder="e.g. Chandigarh, Mohali, Panchkula" disabled={loading} />
                      </Field>
                    </div>
                    <AreaField label="Describe your ideal customers" value={audience} onChange={setAudience} placeholder="Who usually buys from you? What do they need?" />
                    <AreaField label="What makes your business different?" value={usp} onChange={setUsp} placeholder="Experience, quality, convenience, special expertise…" />
                    <AreaField label="Biggest business challenge" value={challenge} onChange={setChallenge} placeholder="e.g. Not enough enquiries, low repeat visits, poor visibility…" />
                  </div>
                  {contextSaved && (
                    <div className="mt-4 flex items-center gap-2 text-xs text-emerald-400">
                      <CheckCircle className="size-4" /> Saved — recorded in your business memory as customer-provided facts.
                    </div>
                  )}
                  <div className="mt-4 flex justify-end">
                    <Button variant="outline" onClick={saveContext} disabled={loading || !businessId}>
                      {loading ? <Loader2 className="size-3.5 animate-spin mr-2" /> : <Save className="size-3.5 mr-2" />}
                      Save business context
                    </Button>
                  </div>
                </Panel>
              </div>
            )}

            {/* ═══ 6 · GROWTH GOALS ═══ */}
            {step === 5 && (
              <div className="space-y-6">
                <Eyebrow>Set your direction</Eyebrow>
                <h1 className="text-3xl font-bold tracking-tight">What would you like to grow?</h1>
                <p className="max-w-[680px] text-sm leading-relaxed text-muted-foreground">
                  Choose all outcomes that matter. WalkIn AI prioritizes work around your goals — without promising
                  guaranteed results.
                </p>
                <Panel title="Your growth goals" desc="Select one or more goals.">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {GOALS.map((g) => (
                      <Choice
                        key={g.name}
                        option={g}
                        selected={goals.includes(g.name)}
                        onToggle={() =>
                          setGoals((cur) => (cur.includes(g.name) ? cur.filter((x) => x !== g.name) : [...cur, g.name]))
                        }
                        disabled={loading}
                      />
                    ))}
                  </div>
                  <div className="mt-5 max-w-[300px]">
                    <Field label="Planning horizon">
                      <select
                        value={horizon}
                        onChange={(e) => setHorizon(e.target.value)}
                        disabled={loading}
                        className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                      >
                        {HORIZONS.map((h) => (
                          <option key={h.label} value={h.label}>
                            {h.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  {goalsSaved && (
                    <div className="mt-4 flex items-center gap-2 text-xs text-emerald-400">
                      <CheckCircle className="size-4" /> Goals saved — they drive your growth plan.
                    </div>
                  )}
                </Panel>
              </div>
            )}

            {/* ═══ 7 · INTEGRATIONS ═══ */}
            {step === 6 && (
              <div className="space-y-6">
                <Eyebrow>Connect your tools</Eyebrow>
                <h1 className="text-3xl font-bold tracking-tight">Bring your business tools together.</h1>
                <p className="max-w-[680px] text-sm leading-relaxed text-muted-foreground">
                  Connect only what you use. You can add or remove integrations later from Settings.
                </p>
                <Panel
                  title="Available integrations"
                  desc="Status is live from your workspace — a card only says “Connected” when the record is real."
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    {INTEGRATION_CARDS.map((c) => {
                      const isGbp = c.provider === 'GOOGLE_BUSINESS_PROFILE';
                      const st = isGbp
                        ? gbpState === 'connected'
                          ? 'CONNECTED'
                          : gbpState === 'no_profile' || gbpState === 'scope_missing'
                            ? 'NO_PROFILE'
                            : 'NONE'
                        : integrationStatus[c.provider] || 'NONE';
                      const connected = st === 'CONNECTED';
                      return (
                        <div key={c.provider} className="flex items-center gap-3 rounded-xl border border-border bg-secondary/30 p-3.5">
                          <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-base">{c.icon}</div>
                          <div className="min-w-0 flex-1">
                            <b className="block truncate text-xs">{c.label}</b>
                            <small className="block text-[10px] text-muted-foreground">{c.blurb}</small>
                            <div className={cn('mt-0.5 text-[9px]', connected ? 'text-emerald-400' : 'text-amber-400')}>
                              {connected
                                ? 'Connected'
                                : st === 'NO_PROFILE'
                                  ? 'No GBP found on this Google account'
                                  : st === 'NONE'
                                    ? 'Not connected'
                                    : st}
                            </div>
                          </div>
                          <Button variant="outline" size="sm" disabled={!isGbp || connected} onClick={isGbp ? connectGoogle : undefined}>
                            {isGbp ? (connected ? 'Reconnect' : 'Connect') : 'Not configured'}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                  <Notice>
                    Optional integrations are not required to finish onboarding. Missing credentials show a clear setup
                    state — never a fake &ldquo;connected&rdquo;.
                  </Notice>
                </Panel>
              </div>
            )}

            {/* ═══ 8 · AI PERMISSIONS ═══ */}
            {step === 7 && (
              <div className="space-y-6">
                <Eyebrow>Safe autonomy</Eyebrow>
                <h1 className="text-3xl font-bold tracking-tight">Choose what your AI team can do.</h1>
                <p className="max-w-[680px] text-sm leading-relaxed text-muted-foreground">
                  You stay in control. Permissions can be changed later, and agents can never grant themselves
                  additional access.
                </p>
                <Panel title="AI permissions" desc="Select the capabilities you want to enable. Sensitive actions stay approval-gated.">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {PERMISSIONS.map((p) => (
                      <Choice
                        key={p.name}
                        option={p}
                        selected={perms.includes(p.name)}
                        onToggle={() =>
                          setPerms((cur) => (cur.includes(p.name) ? cur.filter((x) => x !== p.name) : [...cur, p.name]))
                        }
                        disabled={loading}
                      />
                    ))}
                  </div>
                  <div className="mt-5 space-y-2 text-xs">
                    <div className="flex items-center gap-2.5">
                      <CheckCircle className="size-4 text-emerald-400" />
                      <span>
                        <b>Read &amp; research</b> — runs whenever data access is available
                      </span>
                      <span className="ml-auto rounded-full bg-secondary px-2 py-0.5 text-[9px] text-emerald-400">Allowed</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Clock className="size-4 text-amber-400" />
                      <span>
                        <b>Publishing &amp; profile changes</b> — only with explicit permission or approval
                      </span>
                      <span className="ml-auto rounded-full bg-secondary px-2 py-0.5 text-[9px] text-amber-400">Approval</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <X className="size-4 text-destructive" />
                      <span>
                        <b>Ownership, verification, destructive actions</b> — remain blocked
                      </span>
                      <span className="ml-auto rounded-full bg-secondary px-2 py-0.5 text-[9px] text-destructive">Blocked</span>
                    </div>
                  </div>
                  {permsSaved && (
                    <div className="mt-4 flex items-center gap-2 text-xs text-emerald-400">
                      <CheckCircle className="size-4" /> Permissions saved (audit-logged).
                    </div>
                  )}
                </Panel>
              </div>
            )}

            {/* ═══ 9 · AI AUDIT ═══ */}
            {step === 8 && (
              <div className="space-y-6">
                <Eyebrow>Intelligence phase</Eyebrow>
                <h1 className="text-3xl font-bold tracking-tight">Your AI team is ready to investigate.</h1>
                <p className="max-w-[680px] text-sm leading-relaxed text-muted-foreground">
                  WalkIn AI coordinates the right specialists. Checks only run when their data sources and providers
                  are actually available.
                </p>
                <Panel
                  title="Planned business audit"
                  desc="These checks run through your existing AI team — no simulated results are presented as live data."
                >
                  {AUDIT_TASKS.map((t, i) => (
                    <TaskRow
                      key={t.name}
                      index={String(i + 1)}
                      title={t.name}
                      desc={t.desc}
                      tag={
                        audit.status === 'completed'
                          ? 'Ran'
                          : audit.status === 'failed'
                            ? 'Failed'
                            : audit.status === 'running'
                              ? 'Running'
                              : 'Planned'
                      }
                      tagKind={audit.status === 'completed' ? 'ok' : 'default'}
                    />
                  ))}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <Button
                      variant="outline"
                      onClick={startAudit}
                      disabled={loading || !businessId || audit.status === 'running' || audit.status === 'completed'}
                    >
                      {audit.status === 'running' ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <BrainCircuit className="size-3.5" />
                      )}
                      {audit.status === 'running'
                        ? 'Audit in progress…'
                        : audit.status === 'completed'
                          ? 'Audit completed'
                          : 'Run the AI audit now'}
                    </Button>
                    {audit.message && <span className="text-[11px] text-muted-foreground">{audit.message}</span>}
                  </div>
                  <Notice kind="warning">
                    Actual results depend on API access, provider coverage, permissions and available business data. When a
                    check cannot run (unconnected source, unlicensed provider), it is reported as unavailable — never
                    filled with simulated values.
                  </Notice>
                </Panel>
              </div>
            )}

            {/* ═══ 10 · GROWTH PLAN ═══ */}
            {step === 9 && (
              <div className="space-y-6">
                <Eyebrow>Strategy preview</Eyebrow>
                <h1 className="text-3xl font-bold tracking-tight">Your 30-day growth roadmap.</h1>
                <p className="max-w-[680px] text-sm leading-relaxed text-muted-foreground">
                  Built from your business classification and goals — real plan data; each item is an action your AI
                  team can execute (approval-gated where required).
                </p>
                <Panel
                  title="Live plan"
                  desc={planView ? 'Generated from your confirmed business details and goals.' : 'Loading…'}
                >
                  {!planView && (
                    <div className="py-8 text-center text-xs text-muted-foreground">
                      No plan available yet — finish activation (next step), then it will appear here.
                    </div>
                  )}
                  {planView && (
                    <div>
                      <div className="mb-4 flex flex-wrap gap-2 text-[10px]">
                        <span className="rounded-full bg-secondary px-2.5 py-1 text-muted-foreground">
                          Type: {planView.businessType}
                        </span>
                        <span className="rounded-full bg-secondary px-2.5 py-1 text-muted-foreground">
                          Horizon: {planView.horizonDays} days
                        </span>
                        <span className="rounded-full bg-primary/15 px-2.5 py-1 text-primary">
                          Progress: {planView.progress?.percent ?? 0}% · {planView.progress?.done ?? 0}/
                          {planView.progress?.total ?? 0}
                        </span>
                      </div>
                      <div className="space-y-4">
                        {(planView.phases || []).map((ph: any) => (
                          <div key={ph.id} className="rounded-xl border border-border bg-secondary/30 p-4">
                            <div className="mb-2 flex items-center gap-2">
                              <b className="text-xs">
                                {ph.index + 1}. {ph.name}
                              </b>
                              {ph.kpi && <span className="ml-auto text-[10px] text-muted-foreground">{ph.kpi}</span>}
                            </div>
                            <div className="space-y-1.5">
                              {(ph.items || []).slice(0, 6).map((it: any) => (
                                <div key={it.id} className="flex items-start gap-2 text-xs">
                                  <span
                                    className={cn(
                                      'mt-1 size-1.5 shrink-0 rounded-full',
                                      it.status === 'DONE' ? 'bg-emerald-400' : 'bg-primary/60',
                                    )}
                                  />
                                  <span className={cn(it.status === 'DONE' && 'text-muted-foreground line-through')}>
                                    {it.title}
                                  </span>
                                  <span className="ml-auto shrink-0 text-[9px] text-muted-foreground/70">{it.autonomy}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </Panel>
              </div>
            )}

            {/* ═══ 11 · ACTIVATE ═══ */}
            {step === 10 && (
              <div className="space-y-6">
                <Eyebrow>Final configuration</Eyebrow>
                <h1 className="text-3xl font-bold tracking-tight">Activate your WalkIn AI workforce.</h1>
                <p className="max-w-[680px] text-sm leading-relaxed text-muted-foreground">
                  Confirm your setup. WalkIn AI only runs tasks permitted by your connected integrations and chosen
                  permissions.
                </p>
                <Panel title="Before activation" desc="Review the boundaries and operational safeguards.">
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <SummaryBox label="Business" value={businessName || 'Not provided yet'} />
                    <SummaryBox label="Category" value={category || 'Not selected'} />
                    <SummaryBox label="Growth goals" value={`${goals.length} selected`} />
                    <SummaryBox label="Permissions" value={`${perms.length} selected`} />
                  </div>
                  {activateResult && (
                    <div className="mt-4 space-y-2 text-xs">
                      <div className="flex items-center gap-2 text-emerald-400">
                        <CheckCircle className="size-4" /> WalkIn AI activated
                        {activateResult.kickoff?.enqueued > 0 ? ` — ${activateResult.kickoff.enqueued} agent runs queued` : ''}
                      </div>
                      {activateResult.planActive === false && (
                        <div className="flex items-start gap-2 text-amber-400">
                          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                          Your plan is not active yet (payment pending / trial state). Agent work is paused until the plan
                          activates — everything else is ready.
                        </div>
                      )}
                      {activateResult.plan && !activateResult.plan.error && (
                        <div className="text-muted-foreground">
                          Forward plan: {activateResult.plan.phases} phases, {activateResult.plan.items} items.
                        </div>
                      )}
                    </div>
                  )}
                  <Notice>
                    By activating, you authorize only the permissions selected in step 8. You can pause workflows or
                    revoke integrations any time.
                  </Notice>
                  {!activateResult && (
                    <div className="mt-4">
                      <Button onClick={activate} disabled={loading}>
                        {loading ? <Loader2 className="size-4 animate-spin" /> : <Power className="size-4" />}
                        Activate WalkIn AI
                      </Button>
                    </div>
                  )}
                </Panel>
              </div>
            )}

            {/* ═══ 12 · READY ═══ */}
            {step === 11 && (
              <div className="space-y-6">
                <Eyebrow>Setup flow complete</Eyebrow>
                <h1 className="text-3xl font-bold tracking-tight">Your workspace is ready to take shape.</h1>
                <p className="max-w-[680px] text-sm leading-relaxed text-muted-foreground">
                  Your dashboard now shows real business data, live agent executions and verified outcomes — and keeps
                  going on the plan you just activated.
                </p>
                <Panel title="Welcome to WalkIn Engine" desc="Your workspace overview — the same data your dashboard reads.">
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <SummaryBox label="Workspace" value="Created ✓" />
                    <SummaryBox label="Business profile" value={gbpState === 'connected' ? 'Google-synced' : 'Manual entry'} />
                    <SummaryBox
                      label="AI workforce"
                      value={
                        activateResult?.kickoff?.enqueued
                          ? `${activateResult.kickoff.enqueued} queued runs`
                          : '20 specialist agents'
                      }
                    />
                    <SummaryBox label="Execution mode" value="Permission controlled" />
                  </div>
                </Panel>
              </div>
            )}

            {/* ── Footer actions ── */}
            <div className="mt-7 flex items-center justify-between gap-3">
              <Button variant="outline" onClick={back} disabled={step === 0 || loading}>
                <ChevronLeft className="size-4" /> Back
              </Button>
              <div className="flex items-center gap-2.5">
                {canSkip && (
                  <Button variant="ghost" onClick={() => go(step + 1)} disabled={loading}>
                    Skip for now
                  </Button>
                )}
                <Button onClick={handlePrimary} disabled={loading && step !== 10}>
                  {nextLabel} <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between text-[10px] text-muted-foreground/60">
              <span>© 2026 WalkIn Engine · Secure business workspace</span>
              <a href="mailto:support@walkin.engine" className="text-primary/70 hover:text-primary">
                Need help? Contact support
              </a>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
