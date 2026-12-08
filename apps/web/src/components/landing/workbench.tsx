'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckIcon, ChevronRightIcon, MessageCircleIcon, SearchIcon, MegaphoneIcon, ChartIcon } from './icons';
import { GbpMark } from './gbp-live-panel';
import { Reveal } from './primitives';

/**
 * Workbench — "watch your AI team work" moment. A dark, product-grade section
 * showing an agent actively executing on a Google Business Profile: it scans
 * for reviews, DRAFS A REPLY (live typewriter), publishes it, schedules a
 * post, and tracks keyword rank — with a terminal-style action log.
 *
 * Purely illustrative (sample activity, labeled). Under prefers-reduced-motion
 * it renders a static "published" state.
 */

const PHASES = [
  { key: 'scan', task: 'reviews', log: 'Scanned GBP — 3 new reviews found' },
  { key: 'draft', task: 'reviews', log: 'Drafting reply for the new 5★ review' },
  { key: 'publish', task: 'reviews', log: 'Reply published to GBP  ✓' },
  { key: 'post', task: 'content', log: 'Post "Fresh highlights this week" scheduled' },
  { key: 'photos', task: 'content', log: '2 new photos added to your profile' },
  { key: 'rank', task: 'rank', log: '"salon near me" · local rank 4 → 2' },
] as const;

const PHASE_TICKS = 9; // ticks per phase before advancing

const TASKS = [
  { id: 'reviews', label: 'Review replies', icon: MessageCircleIcon },
  { id: 'content', label: 'Posts & photos', icon: MegaphoneIcon },
  { id: 'seo', label: 'Local SEO', icon: SearchIcon },
  { id: 'rank', label: 'Ranking watch', icon: ChartIcon },
] as const;

const REPLY = 'Thanks so much for the kind review! We loved having you in — see you again soon. — The team';

