'use client';

import { CheckIcon, ChartIcon } from './icons';
import { Reveal, SectionHead } from './primitives';
import { COMPETITOR_POINTS } from './data';

/** Illustrative competitor comparison rows — sample values, clearly labeled. */
const SAMPLE_ROWS = [
  { label: 'Profile Complete', us: '78%', them: ['92%', '86%'] },
  { label: 'Services', us: '4.6★', them: ['4.7★', '4.5★'] },
  { label: 'Reviews', us: '12', them: ['18', '15'] },
];

export function Competitor() {
  return (
    <section id="competitor" className="bg-wink-soft py-16 sm:py-20">
      <div className="wink-container grid grid-cols-1 items-center gap-10 lg:grid-cols-2">
        <Reveal>
          <p className="wink-eyebrow mb-3">Competitor Intelligence</p>
          <h2 className="wink-h2 text-3xl sm:text-4xl">
            Know Your Competition.
            <br />
            Find Your Opportunities.
          </h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-neutral-600">
            Understand who is ranking near you, where they are winning, and where you can take
            their customers.
          </p>
          <ul className="mt-6 space-y-3">
            {COMPETITOR_POINTS.map((p) => (
              <li key={p} className="flex items-start gap-2.5 text-[14px] font-medium text-wink-ink">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-wink-lime">
                  <CheckIcon className="h-3 w-3 text-wink-ink" />
                </span>
                {p}
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal delay={120}>
          <div className="wink-card p-6">
            <div className="flex items-center justify-between">
              <p className="text-sm font-extrabold text-wink-ink">Competitor Comparison</p>
              <span className="rounded-full bg-wink-soft px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-neutral-500">
                Illustrative
              </span>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[320px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#e5e9dc] text-neutral-500">
                    <th scope="col" className="pb-2 font-semibold">Your business</th>
                    <th scope="col" className="pb-2 font-semibold">Competitor A</th>
                    <th scope="col" className="pb-2 font-semibold">Competitor B</th>
                  </tr>
                </thead>
                <tbody>
                  {SAMPLE_ROWS.map((r) => (
                    <tr key={r.label} className="border-b border-[#f0f3ea]">
                      <td className="py-2.5 font-semibold text-neutral-600">{r.label}</td>
                      <td className="py-2.5 font-extrabold text-wink-lime2">{r.us}</td>
                      {r.them.map((v, i) => (
                        <td key={i} className="py-2.5 text-neutral-700">{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-neutral-400">
              <ChartIcon className="h-3.5 w-3.5" />
              Sample comparison for illustration — connect your business to compare against real local data.
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
