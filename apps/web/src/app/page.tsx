'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-provider';
import '../components/landing/landing.css';
import { Header } from '@/components/landing/header';
import { Hero } from '@/components/landing/hero';
import { Challenge } from '@/components/landing/challenge';
import { Why } from '@/components/landing/why';
import { Team } from '@/components/landing/team';
import { Workbench } from '@/components/landing/workbench';
import { HowItWorks } from '@/components/landing/how-it-works';
import { Workforce } from '@/components/landing/workforce';
import { Industries } from '@/components/landing/industries';
import { Competitor } from '@/components/landing/competitor';
import { Reviews } from '@/components/landing/reviews';
import { Reports } from '@/components/landing/reports';
import { Pricing } from '@/components/landing/pricing';
import { FinalCta } from '@/components/landing/final-cta';
import { Footer } from '@/components/landing/footer';

/**
 * Public marketing home.
 * - Anonymous visitors see the full page.
 * - Logged-in visitors are routed to their dashboard (the marketing page is
 *   for people who haven't signed in yet).
 * - The two desktop content groups are ONE continuous vertical page:
 *   Panel 1 = sections 01–05 (hero → how it works), Panel 2 = 06–13
 *   (workforce → final CTA/footer), in normal document flow — no side
 *   mobile-preview columns on desktop.
 */
export default function Home() {
  const router = useRouter();
  const { user, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && user) router.replace('/app');
  }, [user, isLoading, router]);

  if (!isLoading && user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-wink-ink">
      <Header />
      <main>
        {/* Panel 1 — sections 01–05 */}
        <Hero />
        <Challenge />
        <Why />
        <Team />
        <Workbench />
        <HowItWorks />
        {/* Panel 2 — sections 06–13, directly below Panel 1 */}
        <Workforce />
        <Industries />
        <Competitor />
        <Reviews />
        <Reports />
        <Pricing />
        <FinalCta />
      </main>
      <Footer />
    </div>
  );
}
