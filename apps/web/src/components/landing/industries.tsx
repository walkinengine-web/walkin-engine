'use client';

import { IndustryArt } from './illustrations';
import { Reveal, SectionHead } from './primitives';
import { INDUSTRIES } from './data';

export function Industries() {
  return (
    <section id="industries" className="bg-white py-16 sm:py-20">
      <div className="wink-container">
        <SectionHead
          center
          eyebrow="Built for Every Business"
          title="One Platform. Different Businesses. Smarter Growth."
        />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {INDUSTRIES.map((ind, i) => (
            <Reveal key={ind.label} delay={(i % 4) * 60}>
              <a
                href="#checkup"
                className="group wink-card wink-card-lift relative block h-full overflow-hidden rounded-2xl p-0"
              >
                <div className="relative aspect-[4/5] overflow-hidden">
                  <div className="h-full w-full transition-transform duration-500 group-hover:scale-105">
                    <IndustryArt label={ind.label} />
                  </div>
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-wink-ink/80 to-transparent p-3">
                    <p className="text-sm font-extrabold text-white">{ind.label}</p>
                  </div>
                </div>
              </a>
            </Reveal>
          ))}
        </div>
        <ul className="mx-auto mt-6 flex max-w-3xl flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[13px] font-semibold text-neutral-600">
          {['Fitness & Gyms', 'Home Services', 'Professional Services', 'Agencies', 'Multi-Location'].map((c) => (
            <li key={c} className="flex items-center gap-1.5">
              <span className="text-wink-lime2">•</span>
              {c}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
