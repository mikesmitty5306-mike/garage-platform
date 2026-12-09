import { handlers } from '@/auth'
import { rateLimit, peer } from '@/lib/security'
import type { NextRequest } from 'next/server'
async function limited(req: NextRequest) {
  if (!(await rateLimit('auth:' + peer(req), 90, 60)))
    return new Response('Please try again shortly', { status: 429 })
  if (req.nextUrl.pathname === '/api/auth/callback/resend')
    return new Response(null, {
      status: 303,
      headers: { Location: '/signin/error?reason=expired', 'Cache-Control': 'no-store' },
    })
  return req.method === 'GET' ? handlers.GET(req) : handlers.POST(req)
}
export { limited as GET, limited as POST }
