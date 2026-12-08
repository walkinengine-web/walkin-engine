'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { ChevronRight, Home } from 'lucide-react';

type Crumb = { label: string; href?: string; icon?: any };

const BREADCRUMB_MAP: Record<string, { label: string; parent?: string; icon?: any }> = {
  '/app': { label: 'Home', icon: Home },
  '/app/walkin-ai': { label: 'WALKIN AI', parent: '/app' },
  '/app/gbp': { label: 'GBP Manager', parent: '/app' },
  '/app/growth': { label: 'Growth', parent: '/app' },
  '/app/reviews': { label: 'Reviews', parent: '/app' },
  '/app/posts': { label: 'Posts', parent: '/app' },
  '/app/leads': { label: 'Leads & CRM', parent: '/app' },
  '/app/rankings': { label: 'Local Rankings', parent: '/app' },
  '/app/competitors': { label: 'Competitors', parent: '/app' },
  '/app/reports': { label: 'Reports', parent: '/app' },
  '/app/billing': { label: 'Billing', parent: '/app' },
  '/app/settings': { label: 'Settings', parent: '/app' },
};

const TAB_LABELS: Record<string, string> = {
  reviews: 'Reviews',
  seo: 'SEO',
  posts: 'Posts',
  leads: 'Leads',
  competitors: 'Competitors',
};

const SETTINGS_TABS: Record<string, string> = {
  profile: 'Profile',
  integrations: 'Integrations',
  plan: 'Plan',
  team: 'Team',
};

export function Breadcrumbs() {
  const pathname = usePathname();

  const [basePath, query] = pathname.split('?');
  const tab = new URLSearchParams(query).get('tab');

  const base = BREADCRUMB_MAP[basePath];
  if (!base) return null;

  const crumbs: Crumb[] = [{ label: 'Home', href: '/app', icon: Home }];

  if (base.parent) {
    const crumb: Crumb = { label: base.label, href: basePath };
    if (base.icon) crumb.icon = base.icon;
    crumbs.push(crumb);
  }

  if (tab) {
    let tabLabel = TAB_LABELS[tab];
    if (!tabLabel && basePath === '/app/settings') {
      tabLabel = SETTINGS_TABS[tab];
    }
    if (tabLabel) {
      crumbs.push({ label: tabLabel });
    }
  }

  return (
    <nav className="flex items-center gap-1 text-xs text-muted-foreground mb-4">
      {crumbs.map((crumb, i) => {
        const isLast = i === crumbs.length - 1;
        return (
          <span key={i} className="flex items-center gap-1">
            {i > 0 && <ChevronRight size={12} />}
            {isLast || !crumb.href ? (
              <span className={isLast ? 'font-medium text-foreground' : ''}>{crumb.label}</span>
            ) : (
              <Link href={crumb.href} className="hover:text-foreground transition-colors flex items-center gap-1">
                {crumb.icon && <crumb.icon size={12} />}
                {crumb.label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
