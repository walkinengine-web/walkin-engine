'use client';

import Link from 'next/link';
import { LayersIcon, StarIcon, TargetIcon, ShieldCheckIcon, ChevronRightIcon, SettingsIcon } from './icons';

const VALUES = [
  { icon: LayersIcon, title: 'All-in-One Workspace', body: 'Bring research, insights, marketing workflows and business operations together.' },
  { icon: StarIcon, title: 'Specialized AI Agents', body: 'Dedicated experts for every part of your business growth.' },
  { icon: TargetIcon, title: 'Actionable Recommendations', body: 'Clear steps, not generic advice. Know exactly what to do next.' },
  { icon: ShieldCheckIcon, title: 'Built for Every Business', body: 'From local services to clinics, retail to professional services.' },
  { icon: ChevronRightIcon, title: 'From Insights to Action', body: 'Analysis that leads to real actions, not just reports.' },
  { icon: SettingsIcon, title: 'Full Transparency', body: 'See what the AI is doing, when and why.' },
];

export function WhyRedesign() {
  return (
    <section className="bg-white py-10 lg:py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <p className="text-[10px] font-extrabold tracking-[0.15em] uppercase text-[#11130e] mb-1.5">YOUR BUSINESS GROWTH.</p>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-[#11130e] mb-2 leading-tight">One Intelligent Workspace.</h2>
        <p className="text-sm text-gray-500 mb-10 max-w-2xl leading-relaxed">
          Bring research, insights, marketing workflows and business operations together in one place with an AI team that works for your business.
        </p>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-6">
          {VALUES.map((item, i) => (
            <div key={i} className="flex flex-col items-center text-center">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#c6f432]/20 text-[#11130e]">
                <item.icon className="h-6 w-6" />
              </div>
              <p className="text-xs font-extrabold text-[#11130e] mt-2.5 leading-tight">{item.title}</p>
            </div>
          ))}
        </div>

        <Link href="#discover" className="inline-flex items-center gap-1 mt-8 text-sm font-semibold text-[#11130e] hover:gap-2 transition-all">
          Discover the Platform →
        </Link>
      </div>
    </section>
  );
}
