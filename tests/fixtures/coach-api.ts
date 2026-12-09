import { createHmac, randomUUID } from 'node:crypto'

// In-process HTTP service. Verify the received bytes before interpreting the request.
export function fakeCoachApi(secret: string) {
  const members = new Set<string>()
  const events = new Map<string, string>()
  const registered = new Set<string>()
  const grants = new Map<
    string,
    { state: string; invite_url?: string; expires_at?: string; login_url?: string }
  >()
  const calls: { action: string; body: Record<string, string> }[] = []
  const server = {
    calls,
    registered,
    grants,
    fail: false,
    async fetch(input: RequestInfo | URL, init?: RequestInit) {
      const req = new Request(input, init)
      const url = new URL(req.url)
      const raw = await req.text()
      const timestamp = req.headers.get('x-garage-timestamp') || ''
      const signed = req.method === 'GET' ? url.pathname + url.search : raw
      const signature = createHmac('sha256', secret)
        .update(timestamp + '.')
        .update(signed)
        .digest('hex')
      if (
        !/^\d+$/.test(timestamp) ||
        Math.abs(Date.now() / 1000 - Number(timestamp)) > 10 ||
        req.headers.get('x-garage-signature') !== signature
      )
        return new Response(null, { status: 401 })
      const action = url.pathname.split('/').pop()!
      if (url.pathname !== '/api/provisioning/coaches/' + action)
        return new Response(null, { status: 404 })
      if (req.method === 'GET' && action === 'status')
        return Response.json({ active: members.has(url.searchParams.get('email') || '') })
      if (req.method !== 'POST' || !['grant', 'revoke'].includes(action))
        return new Response(null, { status: 405 })
      const body = JSON.parse(raw)
      calls.push({ action, body })
      if (server.fail) return new Response(null, { status: 503 })
      if (events.has(body.event_id) && events.get(body.event_id) !== action + raw)
        return new Response(null, { status: 409 })
      events.set(body.event_id, action + raw)
      if (action === 'grant') {
        members.add(body.email)
        if (!grants.has(body.event_id)) {
          grants.set(
            body.event_id,
            registered.has(body.email)
              ? { state: 'active', login_url: 'https://coach.example.test/login' }
              : {
                  state: 'invited',
                  invite_url: 'https://coach.example.test/setup?coach=1&token=' + randomUUID(),
                  expires_at: new Date(Date.now() + 86400000).toISOString(),
                },
          )
        }
        return Response.json(grants.get(body.event_id))
      }
      members.delete(body.email)
      return new Response(null, { status: 204 })
    },
  }
  return server
}
