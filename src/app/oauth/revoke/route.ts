import { revoke } from '@/lib/oidc'
import { oauthResponse, parameters } from '@/lib/oauth-http'
import { noStore } from '@/lib/security'
export function POST(req: Request) {
  return oauthResponse(req, async () => {
    const p = await parameters(req)
    await revoke(p.get('client_id') || '', p.get('token') || '')
    return new Response(null, { headers: noStore })
  })
}
