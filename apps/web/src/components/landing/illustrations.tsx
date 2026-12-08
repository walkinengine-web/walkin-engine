'use client';

import type { ReactNode } from 'react';

/**
 * Illustrations — crisp inline-SVG art that replaces the low-res raster
 * placeholders for the pieces that are better built in code:
 *   - WorkflowArt      : the four "How It Works" step scenes
 *   - IndustryArt      : a flat scene per industry (replaces the photo crops)
 *   - VideoBannerArt   : the decorative dashboard mockup behind the final CTA
 *
 * All on-brand (lime #C6F432, orange #FF7A1A, cream, ink) with a soft 2.5D
 * finish. Each card/scene is a self-contained "asset" so they can be swapped
 * for ChatGPT photos later by pointing the components back at <img> if needed.
 */

const C = {
  lime: '#C6F432',
  limeText: '#8DBB00',
  orange: '#FF7A1A',
  ink: '#11130E',
  cream: '#F4F6EE',
  panel: '#E4E9DB',
};

/* ── Shared soft card frame (tinted bg + faint dots + two accent blobs) ── */
function Scene({
  tint = C.cream,
  accent = C.lime,
  children,
}: {
  tint?: string;
  accent?: string;
  children?: ReactNode;
}) {
  return (
    <>
      <rect x="0" y="0" width="200" height="250" rx="18" fill={tint} />
      {/* faint dot texture */}
      <g fill={C.ink} opacity="0.05">
        {[...Array(40)].map((_, i) => (
          <circle key={i} cx={16 + (i % 6) * 32} cy={20 + Math.floor(i / 6) * 42} r="1.6" />
        ))}
      </g>
      {/* soft accent blobs */}
      <circle cx="170" cy="40" r="46" fill={accent} opacity="0.14" />
      <circle cx="34" cy="220" r="52" fill={accent} opacity="0.12" />
      <circle cx="176" cy="212" r="26" fill={C.orange} opacity="0.12" />
      {children}
    </>
  );
}

/* A rounded emblem chip holding a glyph, plus a small accent badge. */
function Emblem({ glyph, accent = C.orange }: { glyph: React.ReactNode; accent?: string }) {
  return (
    <g>
      <rect x="64" y="86" width="72" height="72" rx="20" fill="#ffffff" stroke={C.panel} strokeWidth="2" />
      <g transform="translate(86 108)">{glyph}</g>
      <circle cx="132" cy="142" r="12" fill={accent} />
      <path d="M132 136v12M126 142h12" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
    </g>
  );
}

/* ── HOW IT WORKS — four step scenes ─────────────────────────────── */
type Step = 'connect' | 'understand' | 'discover' | 'take_action';

