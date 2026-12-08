'use client';

import Link from 'next/link';
import { ChevronRightIcon, SearchIcon, StarIcon, ShieldCheckIcon, ChartIcon } from './icons';

export function HeroRedesign() {
  return (
    <section className="relative overflow-hidden bg-white">
      {/* Decorative background blobs */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute -top-20 -right-20 h-96 w-96 rounded-full bg-[#c6f432]/15 blur-3xl" />
        <div className="absolute top-40 -left-32 h-80 w-80 rounded-full bg-[#c6f432]/10 blur-3xl" />
      </div>

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16 items-center">
          {/* Left Content */}
          <div>
            {/* Badge */}
            <div className="inline-flex items-center gap-2 rounded-full border border-[#11130e]/10 bg-white px-3 py-1 mb-5">
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#c6f432]">
                <svg className="h-2.5 w-2.5 text-[#11130e]" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z" />
                </svg>
              </span>
              <span className="text-[10px] font-extrabold tracking-[0.15em] uppercase text-[#11130e]">
                YOUR AI-POWERED BUSINESS GROWTH TEAM
              </span>
            </div>

            {/* Headline */}
            <h1 className="text-4xl sm:text-[2.7rem] lg:text-[3.2rem] font-extrabold text-[#11130e] leading-[1.06] mb-2 tracking-tight">
              Not Getting Enough Local Customers? Let&apos;s Change That.
            </h1>

            {/* Subheadline */}
            <p className="text-lg sm:text-xl font-extrabold text-[#8dbb00] mb-4 tracking-tight">
              Get Found. Get Chosen. Grow Your Business.
            </p>

            {/* Description */}
            <p className="text-[13px] text-gray-500 mb-6 max-w-md leading-relaxed">
              WalkIn Engine helps you discover growth opportunities, understand your competitors, improve your online presence and manage everyday marketing — with an intelligent AI team.
            </p>

            {/* CTAs */}
            <div className="flex flex-wrap gap-3 mb-6">
              <Link
                href="#checkup"
                className="inline-flex items-center gap-2 rounded-full bg-[#c6f432] px-5 py-2.5 text-sm font-extrabold text-[#11130e] hover:bg-[#d4f95c] transition-all shadow-sm"
              >
                Get My Free Business Checkup
                <ChevronRightIcon className="h-4 w-4" />
              </Link>
              <Link
                href="#how-it-works"
                className="inline-flex items-center gap-2 rounded-full bg-[#11130e] px-5 py-2.5 text-sm font-extrabold text-white hover:bg-gray-800 transition-all"
              >
                See How It Works
              </Link>
            </div>

            {/* Trust Badges */}
            <div className="flex flex-wrap gap-5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#11130e]">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <rect x="3" y="11" width="18" height="11" rx="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                No Credit Card
              </div>
              <div className="flex items-center gap-2 text-xs font-bold text-[#11130e]">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                </svg>
                Quick & Easy Setup
              </div>
              <div className="flex items-center gap-2 text-xs font-bold text-[#11130e]">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <rect x="2" y="3" width="20" height="14" rx="2" />
                  <line x1="8" y1="21" x2="16" y2="21" />
                  <line x1="12" y1="17" x2="12" y2="21" />
                </svg>
                Built for All Businesses
              </div>
              <div className="flex items-center gap-2 text-xs font-bold text-[#11130e]">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="2" y1="12" x2="22" y2="12" />
                  <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                </svg>
                Global & Multi-Industry
              </div>
            </div>
          </div>

          {/* Right Visual — Dashboard Card + Mascot */}
          <div className="relative flex justify-center lg:justify-end">
            <div className="relative w-full max-w-sm">
              {/* Dashboard Card */}
              <div className="bg-white rounded-2xl shadow-xl border border-gray-100 p-5 relative z-10">
                {/* Card Header */}
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">Your Business Growth</p>
                    <div className="flex items-baseline gap-3">
                      <span className="text-3xl font-extrabold text-[#11130e]">+42%</span>
                      <span className="text-[11px] font-semibold text-[#8dbb00]">Visibility Growth</span>
                    </div>
                  </div>
                  <div className="flex items-end gap-[3px] h-10">
                    {[40, 65, 45, 80, 55, 90, 70].map((h, i) => (
                      <div
                        key={i}
                        className="w-[6px] rounded-sm bg-[#c6f432]"
                        style={{ height: `${h}%`, opacity: 0.4 + (i * 0.09) }}
                      />
                    ))}
                  </div>
                </div>

                {/* Divider */}
                <div className="border-t border-gray-100 mb-3" />

                {/* Stats Grid - 2x2 with label | value layout */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#c6f432]/20">
                        <ChartIcon className="h-3.5 w-3.5 text-[#8dbb00]" />
                      </div>
                      <span className="text-[11px] text-gray-500 font-medium">Business Health</span>
                    </div>
                    <span className="text-xs font-extrabold text-[#11130e]">78/100</span>
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#c6f432]/20">
                        <StarIcon className="h-3.5 w-3.5 text-[#8dbb00]" />
                      </div>
                      <span className="text-[11px] text-gray-500 font-medium">Reviews</span>
                    </div>
                    <span className="text-xs font-extrabold text-[#11130e]">4.6 <span className="text-[#8dbb00]">★</span> <span className="text-gray-400 font-normal">(282)</span></span>
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#c6f432]/20">
                        <SearchIcon className="h-3.5 w-3.5 text-[#8dbb00]" />
                      </div>
                      <span className="text-[11px] text-gray-500 font-medium">Competitors</span>
                    </div>
                    <span className="text-xs font-extrabold text-[#11130e]">3 Opportunities</span>
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#c6f432]">
                        <ShieldCheckIcon className="h-3.5 w-3.5 text-[#11130e]" />
                      </div>
                      <span className="text-[11px] text-gray-500 font-medium">Growth Plan</span>
                    </div>
                    <span className="text-xs font-extrabold text-[#11130e]">Ready</span>
                  </div>
                </div>
              </div>

              {/* Mascot — positioned overlapping the card bottom-right */}
              <div className="absolute -bottom-6 -right-2 z-20">
                {/* Mascot SVG */}
                <div className="relative">
                  <svg width="110" height="120" viewBox="0 0 120 130" fill="none" xmlns="http://www.w3.org/2000/svg">
                    {/* Graduation cap */}
                    <rect x="30" y="8" width="60" height="6" rx="2" fill="#11130e" />
                    <rect x="48" y="14" width="24" height="8" rx="2" fill="#11130e" />
                    <line x1="60" y1="8" x2="85" y2="0" stroke="#11130e" strokeWidth="2" />
                    <circle cx="87" cy="0" r="3" fill="#c6f432" />

                    {/* Body */}
                    <ellipse cx="60" cy="95" rx="40" ry="30" fill="#c6f432" />

                    {/* Arms */}
                    <ellipse cx="22" cy="90" rx="10" ry="14" fill="#c6f432" />
                    <ellipse cx="98" cy="90" rx="10" ry="14" fill="#c6f432" />

                    {/* Head */}
                    <circle cx="60" cy="55" r="32" fill="#c6f432" />

                    {/* Face screen */}
                    <rect x="38" y="38" width="44" height="30" rx="10" fill="white" />

                    {/* Eyes */}
                    <circle cx="50" cy="50" r="4" fill="#2ec4b6" />
                    <circle cx="70" cy="50" r="4" fill="#2ec4b6" />
                    <circle cx="51" cy="49" r="1.5" fill="white" />
                    <circle cx="71" cy="49" r="1.5" fill="white" />

                    {/* Smile */}
                    <path d="M50 58 Q60 65 70 58" stroke="#11130e" strokeWidth="2" fill="none" strokeLinecap="round" />

                    {/* Antenna */}
                    <line x1="60" y1="23" x2="60" y2="10" stroke="#11130e" strokeWidth="2" />
                    <circle cx="60" cy="8" r="3" fill="#ff8b35" />

                    {/* W logo on chest */}
                    <text x="60" y="100" textAnchor="middle" fontSize="18" fontWeight="900" fill="#11130e">W</text>
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
