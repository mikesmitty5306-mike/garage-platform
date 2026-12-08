import { authorize, validateAuthorization } from '@/lib/oidc'
import { oauthResponse } from '@/lib/oauth-http'
import { currentUser } from '@/lib/session'
import { origin } from '@/lib/config'
import { noStore } from '@/lib/security'
export async function GET(req: Request) {
  return oauthResponse(req, async () => {
    const url = new URL(req.url)
    await validateAuthorization(url.searchParams)
    const user = await currentUser()
    const location = user
      ? await authorize(user.id, url.searchParams)
      : origin() + '/signin?next=' + encodeURIComponent(url.pathname + url.search)
    return new Response(null, { status: 302, headers: { Location: location, ...noStore } })
  })
}