export function WorkflowArt({ step }: { step: Step }) {
  const common = (
    <g>
      <rect x="18" y="60" width="164" height="130" rx="16" fill="#ffffff" stroke={C.panel} strokeWidth="2" />
      <rect x="18" y="60" width="164" height="26" rx="13" fill={C.lime} opacity="0.35" />
    </g>
  );
  return (
    <svg viewBox="0 0 200 250" className="h-full w-full" role="img" aria-label={`How it works: ${step}`} fill="none">
      <Scene tint={C.cream} accent={C.lime} />
      {common}
      {step === 'connect' && (
        <g>
          <circle cx="66" cy="140" r="22" fill="#fff" stroke={C.lime} strokeWidth="3" />
          <path d="M56 140h20M66 130v20M56 132l20 16M76 132l-20 16" stroke={C.limeText} strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="134" cy="140" r="22" fill="#fff" stroke={C.orange} strokeWidth="3" />
          <path d="M124 150a14 14 0 0 1 20 0M128 144a9 9 0 0 1 12 0" stroke={C.orange} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M88 140h24" stroke={C.lime} strokeWidth="3" strokeDasharray="4 4" strokeLinecap="round" />
        </g>
      )}
      {step === 'understand' && (
        <g>
          <rect x="40" y="104" width="44" height="34" rx="12" fill="#fff" stroke={C.lime} strokeWidth="3" />
          <circle cx="54" cy="121" r="4" fill={C.lime} />
          <circle cx="70" cy="121" r="4" fill={C.lime} />
          <path d="M118 108a18 18 0 1 1-6 34 22 22 0 0 0 6-34Z" fill="none" stroke={C.orange} strokeWidth="3" strokeLinejoin="round" />
          <circle cx="120" cy="126" r="12" fill="none" stroke={C.orange} strokeWidth="3" />
          <path d="M129 135l9 9" stroke={C.orange} strokeWidth="3" strokeLinecap="round" />
          <path d="M132 150l6 6" stroke={C.orange} strokeWidth="3" strokeLinecap="round" />
        </g>
      )}
      {step === 'discover' && (
        <g>
          <path d="M70 108c0-10 16-10 16 0 0 8-8 8-8 14M78 132v0" stroke={C.orange} strokeWidth="3" strokeLinecap="round" fill="none" />
          <circle cx="78" cy="150" r="6" fill="none" stroke={C.orange} strokeWidth="3" />
          <g>
            <circle cx="132" cy="140" r="18" fill="none" stroke={C.lime} strokeWidth="3" />
            <circle cx="132" cy="140" r="6" fill={C.lime} />
            <path d="M132 122v-6M150 140h6" stroke={C.lime} strokeWidth="3" strokeLinecap="round" />
          </g>
          <path d="M150 172l8-8m0 8v-8m0 8h-8" stroke={C.lime} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}
      {step === 'take_action' && (
        <g>
          {[150, 132, 118].map((y, i) => (
            <g key={i}>
              <rect x="44" y={y} width="6" height="6" rx="2" fill={i === 0 ? C.lime : C.panel} />
              <rect x="56" y={y + 1} width={70 - i * 14} height="4" rx="2" fill={i === 0 ? C.lime : C.panel} />
            </g>
          ))}
          <g>
            <rect x="120" y="150" width="10" height="30" rx="3" fill={C.lime} opacity="0.55" />
            <rect x="134" y="140" width="10" height="40" rx="3" fill={C.lime} opacity="0.8" />
            <rect x="148" y="130" width="10" height="50" rx="3" fill={C.orange} />
          </g>
        </g>
      )}
    </svg>
  );
}

/* ── INDUSTRIES — one flat scene per industry ────────────────────── */
export function IndustryArt({ label }: { label: string }) {
  let glyph: React.ReactNode = <circle cx="0" cy="0" r="10" />;
  let accent = C.orange;
  switch (label) {
    case 'Salons & Spas':
      accent = C.orange;
      glyph = (
        <>
          <circle cx="-8" cy="-6" r="4" stroke={C.ink} strokeWidth="2.4" />
          <circle cx="8" cy="-6" r="4" stroke={C.ink} strokeWidth="2.4" />
          <path d="M-5-3 9 9M9-3-5 9M-8 9l16-18M8 9L-8-9" stroke={C.ink} strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
      break;
    case 'Restaurants & Cafes':
      accent = C.orange;
      glyph = (
        <>
          <path d="M-12-2h24l-3 14a4 4 0 0 1-4 3h-10a4 4 0 0 1-4-3z" stroke={C.ink} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M-4-8v-4M4-8v-4M0-10v-2" stroke={C.ink} strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
      break;
    case 'Clinics & Healthcare':
      accent = C.limeText;
      glyph = <path d="M-4-12h8v8h8v8h-8v8h-8v-8h-8v-8h8z" fill={C.ink} />;
      break;
    case 'Retail Stores':
      accent = C.limeText;
      glyph = (
        <>
          <path d="M-10-4h20v14a2 2 0 0 1-2 2h-16a2 2 0 0 1-2-2z" stroke={C.ink} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M-4-4a4 4 0 0 1 8 0" stroke={C.ink} strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
      break;
    case 'Pet Care & Grooming':
      accent = C.orange;
      glyph = (
        <>
          <ellipse cx="0" cy="8" rx="8" ry="6" fill={C.ink} />
          <circle cx="-9" cy="-4" r="3" fill={C.ink} />
          <circle cx="-3" cy="-8" r="3" fill={C.ink} />
          <circle cx="3" cy="-8" r="3" fill={C.ink} />
          <circle cx="9" cy="-4" r="3" fill={C.ink} />
        </>
      );
      break;
    case 'Fitness & Gyms':
      accent = C.orange;
      glyph = (
        <>
          <path d="M-4-10v20M4-10v20" stroke={C.ink} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M-12-4h8M-12 4h8M4-4h8M4 4h8" stroke={C.ink} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M0-4h8" stroke={C.ink} strokeWidth="2.6" strokeLinecap="round" />
        </>
      );
      break;
    case 'Home Services':
      accent = C.limeText;
      glyph = (
        <>
          <path d="M-11 0 0-10 11 0M-8 0v10h16V0" stroke={C.ink} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M2 6a4 4 0 0 1 5-5" stroke={C.orange} strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
      break;
    case 'Professional Services':
    case 'Agencies':
      accent = C.orange;
      glyph = (
        <>
          <rect x="-12" y="-6" width="24" height="16" rx="3" stroke={C.ink} strokeWidth="2.4" />
          <path d="M-4-6v-3h8v3M-12 2h24" stroke={C.ink} strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
      break;
    case 'Multi-Location':
      accent = C.limeText;
      glyph = (
        <>
          <path d="M0-11a8 8 0 0 1 8 8c0 6-8 12-8 12S-8 7-8 7a8 8 0 0 1 8-8z" stroke={C.ink} strokeWidth="2.4" strokeLinejoin="round" />
          <circle cx="0" cy="-3" r="3" fill={C.orange} />
        </>
      );
      break;
    default:
      accent = C.lime;
  }
  return (
    <svg viewBox="0 0 200 250" className="h-full w-full" role="img" aria-label={label} fill="none">
      <Scene
        tint={label === 'Clinics & Healthcare' ? '#EAF7F0' : label === 'Restaurants & Cafes' ? '#FFF1E7' : label === 'Pet Care & Grooming' ? '#FFF3DE' : C.cream}
        accent={accent}
      >
        <Emblem glyph={glyph} accent={accent} />
      </Scene>
    </svg>
  );
}

/* ── FINAL CTA — decorative dashboard mockup (was the video banner PNG) */
export function VideoBannerArt() {
  return (
    <svg viewBox="0 0 420 240" className="h-full w-full" role="img" aria-label="Product dashboard preview" fill="none">
      <rect x="20" y="20" width="380" height="200" rx="18" fill="#fff" stroke={C.panel} strokeWidth="2" />
      <rect x="20" y="20" width="380" height="34" rx="18" fill={C.lime} opacity="0.35" />
      <circle cx="40" cy="37" r="4" fill={C.orange} />
      <circle cx="54" cy="37" r="4" fill={C.limeText} />
      <circle cx="68" cy="37" r="4" fill={C.panel} />
      {/* tiles */}
      <rect x="44" y="70" width="120" height="60" rx="10" fill={C.cream} />
      <rect x="176" y="70" width="120" height="60" rx="10" fill={C.cream} />
      <rect x="308" y="70" width="80" height="60" rx="10" fill={C.cream} />
      <path d="M60 112l20-14 18 10 20-20 18 8" stroke={C.limeText} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M192 108v-18M210 112v-28M228 110v-22M246 96v-8" stroke={C.orange} strokeWidth="6" strokeLinecap="round" />
      {/* chart */}
      <rect x="44" y="146" width="344" height="60" rx="10" fill={C.cream} />
      <path d="M60 190c30-10 50-30 80-24s50-14 90-20 90 4 120-8" stroke={C.lime} strokeWidth="4" strokeLinecap="round" />
      <circle cx="350" cy="138" r="10" fill={C.lime} />
      <path d="M347 138l3 3 5-6" stroke={C.ink} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