function useReducedMotion() {
  const [reduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  return reduced;
}

export function Workbench() {
  const reduced = useReducedMotion();
  const [tick, setTick] = useState(6); // start mid-sequence so first paint isn't empty

  useEffect(() => {
    if (reduced) return;
    const t = setInterval(() => setTick((v) => v + 1), 180);
    return () => clearInterval(t);
  }, [reduced]);

  const total = PHASES.length * PHASE_TICKS;
  const position = tick % total;
  const phase = Math.floor(position / PHASE_TICKS);
  const progress = (position % PHASE_TICKS) / PHASE_TICKS;
  const activePhase = PHASES[phase];
  const activeTask = activePhase.task;

  // Reply typewriter: fills while drafting, complete once published.
  const typedChars =
    activePhase.key === 'draft'
      ? Math.max(4, Math.floor(REPLY.length * progress))
      : REPLY.length;
  const replyDone = activePhase.key === 'publish';

  // Action log: newest 4 entries, latest last.
  const logWindow = Array.from({ length: 4 }, (_, i) => {
    const p = (phase - 3 + i + PHASES.length) % PHASES.length;
    return PHASES[p];
  });

  return (
    <section id="workbench" className="relative overflow-hidden bg-wink-black py-16 sm:py-24">
      {/* subtle top border glow */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-wink-lime/50 to-transparent" />
      <div className="wink-container grid grid-cols-1 items-center gap-12 lg:grid-cols-2">
        {/* Copy */}
        <Reveal>
          <p className="wink-eyebrow mb-3">Live Agent Workbench</p>
          <h2 className="wink-h2 text-3xl text-white sm:text-4xl">
            Watch Your AI Team
            <br />
            Do the Work.
          </h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-neutral-400">
            It is not a dashboard that tells you what to do — it works on your Google Business
            Profile: answering reviews, publishing content, and tracking your local rank.
            You approve; it executes.
          </p>
          <ul className="mt-6 space-y-3">
            {[
              'Human-quality replies in seconds, not days',
              'Content that writes and publishes itself',
              'Local rank tracked against every competitor',
            ].map((t) => (
              <li key={t} className="flex items-center gap-2.5 text-[14px] font-medium text-neutral-300">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-wink-lime/15 ring-1 ring-wink-lime/30">
                  <CheckIcon className="h-3 w-3 text-wink-lime" />
                </span>
                {t}
              </li>
            ))}
          </ul>
          <Link href="/register" className="wink-btn mt-8">
            See it on your business
            <ChevronRightIcon className="h-4 w-4" />
          </Link>
        </Reveal>

        {/* The live workbench card */}
        <Reveal delay={120}>
          <div className="relative">
            {/* soft lime glow behind the card */}
            <div aria-hidden className="wink-glow absolute -inset-6 rounded-3xl bg-wink-lime/10 blur-2xl" />
            <div className="relative rounded-2xl border border-white/10 bg-[#14160F] p-5 shadow-2xl sm:p-6">
              {/* Card header */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <GbpMark />
                  <span className="text-sm font-bold text-white">GBP Workbench</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-wink-lime opacity-70" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-wink-lime" />
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wide text-wink-lime">Agent active</span>
                </div>
              </div>

              {/* Task list */}
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {TASKS.map((t) => {
                  const active = t.id === activeTask;
                  const Ico = t.icon;
                  return (
                    <div
                      key={t.id}
                      className={`flex items-center gap-2 rounded-lg px-2.5 py-2 ring-1 transition-colors duration-500 ${
                        active ? 'bg-wink-lime/10 ring-wink-lime/40' : 'bg-white/[0.03] ring-white/5'
                      }`}
                    >
                      {active ? (
                        <span className="relative flex h-5 w-5 items-center justify-center">
                          <span className="wink-spin absolute h-5 w-5 rounded-full border border-wink-lime/30 border-t-wink-lime" />
                          <Ico className="h-3 w-3 text-wink-lime" />
                        </span>
                      ) : (
                        <Ico className="h-4 w-4 text-neutral-500" />
                      )}
                      <span className={`text-[11px] font-semibold ${active ? 'text-white' : 'text-neutral-500'}`}>
                        {t.label}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Live action log (terminal style) */}
              <div className="mt-4 rounded-xl bg-black/40 p-3.5 ring-1 ring-white/5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-neutral-500">Action log</span>
                  <span className="font-mono text-[10px] text-neutral-600">GBP · Mumbai</span>
                </div>
                <div className="space-y-1.5 font-mono text-[11px] leading-relaxed">
                  {logWindow.map((p, i) => {
                    const isLatest = i === logWindow.length - 1;
                    return (
                      <p
                        key={`${p.key}-${i}`}
                        className={`flex items-center gap-2 ${isLatest ? 'text-wink-lime' : 'text-neutral-500'}`}
                      >
                        <span className="text-neutral-600">{isLatest ? '▸' : '·'}</span>
                        <span>{p.log}</span>
                      </p>
                    );
                  })}
                </div>
              </div>

              {/* Drafted reply — the "AI is typing it itself" moment */}
              <div className="mt-4 rounded-xl bg-white/[0.04] p-3.5 ring-1 ring-white/10">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-neutral-400">
                    Replying to new <span className="text-wink-orange">5★</span> review
                  </span>
                  {replyDone ? (
                    <span className="flex items-center gap-1 rounded-full bg-wink-lime px-2 py-0.5 text-[10px] font-extrabold text-wink-ink">
                      <CheckIcon className="h-3 w-3" /> Published
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5 text-[10px] font-bold text-wink-lime">
                      <span className="wink-pulse-dot inline-block h-1.5 w-1.5 rounded-full bg-wink-lime" />
                      Writing…
                    </span>
                  )}
                </div>
                <p className="mt-2 min-h-[3rem] font-mono text-[12px] leading-relaxed text-neutral-200">
                  {REPLY.slice(0, typedChars)}
                  {!replyDone && <span className="wink-caret ml-0.5 inline-block h-3 w-[1.5px] translate-y-0.5 bg-wink-lime" />}
                </p>
              </div>

              <p className="mt-3 text-[10px] leading-snug text-neutral-600">
                Illustrative preview — sample activity. Every real action runs on your connected Google
                Business Profile and only after your approval.
              </p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
