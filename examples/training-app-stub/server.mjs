import http from 'node:http'
import { randomBytes, createHash } from 'node:crypto'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { verifyToken } from 'platform-sdk-js'
const issuer = process.env.PLATFORM_ISSUER || 'http://localhost:3000'
const port = Number(process.env.STUB_PORT || 4100)
const callback = 'http://localhost:' + port + '/callback'
const client = process.env.PLATFORM_CLIENT_ID || 'training-web'
const sessions = new Map()
const random = () => randomBytes(32).toString('base64url')
const jwks = createRemoteJWKSet(new URL('/.well-known/jwks.json', issuer))
const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; form-action 'self'; frame-ancestors 'none'",
  )
  const url = new URL(req.url, callback)
  const sid = (req.headers.cookie || '')
    .split('; ')
    .find((v) => v.startsWith('training.sid='))
    ?.slice(13)
  const session = sessions.get(sid)
  const redirect = (location) => {
    res.writeHead(302, { Location: location })
    res.end()
  }
  const page = (body) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.end(
      '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Training program</title><main><h1>Training program</h1>' +
        body +
        '</main></html>',
    )
  }
  try {
    if (url.pathname === '/login') {
      const key = random(),
        verifier = random(),
        state = random(),
        nonce = random()
      for (const [id, s] of sessions) if (s.expires < Date.now()) sessions.delete(id)
      sessions.set(key, { verifier, state, nonce, expires: Date.now() + 300000 })
      res.setHeader(
        'Set-Cookie',
        'training.sid=' + key + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=3600',
      )
      const params = new URLSearchParams({
        client_id: client,
        response_type: 'code',
        scope: 'openid email profile entitlements',
        redirect_uri: callback,
        state,
        nonce,
        code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      })
      return redirect(issuer + '/oauth/authorize?' + params)
    }
    if (url.pathname === '/callback') {
      if (
        !session ||
        !session.state ||
        session.expires < Date.now() ||
        session.state !== url.searchParams.get('state')
      )
        throw Error('Invalid login state')
      const { verifier, nonce } = session
      sessions.delete(sid)
      const result = await fetch(issuer + '/oauth/token', {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: client,
          redirect_uri: callback,
          code: url.searchParams.get('code') || '',
          code_verifier: verifier,
        }),
      })
      if (!result.ok) throw Error('Token exchange failed')
      const tokens = await result.json()
      const { payload } = await jwtVerify(tokens.id_token, jwks, {
        issuer,
        audience: client,
        algorithms: ['RS256'],
        typ: 'JWT',
      })
      const access = await verifyToken(tokens.access_token, { issuer, audience: client })
      if (payload.nonce !== nonce || payload.sub !== access.sub)
        throw Error('Invalid identity response')
      const key = random()
      sessions.set(key, { access: tokens.access_token, expires: access.exp * 1000 })
      res.setHeader(
        'Set-Cookie',
        'training.sid=' + key + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=900',
      )
      return redirect('/')
    }
    if (url.pathname !== '/') {
      res.writeHead(404)
      return res.end()
    }
    if (!session?.access || session.expires <= Date.now())
      return page('<a href="/login">Sign in with your training account</a>')
    const response = await fetch(issuer + '/api/v1/me/entitlements', {
      headers: { authorization: 'Bearer ' + session.access },
    })
    if (!response.ok) throw Error('Unable to check access')
    const granted = (await response.json()).products.some(
      (p) => p.productKey === 'training' && p.active,
    )
    return page(
      granted
        ? '<h2>Access granted</h2><p>Your account has access to the training program.</p>'
        : '<h2>Subscribe</h2><a href="' +
            new URL('/pricing', issuer).href +
            '">View platform pricing</a>',
    )
  } catch {
    res.writeHead(400)
    res.end('Unable to complete sign-in. Start a new login.')
  }
})
server.listen(port, '127.0.0.1', () => console.log('Training app at http://localhost:' + port))
