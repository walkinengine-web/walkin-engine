'use client';

import { SECTION_ICONS } from './icons';
import { Reveal, SectionHead } from './primitives';
import { CHALLENGE_CARDS } from './data';

export function Challenge() {
  return (
    <section className="bg-wink-soft py-16 sm:py-20">
      <div className="wink-container">
        <SectionHead
          center
          eyebrow="The Challenge"
          title={
            <>
              Running a Business Is Hard Enough.
              <br className="hidden sm:block" /> Marketing Shouldn&apos;t Be.
            </>
          }
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CHALLENGE_CARDS.map((c, i) => {
            const Ico = SECTION_ICONS[c.icon] ?? SECTION_ICONS.target!;
            return (
              <Reveal key={c.title} delay={(i % 3) * 60}>
                <div className="wink-card wink-card-lift flex h-full flex-col p-6">
                  <span className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-wink-soft text-wink-lime2 ring-1 ring-[#e5e9dc]">
                    <Ico className="h-5 w-5" />
                  </span>
                  <h3 className="text-[17px] font-extrabold text-wink-ink">{c.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-neutral-600">{c.body}</p>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
