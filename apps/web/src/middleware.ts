import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const REDIRECTS: Record<string, string> = {
  '/growth': '/app/growth',
  '/reports': '/app/reports',
  '/settings': '/app/settings',
  '/assistant': '/app/walkin-ai',
  '/dashboard': '/app',
};

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Redirect old top-level routes to new dashboard paths
  if (REDIRECTS[pathname]) {
    const url = req.nextUrl.clone();
    url.pathname = REDIRECTS[pathname];
    // Preserve query params
    return NextResponse.redirect(url, 301);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon|public).*)'],
};
