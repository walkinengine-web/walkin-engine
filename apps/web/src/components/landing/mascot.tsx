'use client';

/**
 * Mascot — WalkIn Engine robot, premium inline-SVG mascot.
 * Two poses:
 *   'hero'        → holds a laptop showing a growth chart
 *   'celebrating' → arms up + subtle confetti
 *
 * Animated parts (CSS classes in landing.css):
 *   .wink-mascot-float   / .wink-mascot-float-slow  → body float
 *   .wink-mascot-blink                                    → eyes blink
 *   .wink-laptop-glow                                       → laptop screen pulse
 *   .wink-confetti                                          → confetti drift
 */

type Pose = 'hero' | 'celebrating';

/* Confetti particles — small, offset, varied delays so they look organic */
const CONFETTI = [
  { x: 46,  y: 64,  r: -25, s: '#C6F432', size: 5, d: '0.0s' },
  { x: 174, y: 58,  r: 18,  s: '#FF7A1A', size: 5, d: '0.5s' },
  { x: 160, y: 92,  r: -30, s: '#C6F432', size: 4, d: '0.9s' },
  { x: 58,  y: 100, r: 22,  s: '#FF7A1A', size: 4, d: '1.3s' },
  { x: 110, y: 40,  r: 0,   s: '#8DBB00', size: 5, d: '0.7s' },
  { x: 92,  y: 50,  r: 35,  s: '#C6F432', size: 3, d: '1.6s' },
];

