'use client';

import { SearchIcon, TrophyIcon, StarIcon, MegaphoneIcon, LayersIcon, GlobeIcon } from './icons';

const CHALLENGE_ITEMS = [
  { icon: SearchIcon, title: 'Hard to Get Noticed?', body: 'People may not find your business when searching locally.' },
  { icon: TrophyIcon, title: "Competitors Getting Ahead?", body: 'You always know what your competitors are doing better.' },
  { icon: StarIcon, title: 'Reviews Piling Up?', body: 'Feedback needs attention, analysis and timely responses.' },
  { icon: MegaphoneIcon, title: 'Marketing Without a Plan?', body: 'Content and promotions become inconsistent and time consuming.' },
  { icon: LayersIcon, title: 'Too Many Tools?', body: 'Important business information is scattered across platforms.' },
  { icon: GlobeIcon, title: 'Not Knowing What Works?', body: 'Activity and ideas don\'t always translate into customers.' },
];

export function ChallengeRedesign() {
  return (
    <section className="bg-[#f7f9f2] py-10 lg:py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="mb-6">
          <p className="text-[10px] font-extrabold tracking-[0.15em] uppercase text-[#11130e] mb-1.5">THE CHALLENGE</p>
          <h2 className="text-[1.65rem] sm:text-3xl font-extrabold text-[#11130e] leading-[1.15]">
            Running a Business Is Hard Enough.
          </h2>
          <h2 className="text-[1.65rem] sm:text-3xl font-extrabold text-[#11130e] leading-[1.15]">
            Marketing Shouldn&apos;t Be.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {CHALLENGE_ITEMS.map((item, i) => (
            <div key={i} className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
              <div className="flex items-start gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#c6f432]/20 text-[#11130e]">
                  <item.icon className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[#11130e] mb-1">{item.title}</h3>
                  <p className="text-xs text-gray-600 leading-relaxed">{item.body}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
