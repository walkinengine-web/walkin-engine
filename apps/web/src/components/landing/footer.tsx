import Link from 'next/link';
import { Wordmark } from './icons';
import { FOOTER_COLUMNS } from './data';

export function Footer() {
  return (
    <footer className="bg-wink-black py-12 text-neutral-300">
      <div className="wink-container">
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-5">
          <div className="col-span-2 sm:col-span-3 lg:col-span-1">
            <Wordmark dark />
            <p className="mt-3 max-w-[200px] text-[12px] leading-relaxed text-neutral-400">
              Help your local business win more customers.
            </p>
          </div>

          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title}>
              <h3 className="text-[13px] font-extrabold text-white">{col.title}</h3>
              <ul className="mt-3 space-y-2">
                {col.links.map((l) => (
                  <li key={l.label}>
                    <Link
                      href={l.href}
                      className="text-[13px] font-medium text-neutral-400 transition-colors hover:text-wink-lime"
                    >
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-10 flex flex-col gap-4 border-t border-white/10 pt-6 text-[12px] text-neutral-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 WalkIn Engine. All rights reserved.</p>
          <p>Built to help local businesses grow. Sample figures on this page are illustrative.</p>
        </div>
      </div>
    </footer>
  );
}
