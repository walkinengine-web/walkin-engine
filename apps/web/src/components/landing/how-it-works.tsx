'use client';

import { SECTION_ICONS } from './icons';
import { WorkflowArt } from './illustrations';
import { Reveal, SectionHead } from './primitives';
import { WORKFLOW_STEPS } from './data';

const STEP_ART = ['connect', 'understand', 'discover', 'take_action'] as const;

export function HowItWorks() {
  return (
    <section id="how-it-works" className="bg-white py-16 sm:py-20">
      <div className="wink-container">
        <SectionHead
          center
          eyebrow="How It Works"
          title={
            <>
              From Business Information
              <br /> to Better Decisions.
            </>
          }
          subtitle="Get started in minutes and let AI do the heavy lifting."
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((s, i) => {
            const Ico = SECTION_ICONS[s.icon] ?? SECTION_ICONS.target!;
            return (
              <Reveal key={s.n} delay={i * 70}>
                <div className="wink-card wink-card-lift relative h-full overflow-hidden p-5">
                  <span className="absolute right-4 top-3 text-5xl font-black text-wink-soft" aria-hidden>
                    {s.n}
                  </span>
                  <div className="h-24 w-full overflow-hidden rounded-xl">
                    <WorkflowArt step={STEP_ART[i]} />
                  </div>
                  <h3 className="mt-4 flex items-center gap-2 text-[15px] font-extrabold text-wink-ink">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-wink-lime text-xs">
                      {s.n}
                    </span>
                    {s.title}
                  </h3>
                  <p className="mt-2 flex items-start gap-1.5 text-[13px] leading-relaxed text-neutral-600">
                    <Ico className="mt-0.5 h-4 w-4 shrink-0 text-wink-lime2" />
                    {s.body}
                  </p>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
