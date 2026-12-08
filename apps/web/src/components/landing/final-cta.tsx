'use client';

import Link from 'next/link';
import { PlayIcon, ChevronRightIcon, CheckIcon } from './icons';
import { VideoBannerArt } from './illustrations';
import { Reveal } from './primitives';

export function FinalCta() {
  return (
    <section id="checkup" className="bg-white pb-4 pt-16 sm:pb-20">
      <div className="wink-container">
        <Reveal>
          <div className="wink-card relative overflow-hidden p-8 sm:p-10">
            {/* Video banner as decorative backdrop */}
            <div
              aria-hidden
              className="pointer-events-none absolute -right-8 -top-4 hidden w-[420px] opacity-30 lg:block"
            >
              <VideoBannerArt />
            </div>
            <div className="relative max-w-2xl">
              <div className="mb-4 flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-wink-lime">
                  <PlayIcon className="h-4 w-4 text-wink-ink" />
                </span>
                <span className="text-sm font-extrabold text-wink-ink">Watch how WalkIn Engine works</span>
                <span className="rounded-full bg-wink-soft px-2.5 py-0.5 text-[11px] font-bold text-neutral-500">
                  2:00
                </span>
              </div>

              <h2 className="wink-h2 text-3xl sm:text-4xl">
                Let AI Take Care of Your Business Growth.
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-neutral-600">
                Understand your business, discover opportunities and bring your marketing work
                together — with WalkIn Engine&apos;s coordinated AI team.
              </p>

              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/register" className="wink-btn">
                  Get My Free Business Checkup
                  <ChevronRightIcon className="h-4 w-4" />
                </Link>
                <a href="#top" className="wink-btn-ghost">
                  Start Free Trial
                </a>
              </div>

              <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-[13px] font-semibold text-wink-ink">
                {['No Credit Card', 'Quick & Easy Setup', 'Built for Your Business', 'Global'].map((t) => (
                  <li key={t} className="flex items-center gap-1.5">
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-wink-lime">
                      <CheckIcon className="h-2.5 w-2.5 text-wink-ink" />
                    </span>
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
