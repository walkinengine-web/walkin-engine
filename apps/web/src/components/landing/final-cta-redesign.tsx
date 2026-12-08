'use client';

import Link from 'next/link';
import { ChevronRightIcon } from './icons';

export function FinalCtaRedesign() {
  return (
    <section className="bg-[#11130e] text-white py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 text-center">
        <h2 className="text-3xl sm:text-4xl font-extrabold text-white mb-4 leading-tight">
          Let AI Take Care of Your Business Growth.
        </h2>
        <p className="text-gray-300 mb-8 max-w-2xl mx-auto">
          Understand your business, discover opportunities and grow your marketing together with WalkIn Engine.
        </p>

        <div className="flex flex-wrap justify-center gap-3">
          <Link
            href="#checkup"
            className="inline-flex items-center gap-2 rounded-full bg-[#c6f432] px-6 py-3 text-sm font-semibold text-[#11130e] hover:bg-[#d4f94e]"
          >
            Get My Free Business Checkup
            <ChevronRightIcon className="h-4 w-4" />
          </Link>
          <Link
            href="#trial"
            className="inline-flex items-center gap-2 rounded-full border-2 border-white px-6 py-3 text-sm font-semibold text-white hover:bg-white/10"
          >
            Start Free Trial
          </Link>
        </div>

        {/* Footer */}
        <footer className="mt-12 pt-8 border-t border-gray-800">
          <div className="flex flex-col gap-8">
            {/* Top row */}
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#c6f432]">
                  <svg viewBox="0 0 50 50" className="h-5 w-5" aria-hidden>
                    <rect x="0" y="5" width="50" height="50" rx="13" fill="#c6f432" />
                    <path d="M11 18l5 25h7l4-14 4 14h7l5-25h-8l-2 13-4-13h-5l-4 13-2-13z" fill="#10130C" />
                  </svg>
                </div>
                <span className="text-lg font-extrabold tracking-tight text-white">WalkIn Engine</span>
              </div>

              <div className="flex flex-wrap gap-6 text-xs text-gray-400">
                <Link href="#product" className="hover:text-white">Product</Link>
                <Link href="#solutions" className="hover:text-white">Solutions</Link>
                <Link href="#resources" className="hover:text-white">Resources</Link>
                <Link href="#pricing" className="hover:text-white">Pricing</Link>
                <Link href="#login" className="hover:text-white">Login</Link>
              </div>
            </div>

            {/* Links grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-6">
              <div>
                <h4 className="text-[11px] font-extrabold text-white mb-3">Product</h4>
                <ul className="space-y-2">
                  <li><Link href="#features" className="text-xs text-gray-400 hover:text-white">Features</Link></li>
                  <li><Link href="#workbench" className="text-xs text-gray-400 hover:text-white">Live Workbench</Link></li>
                  <li><Link href="#pricing" className="text-xs text-gray-400 hover:text-white">Pricing</Link></li>
                  <li><Link href="#checkup" className="text-xs text-gray-400 hover:text-white">Free Checkup</Link></li>
                </ul>
              </div>
              <div>
                <h4 className="text-[11px] font-extrabold text-white mb-3">Guides &amp; Playbooks</h4>
                <ul className="space-y-2">
                  <li><Link href="#resources" className="text-xs text-gray-400 hover:text-white">Resources</Link></li>
                  <li><Link href="#faq" className="text-xs text-gray-400 hover:text-white">FAQ</Link></li>
                  <li><Link href="#security" className="text-xs text-gray-400 hover:text-white">Security &amp; Data</Link></li>
                  <li><Link href="#pilot" className="text-xs text-gray-400 hover:text-white">Pilot Program</Link></li>
                </ul>
              </div>
              <div>
                <h4 className="text-[11px] font-extrabold text-white mb-3">Company</h4>
                <ul className="space-y-2">
                  <li><Link href="#about" className="text-xs text-gray-400 hover:text-white">About Us</Link></li>
                  <li><Link href="#careers" className="text-xs text-gray-400 hover:text-white">Careers</Link></li>
                  <li><Link href="#contact" className="text-xs text-gray-400 hover:text-white">Contact</Link></li>
                </ul>
              </div>
              <div>
                <h4 className="text-[11px] font-extrabold text-white mb-3">Legal</h4>
                <ul className="space-y-2">
                  <li><Link href="#privacy" className="text-xs text-gray-400 hover:text-white">Privacy Policy</Link></li>
                  <li><Link href="#terms" className="text-xs text-gray-400 hover:text-white">Terms of Service</Link></li>
                </ul>
              </div>
              <div>
                <h4 className="text-[11px] font-extrabold text-white mb-3">AI Workforce</h4>
                <ul className="space-y-2">
                  <li><span className="text-xs text-gray-400">Business Intelligence</span></li>
                  <li><span className="text-xs text-gray-400">SEO &amp; Ranking</span></li>
                  <li><span className="text-xs text-gray-400">Reputation &amp; CX</span></li>
                  <li><span className="text-xs text-gray-400">Content &amp; Marketing</span></li>
                </ul>
              </div>
            </div>

            {/* Bottom row */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-6 border-t border-gray-800">
              <p className="text-[10px] text-gray-500">
                © {new Date().getFullYear()} WalkIn Engine. All rights reserved.
              </p>
              <p className="text-[10px] text-gray-500">
                Built to help local businesses grow. Sample figures on this page are illustrative.
              </p>
            </div>
          </div>
        </footer>
      </div>
    </section>
  );
}
