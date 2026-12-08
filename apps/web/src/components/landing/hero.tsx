'use client';

import type { ComponentType } from 'react';
import Link from 'next/link';
import { ShieldCheckIcon, GlobeIcon, LayersIcon, ChevronRightIcon, StarIcon, CheckIcon } from './icons';
import { Mascot } from './mascot';
import { GbpLivePanel } from './gbp-live-panel';
import { Reveal } from './primitives';
import { HERO_TRUST } from './data';

export function Hero() {
  const trustIcons: Record<string, ComponentType<{ className?: string }>> = {
    shield: ShieldCheckIcon,
    bolt: CheckIcon,
    layers: LayersIcon,
    globe: GlobeIcon,
  };
  return (
    <section id="top" className="relative overflow-hidden">
      <div aria-hidden className="wink-hero-mesh pointer-events-none absolute right-0 top-0 h-full w-[60%] max-w-[820px]" />
      <div className="wink-container relative grid grid-cols-1 items-center gap-12 py-14 lg:grid-cols-2 lg:py-20">
        {/* Copy */}
        <Reveal>
          <p className="wink-eyebrow mb-4">Your AI-Powered Business Growth Team</p>
          <h1 className="wink-h2 text-[2.6rem] leading-[1.02] sm:text-5xl lg:text-[3.4rem]">
            Not Getting Enough Local Customers? Let&apos;s Change That.
          </h1>
          <p className="mt-4 text-lg font-bold text-wink-lime2">Get Found. Get Chosen. Grow Your Business.</p>
          <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-neutral-600">
            WalkIn Engine helps you discover growth opportunities, understand your competitors, improve
            your online presence and manage everyday marketing — with an intelligent AI team.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="#checkup" className="wink-btn">
              Get My Free Business Checkup
              <ChevronRightIcon className="h-4 w-4" />
            </a>
            <a href="#how-it-works" className="wink-btn-ghost">
              See How It Works
            </a>
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-3">
            {HERO_TRUST.map((t) => {
              const Ico = trustIcons[t.icon] ?? ShieldCheckIcon;
              return (
                <li key={t.text} className="flex items-center gap-2 text-sm font-semibold text-wink-ink">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-wink-soft">
                    <Ico className="h-3.5 w-3.5 text-wink-lime2" />
                  </span>
                  {t.text}
                </li>
              );
            })}
          </ul>
        </Reveal>

        {/* Visual: mascot + dashboard card (mascot left, card right, slight
            overlap — matches the reference composition). */}
        <Reveal delay={120} className="flex justify-center lg:justify-end">
          <div className="relative flex w-full max-w-[560px] flex-col items-center gap-4 sm:flex-row sm:gap-2">
            <div className="relative flex shrink-0 items-center justify-center">
              <div className="wink-halo wink-glow absolute -inset-6 rounded-full" aria-hidden />
              <Mascot
                pose="hero"
                className="relative z-10 w-[140px] sm:w-[184px]"
              />
            </div>
            <div className="relative z-20 w-full max-w-[320px] sm:-ml-8 sm:w-[340px] sm:max-w-none">
              <GbpLivePanel />
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
