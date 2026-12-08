'use client';

import Link from 'next/link';
import { ChevronRightIcon } from './icons';

const STEPS = [
  { num: '1', title: 'Connect', body: 'Add your business and connect your Google Business Profile and other supported platforms to get personalized insights.' },
  { num: '2', title: 'Analyze', body: 'Our AI analyzes your business and market.' },
  { num: '3', title: 'Discover', body: 'Get opportunities, issues and priorities.' },
  { num: '4', title: 'Take Action', body: 'Approve and track real improvements.' },
];

export function HowItWorksRedesign() {
  return (
    <section className="bg-white py-10 lg:py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-[#11130e] mb-2">HOW IT WORKS</h2>
        <p className="text-base font-extrabold text-[#11130e] mb-1">From Business Information</p>
        <p className="text-base font-extrabold text-[#11130e] mb-6">to Better Decisions.</p>
        <p className="text-xs text-gray-500 mb-10">Get started in minutes and let AI do the heavy lifting.</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {STEPS.map((step, i) => (
            <div key={i} className="relative">
              <div className="flex items-center gap-3 mb-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#c6f432] text-[#11130e] text-sm font-extrabold shadow-sm">
                  {step.num}
                </div>
                <h3 className="text-sm font-extrabold text-[#11130e]">{step.title}</h3>
              </div>
              <p className="text-xs text-gray-500 leading-relaxed ml-12">{step.body}</p>
              {i < STEPS.length - 1 && (
                <div className="hidden lg:block absolute top-4 left-[calc(100%_-_8px)] w-[16px]">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path d="M6 3l5 5-5 5" stroke="#c6f432" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
