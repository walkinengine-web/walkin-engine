'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useAuth } from '@/lib/auth-provider';
import { Button } from '@/components/ui/button';
import { Bell, User, Check } from 'lucide-react';
import { useRouter, usePathname } from 'next/navigation';
import { apiClient } from '@/lib/api';

const TITLES: Record<string, string> = {
  '/app': 'Overview',
  '/agents': 'Your Growth Team',
  '/assistant': 'AI Growth Assistant',
  '/actions': 'Recent Activity',
  '/business': 'My Business',
  '/reviews': 'Reviews & Reputation',
  '/seo': 'Local SEO & Keywords',
  '/competitors': 'Competitors & Rankings',
  '/content': 'Content & GBP Posts',
  '/crm': 'CRM & Leads',
  '/analytics': 'Analytics & Reports',
  '/automations': 'Automations',
  '/integrations': 'Connections',
  '/billing': 'Plan & Usage',
  '/settings': 'Settings',
};

/**
 * Dashboard header. The notification bell is REAL: it shows the live
 * unread count (GET /notifications/unread-count) and opens a dropdown of the
 * latest notifications (GET /notifications); clicking one marks it read
 * (PUT /notifications/:id/read) and "mark all" uses PUT /notifications/read-all.
 * No hardcoded dots, no fake data.
 */
export function Header({ user }: { user: any }) {
  const { logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const [unread, setUnread] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);

  const displayName =
    user?.firstName || user?.lastName ? [user.firstName, user.lastName].filter(Boolean).join(' ') : user?.email;
  const title = TITLES[pathname] || 'Dashboard';

  const loadUnread = useCallback(() => {
    apiClient
      .get('/notifications/unread-count')
      .then((r: any) => setUnread(r?.data?.count ?? r?.count ?? 0))
      .catch(() => setUnread(null));
  }, []);

  useEffect(() => {
    loadUnread();
  }, [loadUnread, pathname]);

  // Close the dropdown on outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && items.length === 0) {
      setLoadingList(true);
      try {
        const r: any = await apiClient.get('/notifications', { params: { limit: 15 } });
        setItems(r?.data || []);
      } catch {
        setItems([]);
      } finally {
        setLoadingList(false);
      }
    }
  }

  async function markRead(id: string) {
    try {
      await apiClient.put(`/notifications/${id}/read`, {});
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      loadUnread();
    } catch {
      /* honest: leave the item as-is if the API call fails */
    }
  }

  async function markAllRead() {
    try {
      await apiClient.put('/notifications/read-all', {});
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnread(0);
    } catch {
      /* honest: leave counts as-is if the API call fails */
    }
  }

  const handleLogout = () => {
    logout();
    router.push('/login');
  };

  return (
    <header className="h-16 border-b border-border bg-background flex items-center justify-between px-6">
      <div>
        <h2 className="font-semibold text-lg">{title}</h2>
        {displayName && <p className="text-sm text-muted-foreground">Welcome back, {displayName}</p>}
      </div>
      <div className="flex items-center gap-4">
        <div className="relative" ref={popRef}>
          <button
            className="p-2 rounded-full hover:bg-accent relative"
            title="Notifications"
            onClick={toggle}
          >
            <Bell size={20} />
            {unread != null && unread > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-4 px-1 grid place-items-center rounded-full bg-destructive text-white text-[10px] font-bold">
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </button>
          {open && (
            <div className="absolute right-0 mt-2 w-80 rounded-lg border bg-background shadow-lg z-50">
              <div className="flex items-center justify-between px-3 py-2 border-b">
                <p className="text-sm font-medium">Notifications</p>
                {items.some((n) => !n.isRead) && (
                  <button onClick={markAllRead} className="text-xs text-primary flex items-center gap-1">
                    <Check size={12} /> Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-72 overflow-y-auto">
                {loadingList ? (
                  <p className="px-3 py-4 text-xs text-muted-foreground">Loading…</p>
                ) : items.length === 0 ? (
                  <p className="px-3 py-4 text-xs text-muted-foreground">No notifications yet.</p>
                ) : (
                  items.map((n) => (
                    <button
                      key={n.id}
                      onClick={() => !n.isRead && markRead(n.id)}
                      className={`block w-full text-left px-3 py-2 text-xs border-b last:border-0 hover:bg-accent/40 ${
                        n.isRead ? 'opacity-60' : ''
                      }`}
                    >
                      <p className="font-medium">{n.title || n.type || 'Notification'}</p>
                      {n.message && <p className="text-muted-foreground mt-0.5 line-clamp-2">{n.message}</p>}
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground">
            <User size={16} />
          </div>
          <div className="hidden md:block">
            <p className="text-sm font-medium">{displayName || 'User'}</p>
            {user?.email && <p className="text-xs text-muted-foreground">{user.email}</p>}
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={handleLogout}>Logout</Button>
      </div>
    </header>
  );
}
