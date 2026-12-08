import { test, expect, beforeAll, afterAll } from 'vitest'
import { randomBytes, createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { jwtVerify, createRemoteJWKSet } from 'jose'
import { db } from '../src/lib/db'
import { manualGrant } from '../src/lib/entitlements'
import { verifyToken, hasEntitlement, requireEntitlement } from 'platform-sdk-js'
const issuer = process.env.APP_URL!
const headers = (token: string) => ({ Authorization: 'Bearer ' + token })
const random = () => randomBytes(48).toString('base64url')
const client = 'mocap-mobile',
  redirect = 'com.yourbrand.mocap://callback'
const jwks = createRemoteJWKSet(new URL('/.well-known/jwks.json', issuer))
let cookie: string, userId: string
beforeAll(async () => {
  const u = await db.user.findUniqueOrThrow({ where: { email: 'athlete@example.test' } })
  userId = u.id
  const token = random()
  await db.session.create({
    data: { userId, sessionToken: token, expires: new Date(Date.now() + 3600000) },
  })
  cookie = 'authjs.session-token=' + token
})
afterAll(() => db.$disconnect())
function params(clientId = client, redirectUri = redirect) {
  const verifier = random(),
    state = random(),
    nonce = random()
  const p = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    scope: 'openid email profile entitlements offline_access',
    state,
    nonce,
  })
  return { p, verifier, state, nonce }
}
function authorize(p: URLSearchParams) {
  return fetch(issuer + '/oauth/authorize?' + p, { headers: { cookie }, redirect: 'manual' })
}
function post(path: string, fields: Record<string, string>) {
  return fetch(issuer + path, { method: 'POST', body: new URLSearchParams(fields) })
}
test('mobile custom-scheme PKCE, public JWKS, rotating refresh, immediate entitlements and revocation', async () => {
  const admin = await db.user.findUniqueOrThrow({ where: { email: 'admin@example.test' } })
  await manualGrant(admin.id, { userId }, 'training', null)
  const { p, verifier, state, nonce } = params()
  const meta = await fetch(issuer + '/.well-known/openid-configuration').then((r) => r.json())
  expect(meta.issuer).toBe(issuer)
  const response = await authorize(p)
  expect(response.status).toBe(302)
  const callback = new URL(response.headers.get('location')!)
  expect(callback.protocol + '//' + callback.host).toBe(redirect)
  expect(callback.searchParams.get('state')).toBe(state)
  const fields = {
    grant_type: 'authorization_code',
    client_id: client,
    redirect_uri: redirect,
    code: callback.searchParams.get('code')!,
    code_verifier: verifier,
  }
  const result = await post('/oauth/token', fields)
  expect(result.status).toBe(200)
  const tokens = await result.json()
  expect((await post('/oauth/token', fields)).status).toBe(400)
  const { payload } = await jwtVerify(tokens.id_token, jwks, {
    issuer,
    audience: client,
    algorithms: ['RS256'],
  })
  expect(payload.nonce).toBe(nonce)
  const verified = await verifyToken(tokens.access_token, { issuer, audience: client })
  expect(verified.exp! - verified.iat!).toBe(900)
  expect(verified.sub).toBe(userId)
  expect(hasEntitlement(verified, 'training')).toBe(true)
  await expect(verifyToken(tokens.id_token, { issuer, audience: client })).rejects.toThrow()
  await expect(
    verifyToken(tokens.access_token, { issuer, audience: 'training-web' }),
  ).rejects.toThrow()
  const middleware = requireEntitlement('training', { issuer, audience: client })
  expect(
    await middleware(new Request(issuer, { headers: headers(tokens.access_token) })),
  ).toBeUndefined()
  expect((await middleware(new Request(issuer)))?.status).toBe(401)
  const deny = requireEntitlement('coach-db', { issuer, audience: client })
  let code = 0
  await deny(
    { headers: { authorization: 'Bearer ' + tokens.access_token } },
    {
      status: (n) => ({
        end: () => {
          code = n
        },
      }),
    },
    () => {},
  )
  expect(code).toBe(403)
  const get = async (path: string, token: string) =>
    fetch(issuer + path, { headers: headers(token) })
  const info = await (await get('/oauth/userinfo', tokens.access_token)).json()
  expect(info).toMatchObject({
    sub: userId,
    email: 'athlete@example.test',
    roles: ['athlete'],
    entitlements: ['training'],
  })
  const path = '/api/v1/me/entitlements'
  expect((await (await get(path, tokens.access_token)).json()).products[0].active).toBe(true)
  await manualGrant(admin.id, { userId }, 'training', null, 'canceled')
  expect((await (await get(path, tokens.access_token)).json()).products[0].active).toBe(false)
  const refresh = (refresh_token: string) =>
    post('/oauth/token', { grant_type: 'refresh_token', client_id: client, refresh_token })
  const rotated = await (await refresh(tokens.refresh_token)).json()
  expect(rotated.refresh_token).not.toBe(tokens.refresh_token)
  expect(
    hasEntitlement(await verifyToken(rotated.access_token, { issuer, audience: client }), 'training'),
  ).toBe(false)
  expect((await refresh(tokens.refresh_token)).status).toBe(400)
  expect((await refresh(rotated.refresh_token)).status).toBe(400)
  expect((await get(path, tokens.id_token)).status).toBe(401)
})
test('redirect binding, required S256, invalid verifier, scopes and explicit revocation', async () => {
  const { p, verifier } = params()
  p.set('redirect_uri', redirect + '/')
  expect((await authorize(p)).status).toBe(400)
  p.set('redirect_uri', redirect)
  p.delete('code_challenge_method')
  expect((await authorize(p)).status).toBe(400)
  p.set('code_challenge_method', 'S256')
  p.set('scope', 'openid admin')
  expect((await authorize(p)).status).toBe(400)
  p.set('scope', 'openid offline_access')
  const r = await authorize(p)
  const fields = {
    grant_type: 'authorization_code',
    client_id: client,
    redirect_uri: redirect,
    code: new URL(r.headers.get('location')!).searchParams.get('code')!,
    code_verifier: random(),
  }
  expect((await post('/oauth/token', fields)).status).toBe(400)
  fields.code_verifier = verifier
  const tokens = await (await post('/oauth/token', fields)).json()
  expect(
    (await fetch(issuer + '/api/v1/me/entitlements', { headers: headers(tokens.access_token) }))
      .status,
  ).toBe(403)
  expect(
    (await post('/oauth/revoke', { client_id: client, token: tokens.refresh_token })).status,
  ).toBe(200)
  expect(
    (
      await post('/oauth/token', {
        client_id: client,
        grant_type: 'refresh_token',
        refresh_token: tokens.refresh_token,
      })
    ).status,
  ).toBe(400)
})
test('separate web stub completes real SSO and displays both entitlement outcomes', async () => {
  const port = '4197',
    base = 'http://localhost:' + port,
    uri = base + '/callback'
  const app = await db.appClient.create({
    data: {
      id: 'web-test',
      type: 'web',
      redirectUris: [uri],
      allowedScopes: ['openid', 'email', 'profile', 'entitlements'],
    },
  })
  const stub = spawn(process.execPath, ['examples/training-app-stub/server.mjs'], {
    env: { ...process.env, PLATFORM_ISSUER: issuer, PLATFORM_CLIENT_ID: app.id, STUB_PORT: port },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    await new Promise<void>((resolve, reject) => {
      stub.stdout!.once('data', () => resolve())
      stub.once('exit', () => reject(Error('Stub exited early')))
    })
    const login = await fetch(base + '/login', { redirect: 'manual' })
    const sid = login.headers.getSetCookie()[0].split(';')[0]
    const authorization = await fetch(login.headers.get('location')!, {
      headers: { cookie },
      redirect: 'manual',
    })
    const callback = await fetch(authorization.headers.get('location')!, {
      headers: { cookie: sid },
      redirect: 'manual',
    })
    expect(callback.status).toBe(302)
    const opts = { headers: { cookie: callback.headers.getSetCookie()[0].split(';')[0] } }
    expect(await fetch(base, opts).then((r) => r.text())).toContain('<h2>Subscribe</h2>')
    const admin = await db.user.findUniqueOrThrow({ where: { email: 'admin@example.test' } })
    await manualGrant(admin.id, { userId }, 'training', null)
    expect(await fetch(base, opts).then((r) => r.text())).toContain('Access granted')
  } finally {
    stub.kill()
  }
})
