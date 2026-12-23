import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { SESSION_COOKIE, verifySessionValue } from '@/lib/session';

export async function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;
    if (pathname === '/api/auth') {
        return NextResponse.next();
    }

    const valid = await verifySessionValue(request.cookies.get(SESSION_COOKIE)?.value);
    if (valid) {
        return NextResponse.next();
    }

    if (pathname.startsWith('/api/')) {
        return NextResponse.json({ message: 'Neautorizat' }, { status: 401 });
    }
    return NextResponse.redirect(new URL('/login', request.url));
}

export const config = {
    matcher: ['/', '/facebook', '/facebook/:path*', '/newsletter', '/newsletter/:path*', '/form230', '/form230/:path*', '/post/:path*', '/project/:path*', '/member/:path*', '/sponsor-partner/:path*', '/api/:path*'],
};
