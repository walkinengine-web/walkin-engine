'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { useState } from 'react';
import { useAuth } from '@/lib/auth-provider';
import {
  LayoutDashboard,
  TrendingUp,
  BarChart3,
  Settings,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Menu,
  Bot,
  MapPin,
  MessageSquare,
  FileText,
  Users,
  Trophy,
  CreditCard,
  Puzzle,
} from 'lucide-react';

const GROUPS: Array<{ label: string; items: Array<{ id: string; label: string; icon: any; href: string }> }> = [
  {
    label: 'MAIN',
    items: [
      { id: 'home', label: 'Dashboard', icon: LayoutDashboard, href: '/app' },
      { id: 'walkin-ai', label: 'WALKIN AI', icon: Bot, href: '/app/walkin-ai' },
      { id: 'gbp', label: 'GBP Manager', icon: MapPin, href: '/app/gbp' },
      { id: 'growth', label: 'Growth', icon: TrendingUp, href: '/app/growth' },
    ],
  },
  {
    label: 'MANAGE',
    items: [
      { id: 'reviews', label: 'Reviews', icon: MessageSquare, href: '/app/reviews' },
      { id: 'posts', label: 'Posts', icon: FileText, href: '/app/posts' },
      { id: 'leads', label: 'Leads & CRM', icon: Users, href: '/app/leads' },
      { id: 'rankings', label: 'Local Rankings', icon: Trophy, href: '/app/rankings' },
      { id: 'competitors', label: 'Competitors', icon: BarChart3, href: '/app/competitors' },
    ],
  },
  {
    label: 'ACCOUNT',
    items: [
      { id: 'integrations', label: 'Integrations', icon: Puzzle, href: '/app/settings?tab=integrations' },
      { id: 'billing', label: 'Billing', icon: CreditCard, href: '/app/billing' },
      { id: 'reports', label: 'Reports', icon: FileText, href: '/app/reports' },
      { id: 'settings', label: 'Settings', icon: Settings, href: '/app/settings' },
    ],
  },
];

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const { user } = useAuth();

  return (
    <>
      {/* Mobile hamburger button */}
      <button
        onClick={() => setMobileOpen(!mobileOpen)}
        className="fixed top-4 left-4 z-50 rounded-md bg-secondary/80 p-2 md:hidden"
        aria-label="Toggle menu"
      >
        <Menu size={20} />
      </button>

      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={cn(
          'flex flex-col border-r border-border bg-secondary/40 transition-all duration-300 z-50',
          collapsed ? 'w-16' : 'w-64',
          'fixed md:relative h-full',
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        )}
      >
        <div className={cn('flex items-center justify-between border-b border-border p-4', collapsed && 'justify-center')}>
          {!collapsed && (
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground font-black">W</div>
              <div>
                <h1 className="text-sm font-bold leading-tight">WalkIn Engine</h1>
                <p className="text-xs text-muted-foreground">Growth Workspace</p>
              </div>
            </div>
          )}
          <button onClick={() => setCollapsed(!collapsed)} className="hidden md:flex rounded p-1 hover:bg-accent/40" aria-label="Toggle sidebar">
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
          <button onClick={() => setMobileOpen(false)} className="md:hidden rounded p-1 hover:bg-accent/40" aria-label="Close menu">
            <ChevronLeft size={18} />
          </button>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto p-3">
          {GROUPS.map((g) => (
            <div key={g.label}>
              {!collapsed && <p className="mb-1.5 px-2 text-[10px] font-bold tracking-wider text-muted-foreground">{g.label}</p>}
              <div className="space-y-0.5">
                {g.items.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      title={item.label}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
                        active ? 'bg-primary/15 font-medium text-primary' : 'text-foreground/70 hover:bg-accent/30',
                        collapsed && 'justify-center px-0'
                      )}
                    >
                      <Icon size={17} />
                      {!collapsed && <span>{item.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}

          {user?.role === 'SUPER_ADMIN' && (
            <div>
              {!collapsed && <p className="mb-1.5 px-2 text-[10px] font-bold tracking-wider text-amber-600">PLATFORM</p>}
              <Link
                href="/admin"
                title="Super Admin Console"
                onClick={() => setMobileOpen(false)}
                className={cn(
                  'flex items-center gap-3 rounded-md px-3 py-2 text-sm text-foreground/70 hover:bg-accent/30',
                  pathname.startsWith('/admin') && 'bg-amber-100 font-medium text-amber-700',
                  collapsed && 'justify-center px-0'
                )}
              >
                <ShieldCheck size={17} />
                {!collapsed && <span>Super Admin Console</span>}
              </Link>
            </div>
          )}
        </nav>
      </aside>
    </>
  );
}
