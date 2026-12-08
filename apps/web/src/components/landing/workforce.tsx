'use client';

import Link from 'next/link';
import { ChevronRightIcon, SECTION_ICONS } from './icons';
import { Reveal, SectionHead } from './primitives';
import { WORKFORCE_FEATURES } from './data';

export function Workforce() {
  return (
    <section id="workforce" className="bg-wink-soft py-16 sm:py-20">
      <div className="wink-container">
        <SectionHead
          center
          eyebrow="The AI Workforce"
          title="20 Specialized AI Agents. One Coordinated Team."
          subtitle="Focused expertise for every part of your business growth."
        />

        <div className="wink-card mx-auto grid max-w-4xl grid-cols-2 gap-3 p-6 sm:grid-cols-3">
          {WORKFORCE_FEATURES.map((f) => {
            const Ico = SECTION_ICONS[f.icon] ?? SECTION_ICONS.target!;
            return (
              <div key={f.label} className="flex flex-col items-center gap-2 rounded-2xl bg-white p-4 text-center ring-1 ring-[#e5e9dc]">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-wink-soft text-wink-lime2 ring-1 ring-[#e5e9dc]">
                  <Ico className="h-5 w-5" />
                </span>
                <span className="text-[13px] font-bold text-wink-ink">{f.label}</span>
              </div>
            );
          })}
        </div>

        <div className="mt-6 text-center">
          <Link
            href="/register"
            className="inline-flex items-center gap-1.5 text-sm font-bold text-wink-lime2 hover:underline"
          >
            View All AI Agents
            <ChevronRightIcon className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
