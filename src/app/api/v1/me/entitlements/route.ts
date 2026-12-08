import { bearer } from '@/lib/oidc'
import { oauthResponse } from '@/lib/oauth-http'
import { userProducts } from '@/lib/entitlements'
import { noStore } from '@/lib/security'
export function GET(req: Request) {
  return oauthResponse(req, async () =>
    Response.json(
      { products: await userProducts((await bearer(req, 'entitlements')).userId) },
      { headers: noStore },
    ),
  )
}
