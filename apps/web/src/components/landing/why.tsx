'use client';

import Link from 'next/link';
import { ChevronRightIcon } from './icons';
import { SECTION_ICONS } from './icons';
import { Reveal, SectionHead } from './primitives';
import { BENEFIT_CARDS } from './data';

export function Why() {
  return (
    <section id="product" className="bg-white py-16 sm:py-20">
      <div className="wink-container grid grid-cols-1 gap-10 lg:grid-cols-2 lg:gap-14">
        <Reveal>
          <p className="wink-eyebrow mb-3">Why WalkIn Engine</p>
          <h2 className="wink-h2 text-3xl sm:text-4xl">
            Your Business Growth.
            <br />
            One Intelligent Workspace.
          </h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-neutral-600">
            Bring research, insights, marketing workflows and business operations together in one
            place with an AI team that works for your business.
          </p>
          <Link href="/register" className="wink-btn mt-7">
            Discover the Platform
            <ChevronRightIcon className="h-4 w-4" />
          </Link>
        </Reveal>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {BENEFIT_CARDS.map((c, i) => {
            const Ico = SECTION_ICONS[c.icon] ?? SECTION_ICONS.target!;
            return (
              <Reveal key={c.title} delay={(i % 2) * 70}>
                <div className="wink-card wink-card-lift h-full p-5">
                  <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-wink-soft text-wink-lime2 ring-1 ring-[#e5e9dc]">
                    <Ico className="h-5 w-5" />
                  </span>
                  <h3 className="text-[15px] font-extrabold text-wink-ink">{c.title}</h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-neutral-600">{c.body}</p>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
