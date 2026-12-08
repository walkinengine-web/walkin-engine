'use client';

import Link from 'next/link';
import { CheckIcon } from './icons';

const PLANS = [
  {
    name: 'Starter',
    subtitle: 'Get started with the essentials.',
    cta: 'Start Free Trial',
    popular: false,
    features: [
      'Business profile audit',
      'Essential AI tools',
      'Competitor comparison',
      'Core business dashboard',
    ],
  },
  {
    name: 'Growth',
    subtitle: 'Most Popular',
    cta: 'Start Free Trial',
    popular: true,
    features: [
      'Everything in Starter',
      'Expanded AI capabilities',
      'More automation workflows',
      'Competitor intelligence pack',
      'Detailed performance reports',
      'Weekly insights digest',
    ],
  },
  {
    name: 'Pro',
    subtitle: 'For growing and multi-location businesses.',
    cta: 'Start Free Trial',
    popular: false,
    features: [
      'Everything in Growth',
      'Advanced AI automations',
      'Expanded reporting',
      'Multi-location support',
      'Team collaboration tools',
      'Custom AI workflows',
      'Dedicated onboarding',
    ],
  },
];

export function PricingRedesign() {
  return (
    <section className="bg-white py-12 lg:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center mb-10">
          <p className="text-[10px] font-extrabold tracking-[0.15em] uppercase text-[#11130e] mb-2">SIMPLE, FLEXIBLE PLANS</p>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#11130e] mb-3 leading-tight">
            Choose the Right Growth Plan for Your Business.
          </h2>
          <p className="text-sm text-gray-500">Start with what you need today and expand as you grow.</p>
        </div>

        {/* 3-column cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 max-w-5xl mx-auto">
          {PLANS.map((plan, i) => (
            <div
              key={i}
              className={`relative rounded-2xl p-6 ${
                plan.popular
                  ? 'bg-[#11130e] text-white border-2 border-[#11130e] shadow-xl'
                  : 'bg-white border border-gray-200 shadow-sm'
              }`}
            >
              {plan.popular && (
                <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full bg-[#c6f432] px-3 py-1 text-[10px] font-extrabold text-[#11130e] tracking-wide whitespace-nowrap">
                  Most Popular
                </div>
              )}
              {plan.popular && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#c6f432] px-3 py-1 text-[10px] font-extrabold text-[#11130e] tracking-wide">
                  Most Popular
                </div>
              )}

              <h3 className="text-lg font-extrabold mb-0.5">{plan.name}</h3>
              <p className={`text-xs mb-5 ${plan.popular ? 'text-gray-300' : 'text-gray-500'}`}>{plan.subtitle}</p>

              <ul className="space-y-2.5 mb-6">
                {plan.features.map((feature, j) => (
                  <li key={j} className="flex items-start gap-2 text-sm">
                    <CheckIcon className={`h-4 w-4 shrink-0 mt-0.5 ${plan.popular ? 'text-[#c6f432]' : 'text-[#8dbb00]'}`} />
                    <span className={plan.popular ? 'text-gray-200' : 'text-gray-700'}>{feature}</span>
                  </li>
                ))}
              </ul>

              <Link
                href="#trial"
                className={`block w-full text-center rounded-full py-2.5 text-sm font-extrabold transition-all ${
                  plan.popular
                    ? 'bg-[#c6f432] text-[#11130e] hover:bg-[#d4f95c]'
                    : 'bg-[#11130e] text-white hover:bg-gray-800'
                }`}
              >
                {plan.cta}
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
