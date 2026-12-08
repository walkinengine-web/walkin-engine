'use client';

import Link from 'next/link';
import { ChevronDownIcon } from './icons';

export function HeaderRedesign() {
  return (
    <header className="sticky top-0 z-50 bg-white border-b border-gray-100">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          {/* Logo */}
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#c6f432]">
              <svg viewBox="0 0 50 50" className="h-5 w-5" aria-hidden>
                <rect x="0" y="5" width="50" height="50" rx="13" fill="#c6f432" />
                <path d="M11 18l5 25h7l4-14 4 14h7l5-25h-8l-2 13-4-13h-5l-4 13-2-13z" fill="#10130C" />
              </svg>
            </div>
            <span className="text-lg font-extrabold tracking-tight text-[#11130e]">
              WalkIn Engine
            </span>
          </div>

          {/* Nav */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-gray-700">
            <Link href="#product" className="flex items-center gap-1 hover:text-[#11130e]">
              Product <ChevronDownIcon className="h-3 w-3" />
            </Link>
            <Link href="#solutions" className="flex items-center gap-1 hover:text-[#11130e]">
              Solutions <ChevronDownIcon className="h-3 w-3" />
            </Link>
            <Link href="#resources" className="flex items-center gap-1 hover:text-[#11130e]">
              Resources <ChevronDownIcon className="h-3 w-3" />
            </Link>
            <Link href="#pricing" className="hover:text-[#11130e]">
              Pricing
            </Link>
          </nav>

          {/* Actions */}
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="text-sm font-semibold text-gray-700 hover:text-[#11130e]"
            >
              Login
            </Link>
            <Link
              href="#trial"
              className="rounded-full bg-[#11130e] px-4 py-2 text-sm font-semibold text-white hover:bg-gray-800"
            >
              Start Free Trial →
            </Link>
          </div>
        </div>
      </div>
    </header>
  );
}
