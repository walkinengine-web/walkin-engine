'use client';

import Link from 'next/link';
import { SearchIcon, StarIcon, MessageCircleIcon, MegaphoneIcon, SettingsIcon, ChartIcon } from './icons';

const AI_AGENTS = [
  { name: 'Business Intelligence', icon: SearchIcon },
  { name: 'SEO & Ranking', icon: ChartIcon },
  { name: 'Reputation & Customer Experience', icon: StarIcon },
  { name: 'Content & Marketing', icon: MegaphoneIcon },
  { name: 'Business Operations', icon: SettingsIcon },
  { name: 'Performance & Growth', icon: MessageCircleIcon },
];

export function AiTeamRedesign() {
  return (
    <section className="bg-[#f7f9f2] py-10 lg:py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-[#11130e] mb-2 leading-tight">Meet Your New AI Growth Team.</h2>
        <p className="text-sm text-gray-500 mb-10 max-w-2xl leading-relaxed">
          A coordinated team that researches your market, understands customer feedback, plans marketing and helps you grow — while you focus on running your business.
        </p>

        <div className="flex justify-center mb-8">
          {/* Mascot placeholder */}
          <div className="relative h-40 w-40">
            <div className="absolute inset-0 rounded-full bg-[#c6f432]/20 blur-xl" />
            <div className="relative flex h-full w-full items-center justify-center">
              <svg viewBox="0 0 100 100" className="h-32 w-32">
                <circle cx="50" cy="50" r="45" fill="#c6f432" />
                <circle cx="35" cy="40" r="5" fill="#11130e" />
                <circle cx="65" cy="40" r="5" fill="#11130e" />
                <path d="M35 65 Q50 75 65 65" stroke="#11130e" strokeWidth="3" fill="none" />
              </svg>
            </div>
            <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-white px-3 py-1 shadow-md">
              <p className="text-xs font-bold text-[#11130e]">WALKIN AI</p>
              <p className="text-[10px] text-gray-500">Chief Growth Officer</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {AI_AGENTS.map((agent, i) => (
            <div key={i} className="bg-white rounded-xl p-4 shadow-sm border border-gray-100 flex flex-col items-center text-center">
              <div className="h-12 w-12 rounded-full bg-[#c6f432]/20 flex items-center justify-center mb-3">
                <agent.icon className="h-6 w-6 text-[#11130e]" />
              </div>
              <p className="text-xs font-semibold text-[#11130e]">{agent.name}</p>
            </div>
          ))}
        </div>

        <div className="mt-8 text-center">
          <Link href="#workforce" className="inline-flex items-center gap-1 text-sm font-semibold text-[#11130e] hover:gap-2 transition-all">
            Explore the AI Workforce →
          </Link>
        </div>
      </div>
    </section>
  );
}
