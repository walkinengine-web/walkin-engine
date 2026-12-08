import Link from 'next/link';
import '../components/landing/landing.css';
import { Header } from '@/components/landing/header';
import { Footer } from '@/components/landing/footer';
import { Mascot } from '@/components/landing/mascot';
import { ChevronRightIcon } from '@/components/landing/icons';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-white text-wink-ink">
      <Header />
      <main className="wink-container flex min-h-[60vh] flex-col items-center justify-center py-16 text-center">
        <Mascot pose="hero" className="mb-6 h-40 w-40" />
        <p className="wink-eyebrow mb-3">Error 404</p>
        <h1 className="wink-h2 text-3xl sm:text-4xl">
          This page wandered off the map.
        </h1>
        <p className="mt-3 max-w-md text-[15px] leading-relaxed text-neutral-600">
          The link you followed does not exist — maybe it moved, or was typed wrong. Let&apos;s get
          you back on track.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/" className="wink-btn">
            Go to the home page
            <ChevronRightIcon className="h-4 w-4" />
          </Link>
          <Link href="/faq" className="wink-btn-ghost">
            Visit the FAQ
          </Link>
          <Link href="/contact" className="wink-btn-ghost">
            Contact us
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
