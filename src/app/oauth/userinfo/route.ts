import { userInfo } from '@/lib/oidc'
import { oauthResponse } from '@/lib/oauth-http'
import { noStore } from '@/lib/security'
export function GET(req: Request) {
  return oauthResponse(req, async () => Response.json(await userInfo(req), { headers: noStore }))
}
