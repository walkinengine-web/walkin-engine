'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronRightIcon, CheckIcon } from '@/components/landing/icons';

type Status = 'idle' | 'sending' | 'sent';

export function ContactForm() {
  const [status, setStatus] = useState<Status>('idle');

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // No backend endpoint yet — simulate the request and confirm.
    // Wire this to the support/lead API when it lands.
    setStatus('sending');
    setTimeout(() => setStatus('sent'), 600);
  }

  if (status === 'sent') {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-[#e5e9dc] bg-wink-soft p-10 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-wink-lime">
          <CheckIcon className="h-6 w-6 text-wink-ink" />
        </span>
        <h3 className="mt-4 text-lg font-extrabold text-wink-ink">Message sent</h3>
        <p className="mt-1 max-w-sm text-[14px] text-neutral-600">
          Thanks for reaching out. We&apos;ll get back to you within one business day.
        </p>
        <button
          type="button"
          onClick={() => setStatus('idle')}
          className="mt-5 text-[13px] font-bold text-wink-lime2 hover:underline"
        >
          Send another message
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="wink-card space-y-4 p-6 sm:p-8"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block text-[13px] font-semibold text-wink-ink">
          Name
          <input
            required
            type="text"
            placeholder="Your name"
            className="mt-1.5 w-full rounded-xl border border-[#d9dfd0] bg-white px-3.5 py-2.5 text-[14px] outline-none transition-colors placeholder:text-neutral-400 focus:border-wink-lime2"
          />
        </label>
        <label className="block text-[13px] font-semibold text-wink-ink">
          Work email
          <input
            required
            type="email"
            placeholder="you@business.com"
            className="mt-1.5 w-full rounded-xl border border-[#d9dfd0] bg-white px-3.5 py-2.5 text-[14px] outline-none transition-colors placeholder:text-neutral-400 focus:border-wink-lime2"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block text-[13px] font-semibold text-wink-ink">
          Business name <span className="font-normal text-neutral-400">(optional)</span>
          <input
            type="text"
            placeholder="e.g. Aarohi Salon"
            className="mt-1.5 w-full rounded-xl border border-[#d9dfd0] bg-white px-3.5 py-2.5 text-[14px] outline-none transition-colors placeholder:text-neutral-400 focus:border-wink-lime2"
          />
        </label>
        <label className="block text-[13px] font-semibold text-wink-ink">
          I&apos;m most interested in
          <select
            defaultValue="sales"
            className="mt-1.5 w-full rounded-xl border border-[#d9dfd0] bg-white px-3.5 py-2.5 text-[14px] outline-none transition-colors focus:border-wink-lime2"
          >
            <option value="sales">Getting started / sales</option>
            <option value="support">Support on my account</option>
            <option value="pilot">Joining the paid pilot</option>
            <option value="partnership">Partnership</option>
          </select>
        </label>
      </div>

      <label className="block text-[13px] font-semibold text-wink-ink">
        How can we help?
        <textarea
          required
          rows={4}
          placeholder="Tell us a little about your business and what you need."
          className="mt-1.5 w-full resize-y rounded-xl border border-[#d9dfd0] bg-white px-3.5 py-2.5 text-[14px] outline-none transition-colors placeholder:text-neutral-400 focus:border-wink-lime2"
        />
      </label>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12px] text-neutral-400">
          Prefer email? <a className="font-semibold text-wink-lime2 underline underline-offset-2" href="mailto:support@walkin.engine">support@walkin.engine</a>
        </p>
        <button
          type="submit"
          disabled={status === 'sending'}
          className="wink-btn disabled:cursor-not-allowed disabled:opacity-60"
        >
          {status === 'sending' ? 'Sending…' : 'Send message'}
          <ChevronRightIcon className="h-4 w-4" />
        </button>
      </div>

      <p className="text-[11px] leading-snug text-neutral-400">
        By submitting, you agree to our{' '}
        <Link href="/terms" className="underline underline-offset-2">
          Terms
        </Link>{' '}
        and{' '}
        <Link href="/privacy-policy" className="underline underline-offset-2">
          Privacy Policy
        </Link>
        .
      </p>
    </form>
  );
}