export function Mascot({ pose = 'hero', className = '' }: { pose?: Pose; className?: string }) {
  const floatCls = pose === 'hero' ? 'wink-mascot-float' : 'wink-mascot-float-slow';

  return (
    <svg
      viewBox="0 0 220 244"
      className={className}
      role="img"
      aria-label={
        pose === 'hero'
          ? 'WalkIn Engine robot mascot with its growth dashboard'
          : 'WALKIN AI, your Chief Growth Officer'
      }
      fill="none"
    >
      <defs>
        {/* Shell gradient: warm white, shaded bottom-right (3D feel) */}
        <linearGradient id="mkShell" x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.45" stopColor="#F2F4E8" />
          <stop offset="0.8" stopColor="#DEE2D2" />
          <stop offset="1" stopColor="#C9CDB8" />
        </linearGradient>

        {/* Bottom shading overlay — sells the 3D depth */}
        <linearGradient id="mkShade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.4" stopColor="#11130E" stopOpacity="0" />
          <stop offset="1" stopColor="#11130E" stopOpacity="0.16" />
        </linearGradient>

        {/* Glossy specular highlight (soft white blob, upper-left) */}
        <radialGradient id="mkGloss" cx="0.35" cy="0.18" r="0.85">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.85" />
          <stop offset="0.45" stopColor="#FFFFFF" stopOpacity="0.18" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>

        {/* Top shine: soft white wash on head/body upper region */}
        <linearGradient id="mkShine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.55" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>

        {/* Eye: lime radial gradient, brighter at top-center */}
        <radialGradient id="mkEye" cx="0.5" cy="0.35" r="0.55">
          <stop offset="0" stopColor="#DFFF4A" />
          <stop offset="0.55" stopColor="#C6F432" />
          <stop offset="1" stopColor="#7DA800" />
        </radialGradient>

        {/* Eye outer soft glow */}
        <radialGradient id="mkEyeGlow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0.3" stopColor="#C6F432" stopOpacity="0.38" />
          <stop offset="1" stopColor="#C6F432" stopOpacity="0" />
        </radialGradient>

        {/* Laptop dark screen */}
        <linearGradient id="mkLamp" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1E2018" />
          <stop offset="1" stopColor="#0E100A" />
        </linearGradient>

        {/* Ear gradient (slightly darker than head) */}
        <linearGradient id="mkEar" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F2F4E8" />
          <stop offset="1" stopColor="#C9CDBF" />
        </linearGradient>
      </defs>

      {/* ── Ground shadow (static, body floats above it) ── */}
      <ellipse cx="110" cy="238" rx="50" ry="7" fill="rgba(17,19,14,0.13)" />

      <g className={floatCls}>
        {/* ── Confetti (celebrating only) ── */}
        {pose === 'celebrating' &&
          CONFETTI.map((c, i) => (
            <g key={i} className="wink-confetti" style={{ animationDelay: c.d }}>
              <rect
                x={-c.size / 2}
                y={-c.size / 2}
                width={c.size}
                height={c.size}
                rx={Math.round(c.size / 3)}
                fill={c.s}
                transform={`translate(${c.x} ${c.y}) rotate(${c.r})`}
              />
            </g>
          ))}

        {/* ── Antenna ── */}
        <line x1="110" y1="22" x2="110" y2="33" stroke="#C9CDBF" strokeWidth="3" strokeLinecap="round" />
        <circle cx="110" cy="18" r="7" fill="#C6F432" />
        <circle cx="110" cy="18" r="11" fill="#C6F432" opacity="0.22" />
        <circle cx="108" cy="16" r="2.5" fill="#E8FF86" opacity="0.9" />

        {/* ── Ears ── */}
        <rect x="34" y="62" width="14" height="30" rx="7" fill="url(#mkEar)" stroke="#C0C4B4" strokeWidth="1" />
        <rect x="172" y="62" width="14" height="30" rx="7" fill="url(#mkEar)" stroke="#C0C4B4" strokeWidth="1" />

        {/* ── Head shell ── */}
        <rect x="44" y="34" width="132" height="92" rx="36" fill="url(#mkShell)" stroke="#C4C8B8" strokeWidth="1.5" />
        {/* Top shine on head */}
        <rect x="52" y="38" width="116" height="36" rx="18" fill="url(#mkShine)" />
        {/* 3D bottom shading (depth) */}
        <rect x="44" y="34" width="132" height="92" rx="36" fill="url(#mkShade)" />
        {/* Glossy specular highlight (upper-left) */}
        <ellipse cx="78" cy="56" rx="30" ry="18" fill="url(#mkGloss)" />

        {/* ── Faceplate (dark visor) ── */}
        <rect x="60" y="50" width="100" height="62" rx="22" fill="#14160F" />
        {/* Subtle inner rim on faceplate */}
        <rect x="64" y="54" width="92" height="54" rx="18" fill="none" stroke="#2A2D22" strokeWidth="1.5" />

        {/* ── Eye glows (soft outer halo) ── */}
        <circle cx="88" cy="78" r="22" fill="url(#mkEyeGlow)" />
        <circle cx="132" cy="78" r="22" fill="url(#mkEyeGlow)" />

        {/* ── Eyes (blinkable group) ── */}
        <g className="wink-mascot-blink">
          <rect x="80" y="60" width="16" height="34" rx="8" fill="url(#mkEye)" />
          <rect x="124" y="60" width="16" height="34" rx="8" fill="url(#mkEye)" />
          {/* Bright specular highlight */}
          <circle cx="86" cy="66" r="3" fill="#F5FFC8" opacity="0.85" />
          <circle cx="130" cy="66" r="3" fill="#F5FFC8" opacity="0.85" />
        </g>

        {/* ── Smile ── */}
        <path d="M96 98 Q110 106 124 98" stroke="#C6F432" strokeWidth="3" strokeLinecap="round" fill="none" />

        {/* ── Neck ── */}
        <rect x="100" y="128" width="20" height="10" rx="5" fill="#C9CDBF" />

        {/* ── Body shell ── */}
        <rect x="58" y="136" width="104" height="82" rx="28" fill="url(#mkShell)" stroke="#C4C8B8" strokeWidth="1.5" />
        {/* Body top shine */}
        <rect x="64" y="140" width="92" height="28" rx="14" fill="url(#mkShine)" />
        {/* 3D bottom shading (depth) */}
        <rect x="58" y="136" width="104" height="82" rx="28" fill="url(#mkShade)" />
        {/* Glossy specular highlight */}
        <ellipse cx="84" cy="152" rx="24" ry="14" fill="url(#mkGloss)" />

        {/* ── Chest panel ── */}
        <rect x="82" y="148" width="56" height="52" rx="14" fill="#F4F6EE" stroke="#D0D4C6" strokeWidth="1.5" />
        {/* W logo */}
        <g transform="translate(97 158) scale(0.55)">
          <path
            d="M11 18l5 25h7l4-14 4 14h7l5-25h-8l-2 13-4-13h-5l-4 13-2-13z"
            fill="#C6F432"
          />
        </g>
        {/* Status dots on chest panel */}
        <circle cx="98" cy="196" r="2.5" fill="#C6F432" />
        <circle cx="110" cy="196" r="2.5" fill="#FF7A1A" />
        <circle cx="122" cy="196" r="2.5" fill="#8DBB00" />

        {/* ── Feet ── */}
        <rect x="76" y="218" width="28" height="14" rx="7" fill="#C9CDBF" />
        <rect x="116" y="218" width="28" height="14" rx="7" fill="#C9CDBF" />

        {pose === 'hero' ? (
          <>
            {/* ── Arms (holding laptop, slightly angled inward) ── */}
            <line x1="62" y1="156" x2="84" y2="198" stroke="#DDE0D2" strokeWidth="15" strokeLinecap="round" />
            <line x1="158" y1="156" x2="136" y2="198" stroke="#DDE0D2" strokeWidth="15" strokeLinecap="round" />

            {/* ── Laptop ── */}
            <g transform="rotate(-3 110 206)">
              <rect x="80" y="172" width="60" height="42" rx="7" fill="url(#mkLamp)" stroke="#2A2D22" strokeWidth="1.5" />
              <rect x="86" y="177" width="48" height="32" rx="4" fill="#0B0E08" />
              {/* Growth chart bars on screen */}
              <g className="wink-laptop-glow">
                <rect x="92" y="199" width="6" height="8"  rx="1.5" fill="#C6F432" opacity="0.45" />
                <rect x="101" y="194" width="6" height="13" rx="1.5" fill="#C6F432" opacity="0.7" />
                <rect x="110" y="189" width="6" height="18" rx="1.5" fill="#C6F432" />
                <rect x="119" y="185" width="6" height="22" rx="1.5" fill="#FF7A1A" />
                {/* Trend line overlay */}
                <path d="M92 204 L102 198 L112 193 L127 188" stroke="#F5FFC8" strokeWidth="1.5" strokeLinecap="round" fill="none" />
              </g>
              {/* Laptop base */}
              <rect x="76" y="212" width="68" height="9" rx="4.5" fill="#2A2D22" />
              {/* Hands */}
              <circle cx="84" cy="206" r="9" fill="#C9CDBF" />
              <circle cx="136" cy="206" r="9" fill="#C9CDBF" />
            </g>
          </>
        ) : (
          <>
            {/* ── Arms up in a V ── */}
            <line x1="62" y1="156" x2="40" y2="116" stroke="#DDE0D2" strokeWidth="15" strokeLinecap="round" />
            <line x1="158" y1="156" x2="180" y2="116" stroke="#DDE0D2" strokeWidth="15" strokeLinecap="round" />
            {/* Hand ends */}
            <circle cx="40" cy="116" r="9" fill="#C9CDBF" />
            <circle cx="180" cy="116" r="9" fill="#C9CDBF" />
          </>
        )}
      </g>
    </svg>
  );
}
