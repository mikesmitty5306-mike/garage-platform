import { OAuthError } from './oidc'
import { noStore, peer, rateLimit } from './security'
export async function oauthResponse(req: Request, work: () => Promise<Response>) {
  if (!(await rateLimit('oauth:' + peer(req), 180, 60)))
    return new Response(null, { status: 429, headers: noStore })
  try {
    return await work()
  } catch (e) {
    if (!(e instanceof OAuthError)) throw e
    const status =
      e.message === 'invalid_token' ? 401 : e.message === 'insufficient_scope' ? 403 : 400
    return Response.json(
      { error: e.message },
      {
        status,
        headers: { ...noStore, ...(status === 401 ? { 'WWW-Authenticate': 'Bearer' } : {}) },
      },
    )
  }
}
export async function parameters(req: Request) {
  if (!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))
    throw new OAuthError('invalid_request')
  return new URLSearchParams(await req.text())
}
