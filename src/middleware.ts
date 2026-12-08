import { NextRequest, NextResponse } from 'next/server'
export function middleware(req: NextRequest) {
  if (
    process.env.PLATFORM_LOCAL === '1' &&
    process.env.NODE_ENV !== 'production' &&
    req.headers.get('host')?.split(':')[0] === '127.0.0.1' &&
    req.method === 'GET'
  )
    return NextResponse.redirect(
      new URL(req.nextUrl.pathname + req.nextUrl.search, process.env.APP_URL),
    )
  const nonce = btoa(crypto.randomUUID())
  const dev = process.env.NODE_ENV !== 'production'
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'nonce-" + nonce + "' 'strict-dynamic'" + (dev ? " 'unsafe-eval'" : ''),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'" + (dev ? ' ws://localhost:* ws://127.0.0.1:*' : ''),
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self' https://checkout.stripe.com https://billing.stripe.com https://accounts.google.com",
  ].join('; ')
  const headers = new Headers(req.headers)
  headers.set('Content-Security-Policy', csp)
  headers.set('x-nonce', nonce)
  const res = NextResponse.next({ request: { headers } })
  res.headers.set('Content-Security-Policy', csp)
  res.headers.set('X-Content-Type-Options', 'nosniff')
  res.headers.set('Referrer-Policy', 'no-referrer')
  res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  res.headers.set('X-Frame-Options', 'DENY')
  if (!dev) res.headers.set('Strict-Transport-Security', 'max-age=31536000')
  return res
}
export const config = { matcher: ['/((?!_next/static|_next/image|media/|favicon.ico).*)'] }
