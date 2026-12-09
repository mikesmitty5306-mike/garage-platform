import { effectiveRoles } from './admin'
import { randomBytes, createHash, timingSafeEqual, createPublicKey } from 'node:crypto'
import { SignJWT, importPKCS8, exportJWK, calculateJwkThumbprint, jwtVerify } from 'jose'
import type { User } from '@prisma/client'
import { db, type Tx } from './db'
import { origin, required } from './config'
import { userProducts, lock } from './entitlements'
export const scopes = ['openid', 'profile', 'email', 'entitlements', 'offline_access']
export const digest = (value: string) => createHash('sha256').update(value).digest('base64url')
const random = () => randomBytes(32).toString('base64url')
export class OAuthError extends Error {}
function reject(code: string): never {
  throw new OAuthError(code)
}
async function loadKeys() {
  const pem = required('OIDC_PRIVATE_KEY').replaceAll('\\n', '\n')
  const privateKey = await importPKCS8(pem, 'RS256')
  const publicKey = createPublicKey(pem)
  const jwk = await exportJWK(publicKey)
  const kid = await calculateJwkThumbprint(jwk)
  return { privateKey, publicKey, jwk: { ...jwk, alg: 'RS256', use: 'sig', kid }, kid }
}
let keys: ReturnType<typeof loadKeys> | undefined
export const signingKeys = () => (keys ??= loadKeys())
export function discovery() {
  const base = origin()
  return {
    issuer: base,
    authorization_endpoint: base + '/oauth/authorize',
    token_endpoint: base + '/oauth/token',
    userinfo_endpoint: base + '/oauth/userinfo',
    revocation_endpoint: base + '/oauth/revoke',
    jwks_uri: base + '/.well-known/jwks.json',
    response_types_supported: ['code'],
    subject_types_supported: ['public'],
    id_token_signing_alg_values_supported: ['RS256'],
    scopes_supported: scopes,
    token_endpoint_auth_methods_supported: ['none'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    claims_supported: [
      'sub',
      'email',
      'roles',
      'entitlements',
      'aud',
      'iss',
      'exp',
      'iat',
      'nonce',
    ],
  }
}
export async function validateAuthorization(p: URLSearchParams) {
  const clientId = p.get('client_id') || ''
  const client = await db.appClient.findUnique({ where: { id: clientId } })
  const redirectUri = p.get('redirect_uri') || ''
  if (!client || !client.redirectUris.includes(redirectUri)) reject('invalid_request')
  if (p.get('response_type') !== 'code') reject('unsupported_response_type')
  const scope = p.get('scope') || ''
  if (
    !scope.split(' ').includes('openid') ||
    scope.split(' ').some((s) => !scopes.includes(s) || !client.allowedScopes.includes(s))
  )
    reject('invalid_scope')
  const challenge = p.get('code_challenge') || ''
  if (p.get('code_challenge_method') !== 'S256' || !/^[-_A-Za-z0-9]{43}$/.test(challenge))
    reject('invalid_request')
  return { clientId, redirectUri, challenge, scope, nonce: p.get('nonce') }
}
export async function authorize(userId: string, p: URLSearchParams) {
  const fields = await validateAuthorization(p)
  const code = random()
  await db.authorizationCode.create({
    data: { ...fields, userId, digest: digest(code), expiresAt: new Date(Date.now() + 300000) },
  })
  const target = new URL(fields.redirectUri)
  target.searchParams.set('code', code)
  if (p.has('state')) target.searchParams.set('state', p.get('state')!)
  return target.href
}
async function claims(user: User, scope: string, tx: Tx) {
  const granted = scope.split(' ')
  return {
    sub: user.id,
    ...(granted.includes('email') ? { email: user.email } : {}),
    ...(granted.includes('profile') ? { roles: effectiveRoles(user) } : {}),
    ...(granted.includes('entitlements')
      ? {
          entitlements: (await userProducts(user.id, tx))
            .filter((p) => p.active)
            .map((p) => p.productKey),
        }
      : {}),
  }
}
type Grant = { userId: string; clientId: string; scope: string; nonce?: string | null }
async function issue(tx: Tx, g: Grant, family: string, expiry: Date) {
  const key = await signingKeys()
  const data = await claims(
    await tx.user.findUniqueOrThrow({ where: { id: g.userId } }),
    g.scope,
    tx,
  )
  function jwt(type: string, payload: Record<string, unknown>) {
    return new SignJWT(payload)
      .setProtectedHeader({ typ: type, alg: 'RS256', kid: key.kid })
      .setIssuer(origin())
      .setAudience(g.clientId)
      .setIssuedAt()
      .setExpirationTime('15m')
      .setJti(random())
      .sign(key.privateKey)
  }
  const access_token = await jwt('at+jwt', { ...data, scope: g.scope })
  const id_token = await jwt('JWT', { ...data, ...(g.nonce ? { nonce: g.nonce } : {}) })
  let refresh_token: string | undefined
  if (g.scope.split(' ').includes('offline_access')) {
    refresh_token = random()
    await tx.refreshToken.create({
      data: {
        digest: digest(refresh_token),
        userId: g.userId,
        clientId: g.clientId,
        scope: g.scope,
        expiresAt: expiry,
        family,
      },
    })
  }
  return {
    access_token,
    id_token,
    refresh_token,
    token_type: 'Bearer',
    expires_in: 900,
    scope: g.scope,
  }
}
export async function exchange(p: URLSearchParams) {
  const clientId = p.get('client_id') || ''
  if (p.get('grant_type') === 'authorization_code') {
    const hash = digest(p.get('code') || '')
    return db.$transaction(async (tx) => {
      await lock(tx, 'code/' + hash)
      const g = await tx.authorizationCode.findUnique({ where: { digest: hash } })
      const verifier = p.get('code_verifier') || ''
      if (
        !g ||
        g.clientId !== clientId ||
        g.redirectUri !== p.get('redirect_uri') ||
        g.expiresAt <= new Date() ||
        !/^[-._~A-Za-z0-9]{43,128}$/.test(verifier) ||
        !timingSafeEqual(Buffer.from(digest(verifier)), Buffer.from(g.challenge))
      )
        reject('invalid_grant')
      await tx.authorizationCode.delete({ where: { digest: hash } })
      return issue(tx, g, random(), new Date(Date.now() + 30 * 86400000))
    })
  }
  if (p.get('grant_type') !== 'refresh_token') reject('unsupported_grant_type')
  const hash = digest(p.get('refresh_token') || '')
  const token = await db.refreshToken.findUnique({ where: { digest: hash } })
  if (!token || token.clientId !== clientId) reject('invalid_grant')
  const result = await db.$transaction(async (tx) => {
    await lock(tx, 'family/' + token.family)
    const g = await tx.refreshToken.findUniqueOrThrow({ where: { digest: hash } })
    if (g.revoked || g.expiresAt <= new Date()) {
      await tx.refreshToken.updateMany({ where: { family: g.family }, data: { revoked: true } })
      return null
    }
    await tx.refreshToken.update({ where: { digest: hash }, data: { revoked: true } })
    return issue(tx, g, g.family, g.expiresAt)
  })
  return result ?? reject('invalid_grant')
}
export async function revoke(clientId: string, token: string) {
  await db.$transaction(async (tx) => {
    const row = await tx.refreshToken.findUnique({ where: { digest: digest(token) } })
    if (row?.clientId === clientId) {
      await lock(tx, 'family/' + row.family)
      await tx.refreshToken.updateMany({ where: { family: row.family }, data: { revoked: true } })
    }
  })
}
export async function bearer(req: Request, scope: string) {
  const auth = req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)
  if (!auth) reject('invalid_token')
  const { publicKey } = await signingKeys()
  const payload = await jwtVerify(auth[1], publicKey, {
    issuer: origin(),
    algorithms: ['RS256'],
    typ: 'at+jwt',
    requiredClaims: ['sub', 'aud', 'iat', 'exp', 'scope'],
  })
    .then((r) => r.payload)
    .catch(() => reject('invalid_token'))
  if (
    typeof payload.aud !== 'string' ||
    !(await db.appClient.findUnique({ where: { id: payload.aud } }))
  )
    reject('invalid_token')
  if (typeof payload.scope !== 'string' || !payload.scope.split(' ').includes(scope))
    reject('insufficient_scope')
  return { userId: payload.sub!, scope: payload.scope }
}
export async function userInfo(req: Request) {
  const { userId, scope } = await bearer(req, 'openid')
  return claims(await db.user.findUniqueOrThrow({ where: { id: userId } }), scope, db)
}
