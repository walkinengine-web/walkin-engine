'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-provider';
import { ADMIN_SECTIONS, renderAdminSection } from '@/components/admin/sections';
import { ShieldCheck, Bell } from 'lucide-react';

export default function AdminPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [section, setSection] = useState('overview');

  const isAdmin = user?.role === 'SUPER_ADMIN';

  useEffect(() => {
    if (!isLoading && !isAdmin) {
      router.replace('/admin/login');
    }
  }, [isLoading, isAdmin, router]);

  if (isLoading || !isAdmin) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
        {isLoading ? 'Checking permissions…' : 'Redirecting…'}
      </div>
    );
  }

  return (
    <div className="theme-wink dark min-h-screen bg-background">
      {/* Top bar */}
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-background/95 px-5 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary font-black text-primary-foreground">W</div>
          <div>
            <p className="text-sm font-bold leading-tight">WalkIn Engine — Super Admin</p>
            <p className="text-xs text-muted-foreground">Platform control · {user?.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/15 px-2 py-1 text-[11px] font-bold text-amber-600">
            <ShieldCheck size={13} /> {user?.role}
          </span>
          <button className="relative rounded-md border border-input p-2 text-muted-foreground" title="No new platform alerts">
            <Bell size={16} />
          </button>
        </div>
      </header>

      <div className="mx-auto flex max-w-6xl gap-5 p-5">
        {/* Section nav */}
        <nav className="w-52 shrink-0 space-y-1">
          {ADMIN_SECTIONS.map((s) => {
            const Icon = s.icon;
            const active = section === s.id;
            return (
              <button
                key={s.id}
                onClick={() => setSection(s.id)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                  active ? 'bg-primary/15 font-medium text-primary' : 'text-foreground/70 hover:bg-accent/30'
                }`}
              >
                <Icon size={16} />
                {s.label}
              </button>
            );
          })}
        </nav>

        {/* Active section */}
        <main className="min-w-0 flex-1">{renderAdminSection(section)}</main>
      </div>
    </div>
  );
}
