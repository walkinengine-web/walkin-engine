'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Wordmark, MenuIcon, ChevronRightIcon, UserIcon } from './icons';
import { NAV_LINKS } from './data';

export function Header() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-50 border-b transition-colors ${
        scrolled ? 'border-[#e5e9dc] bg-white/90 backdrop-blur' : 'border-transparent bg-white/70 backdrop-blur'
      }`}
    >
      <div className="wink-container flex h-16 items-center justify-between gap-4">
        <Link href="#top" aria-label="WalkIn Engine home" className="shrink-0">
          <Wordmark />
        </Link>

        {/* Desktop nav */}
        <nav className="hidden items-center gap-7 lg:flex" aria-label="Primary">
          {NAV_LINKS.map((l) => (
            <a key={l.label} href={l.href} className="text-sm font-semibold text-neutral-700 transition-colors hover:text-wink-ink">
              {l.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          <Link href="/login" className="inline-flex items-center gap-1.5 rounded-full border border-[#d9dfd0] px-4 py-2 text-sm font-bold text-wink-ink transition-colors hover:border-wink-lime2 hover:bg-wink-soft">
            <UserIcon className="h-4 w-4" />
            Login
          </Link>
          <Link href="/register" className="wink-btn !px-5 !py-2.5 text-sm">
            Start Free Trial
            <ChevronRightIcon className="h-4 w-4" />
          </Link>
        </div>

        {/* Mobile toggle */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="mobile-nav"
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#d9dfd0] text-wink-ink lg:hidden"
        >
          <MenuIcon className="h-5 w-5" />
        </button>
      </div>

      {open && (
        <div id="mobile-nav" className="border-t border-[#e5e9dc] bg-white lg:hidden">
          <div className="wink-container flex flex-col gap-1 py-4">
            {NAV_LINKS.map((l) => (
              <a
                key={l.label}
                href={l.href}
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-semibold text-neutral-700 hover:bg-wink-soft hover:text-wink-ink"
              >
                {l.label}
              </a>
            ))}
            <div className="mt-2 flex gap-3">
              <Link href="/login" className="flex-1 rounded-full border border-[#d9dfd0] px-4 py-2.5 text-center text-sm font-bold text-wink-ink">
                Login
              </Link>
              <Link href="/register" className="wink-btn flex-1 !py-2.5 text-sm">
                Start Free Trial
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
