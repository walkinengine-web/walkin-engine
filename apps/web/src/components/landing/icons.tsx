/**
 * WalkIn Engine — landing icon set.
 * Inlined from `public/assets/icons/*.svg` (the design asset pack). All icons
 * are stroke-based `currentColor` SVGs so each call site can recolor them via
 * text color / className. Sizing is controlled by `className` (e.g. `h-6 w-6`).
 */
import type { SVGProps, ReactNode, JSX } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

function base(props: IconProps, children: ReactNode) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={true}
      {...props}
    >
      {children}
    </svg>
  );
}

export const PawIcon = (p: IconProps) =>
  base(p, <><ellipse cx="12" cy="16" rx="6" ry="5" /><ellipse cx="5" cy="9" rx="2" ry="3" /><ellipse cx="10" cy="6" rx="2" ry="3" /><ellipse cx="16" cy="6" rx="2" ry="3" /><ellipse cx="20" cy="9" rx="2" ry="3" /></>);

export const MapPinIcon = (p: IconProps) =>
  base(p, <><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></>);
export const StarIcon = (p: IconProps) =>
  base(p, <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z" />);

export const ChartIcon = (p: IconProps) =>
  base(p, <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />);

export const SearchIcon = (p: IconProps) =>
  base(p, <><circle cx="11" cy="11" r="7" /><path d="m16 16 5 5" /></>);

export const MegaphoneIcon = (p: IconProps) =>
  base(p, <><path d="m3 11 18-7v16L3 13v-2Z" /><path d="m7 14 2 7h4l-2-6M21 10h2M21 14h2" /></>);

export const TargetIcon = (p: IconProps) =>
  base(p, <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /><path d="m16 8 5-5" /></>);

export const GlobeIcon = (p: IconProps) =>
  base(p, <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></>);

export const LayersIcon = (p: IconProps) =>
  base(p, <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5M3 16l9 5 9-5" /></>);

export const ShieldCheckIcon = (p: IconProps) =>
  base(p, <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m8 12 3 3 5-6" /></>);

export const CheckIcon = (p: IconProps) =>
  base(p, <path d="m5 12 4 4L19 6" />);

export const ChevronRightIcon = (p: IconProps) =>
  base(p, <path d="m9 18 6-6 6-6" />);

export const ChevronLeftIcon = (p: IconProps) =>
  base(p, <path d="m15 18-6-6 6-6" />);

export const ChevronDownIcon = (p: IconProps) =>
  base(p, <path d="m6 9 6 6 6-6" />);

export const MenuIcon = (p: IconProps) =>
  base(p, <path d="M4 6h16M4 12h16M4 18h16" />);

export const UserIcon = (p: IconProps) =>
  base(p, <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>);

export const MessageCircleIcon = (p: IconProps) =>
  base(p, <path d="M21 11.5a8.5 8.5 0 0 1-9 8.5 9 9 0 0 1-4-.9L3 21l1.9-4A8.5 8.5 0 1 1 21 11.5Z" />);

export const CalendarIcon = (p: IconProps) =>
  base(p, <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>);

export const SettingsIcon = (p: IconProps) =>
  base(p, <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4 1.4-1.1a8 8 0 0 0 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a8 8 0 0 0 0 2Z" /></>);

export const StorefrontIcon = (p: IconProps) =>
  base(p, <><path d="M3 10h18l-2-7H5l-2 7Z" /><path d="M5 10v11h14V10M9 21v-6h6v6M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" /></>);

export const TrophyIcon = (p: IconProps) =>
  base(p, <><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" /><path d="M7 6H4v2a4 4 0 0 0 4 4M17 6h3v2a4 4 0 0 1-4 4" /></>);

export const PlayIcon = (p: IconProps) =>
  base(p, <path d="m8 5 12 7-12 7V5Z" />);

/**
 * String-keyed icon map so the data file can reference icons by name.
 * 'bot' (no paw/robot in the icon set) falls back to the target icon.
 */
export const SECTION_ICONS: Record<string, (p: IconProps) => JSX.Element> = {
  shield: ShieldCheckIcon,
  bolt: CheckIcon,
  layers: LayersIcon,
  globe: GlobeIcon,
  search: SearchIcon,
  trophy: TrophyIcon,
  star: StarIcon,
  megaphone: MegaphoneIcon,
  settings: SettingsIcon,
  chart: ChartIcon,
  target: TargetIcon,
  storefront: StorefrontIcon,
  user: UserIcon,
  message: MessageCircleIcon,
  calendar: CalendarIcon,
  paw: PawIcon,
  play: PlayIcon,
  bot: TargetIcon,
};

/** The WalkIn Engine wordmark (W-in-a-lime-tile + wordmark) from the pack. */
export function Wordmark({ className = '', dark = false }: { className?: string; dark?: boolean }) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`} style={{ color: dark ? '#fff' : '#11130E' }}>
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl" style={{ background: '#C6F432' }}>
        <svg viewBox="0 0 50 50" className="h-9 w-9" aria-hidden>
          <rect x="0" y="5" width="50" height="50" rx="13" fill="#C6F432" />
          <path d="M11 18l5 25h7l4-14 4 14h7l5-25h-8l-2 13-4-13h-5l-4 13-2-13z" fill="#10130C" />
        </svg>
      </span>
      <span className="text-xl font-extrabold tracking-tight" style={{ color: dark ? '#fff' : '#11130E' }}>
        WalkIn Engine
      </span>
    </div>
  );
}
