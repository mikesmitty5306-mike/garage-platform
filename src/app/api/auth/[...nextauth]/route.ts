import { handlers } from '@/auth'
import { rateLimit, peer } from '@/lib/security'
import type { NextRequest } from 'next/server'
async function limited(req: NextRequest) {
  if (!(await rateLimit('auth:' + peer(req), 90, 60)))
    return new Response('Please try again shortly', { status: 429 })
  return req.method === 'GET' ? handlers.GET(req) : handlers.POST(req)
}
export { limited as GET, limited as POST }
