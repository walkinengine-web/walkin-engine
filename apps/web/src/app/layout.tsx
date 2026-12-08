import type { Metadata } from 'next';
import Inter from 'next/font/local';
import { ThemeProvider } from '@/components/theme-provider';
import { QueryProvider } from '@/components/query-provider';
import { AuthProvider } from '@/lib/auth-provider';
import { Toaster } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import './globals.css';

// Self-hosted Inter (variable, weights 100–900). next/font/local keeps the
// production build deterministic — no build-time dependency on Google Fonts
// being reachable from the deploy host (it timed out on the CloudonFire VPS).
const inter = Inter({
  src: '../fonts/inter-var.woff2',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'WalkIn Engine',
  description: 'Autonomous AI Local Business Growth Platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={cn('min-h-screen bg-background font-sans antialiased', inter.className)}>
        <QueryProvider>
          <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
            <AuthProvider>
              {children}
              <Toaster />
            </AuthProvider>
          </ThemeProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
