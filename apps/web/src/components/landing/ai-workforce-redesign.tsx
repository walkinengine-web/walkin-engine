'use client';

import Link from 'next/link';
import { ChevronRightIcon } from './icons';

export function AiWorkforceRedesign() {
  const agents = [
    { name: 'Research & Insights', icon: '🔍' },
    { name: 'Local Visibility', icon: '📍' },
    { name: 'Reviews & CX', icon: '⭐' },
    { name: 'Content & Marketing', icon: '📝' },
    { name: 'Operations & Automation', icon: '⚙️' },
    { name: 'Performance & Growth', icon: '📊' },
  ];

  return (
    <section className="bg-[#f7f9f2] py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h2 className="text-3xl font-extrabold text-[#11130e] mb-2">
            20 Specialized AI Agents. One Coordinated Team.
          </h2>
          <p className="text-gray-600">
            Focused expertise for every part of your business growth.
          </p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
          {agents.map((agent, idx) => (
            <div
              key={idx}
              className="bg-white rounded-xl p-4 shadow-sm border border-gray-100 hover:shadow-md transition-shadow"
            >
              <div className="text-3xl mb-2">{agent.icon}</div>
              <p className="text-sm font-semibold text-[#11130e]">{agent.name}</p>
            </div>
          ))}
        </div>

        <Link
          href="#agents"
          className="inline-flex items-center gap-1 text-sm font-semibold text-[#11130e] hover:gap-2 transition-all"
        >
          View All 20 AI Agents <ChevronRightIcon className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
}
