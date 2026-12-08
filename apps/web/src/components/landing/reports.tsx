'use client';

import { CheckIcon } from './icons';
import { Reveal, SectionHead } from './primitives';
import { REPORT_POINTS, REPORT_SAMPLE } from './data';

/** A simple CSS bar-rise chart from the sample report figures. */
function Bars({ values, unit }: { values: number[]; unit: string }) {
  const max = Math.max(...values);
  return (
    <div className="flex h-24 items-end gap-2" role="img" aria-label={`Sample ${unit} chart`}>
      {values.map((v, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-1">
          <div className="flex w-full flex-1 items-end">
            <div
              className="wink-bar w-full rounded-t-md bg-wink-lime"
              style={{ height: `${Math.round((v / max) * 100)}%`, animationDelay: `${i * 90}ms` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function Reports() {
  const r = REPORT_SAMPLE;
  return (
    <section id="reports" className="bg-wink-soft py-16 sm:py-20">
      <div className="wink-container grid grid-cols-1 items-center gap-10 lg:grid-cols-2">
        <Reveal>
          <p className="wink-eyebrow mb-3">Business Growth Reports</p>
          <h2 className="wink-h2 text-3xl sm:text-4xl">
            Know What Happened.
            <br /> Know What to Do Next.
          </h2>
          <ul className="mt-6 space-y-3">
            {REPORT_POINTS.map((p) => (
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
              <p className="text-sm font-extrabold text-wink-ink">Business Performance Report · Last 30 days</p>
              <span className="rounded-full bg-wink-soft px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-neutral-500">
                Illustrative
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: 'Profile Visits', value: r.profileVisits, delta: '+36%', up: true },
                { label: 'Website Clicks', value: r.websiteClicks, delta: r.clicksDelta, up: false },
                { label: 'Calls', value: r.calls, delta: null, up: true },
                { label: 'Visits', value: r.visits, delta: r.visitsDelta, up: true },
              ].map((k) => (
                <div key={k.label} className="rounded-2xl bg-wink-soft p-3.5">
                  <p className="text-[11px] font-semibold text-neutral-500">{k.label}</p>
                  <p className="mt-1 text-xl font-black text-wink-ink">
                    {k.value.toLocaleString('en-US')}
                  </p>
                  {k.delta && (
                    <p className={`text-[11px] font-bold ${k.up ? 'text-wink-lime2' : 'text-wink-orange'}`}>
                      {k.delta}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-5">
              <p className="mb-2 text-[11px] font-semibold text-neutral-500">Visits trend</p>
              <Bars values={[30, 45, 40, 62, 58, 75, 90]} unit="daily visits" />
            </div>
            <p className="mt-3 text-[11px] text-neutral-400">
              Sample report values for illustration — your real figures appear once you connect your business.
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
