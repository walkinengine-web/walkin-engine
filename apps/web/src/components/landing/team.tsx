'use client';

import type { ComponentType } from 'react';
import Link from 'next/link';
import { ChevronRightIcon, SearchIcon, LayersIcon, StarIcon, MegaphoneIcon, SettingsIcon, ChartIcon } from './icons';
import { Mascot } from './mascot';
import { Reveal } from './primitives';
import { DEPARTMENTS } from './data';

const DEPT_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  INTELLIGENCE: SearchIcon,
  SEO: LayersIcon,
  REPUTATION: StarIcon,
  MARKETING: MegaphoneIcon,
  OPERATIONS: SettingsIcon,
  GROWTH: ChartIcon,
};

export function Team() {
  return (
    <section id="team" className="relative overflow-hidden bg-wink-black py-16 sm:py-20">
      <div aria-hidden className="wink-ink-wave pointer-events-none" />
      <div className="wink-container relative grid grid-cols-1 items-center gap-12 lg:grid-cols-2">
        <Reveal>
          <p className="wink-eyebrow mb-3">Meet Your AI Growth Team</p>
          <h2 className="wink-h2 text-3xl text-white sm:text-4xl">
            Meet Your New
            <br /> AI Growth Team.
          </h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-neutral-300">
            A coordinated team that researches your market, understands customer feedback, plans
            marketing and helps you grow — while you focus on running your business.
          </p>
          <Link href="#workforce" className="wink-btn mt-7">
            Explore the AI Workforce
            <ChevronRightIcon className="h-4 w-4" />
          </Link>
        </Reveal>

        <Reveal delay={120}>
          <div className="relative mx-auto grid h-[360px] w-full max-w-[420px] grid-cols-3 grid-rows-3 place-items-center">
            {/* Connecting rings behind the hub */}
            <div aria-hidden className="absolute inset-0 flex items-center justify-center">
              <div className="h-[300px] w-[300px] rounded-full border border-wink-lime/20" />
            </div>
            <div aria-hidden className="absolute inset-0 flex items-center justify-center">
              <div className="h-[190px] w-[190px] rounded-full border border-wink-lime/25" />
            </div>

            {/* Center hub */}
            <div className="col-start-2 row-start-2 z-10 flex flex-col items-center gap-2">
              <Mascot
                pose="celebrating"
                className="h-24 w-24 object-contain"
              />
              <span className="rounded-full bg-wink-lime px-3 py-1 text-xs font-extrabold text-wink-ink">
                WALKIN AI
              </span>
              <span className="text-[11px] font-semibold text-neutral-400">Chief Growth Officer</span>
            </div>

            {/* Six departments */}
            {DEPARTMENTS.map((d, i) => {
              const Ico = DEPT_ICONS[d.code] ?? LayersIcon;
              // 3-col grid: place the six chips around the hub.
              const pos = [
                'col-start-1 row-start-1',
                'col-start-2 row-start-1',
                'col-start-3 row-start-1',
                'col-start-1 row-start-3',
                'col-start-2 row-start-3',
                'col-start-3 row-start-3',
              ][i];
              return (
                <div key={d.code} className={`${pos} flex flex-col items-center gap-1.5 text-center`}>
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/10 text-wink-lime ring-1 ring-wink-lime/30">
                    <Ico className="h-5 w-5" />
                  </span>
                  <span className="max-w-[96px] text-[11px] font-semibold leading-tight text-neutral-200">
                    {d.label}
                  </span>
                </div>
              );
            })}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
