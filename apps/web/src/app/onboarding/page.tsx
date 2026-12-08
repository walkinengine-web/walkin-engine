'use client';

import { Suspense } from 'react';
import { OnboardingWizard } from '@/components/onboarding/wizard';
import { Loader2 } from 'lucide-react';

/**
 * WalkIn Engine — complete 12-screen onboarding flow.
 *
 * The wizard component lives in /components/onboarding/wizard.tsx and is wired
 * to the real backend (auth email, onboarding/complete + progress + context +
 * goals + permissions + audit + activate, Google OAuth + locations,
 * businesses, integrations, autopilot plan). This page is just its entry
 * point, wrapped in Suspense for useSearchParams.
 */
function WizardHost() {
  return <OnboardingWizard />;
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-screen place-items-center bg-background">
          <div className="flex flex-col items-center gap-3 text-muted-foreground">
            <Loader2 className="size-7 animate-spin text-primary" />
            <span className="text-sm">Preparing your workspace…</span>
          </div>
        </div>
      }
    >
      <WizardHost />
    </Suspense>
  );
}
