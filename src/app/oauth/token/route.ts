import { exchange } from '@/lib/oidc'
import { oauthResponse, parameters } from '@/lib/oauth-http'
import { noStore } from '@/lib/security'
export function POST(req: Request) {
  return oauthResponse(req, async () =>
    Response.json(await exchange(await parameters(req)), { headers: noStore }),
  )
}
