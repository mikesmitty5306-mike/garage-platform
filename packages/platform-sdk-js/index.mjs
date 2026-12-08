import { createRemoteJWKSet, jwtVerify } from 'jose'
const sets = new Map()
export async function verifyToken(token, { issuer, audience }) {
  if (!issuer || !audience) throw new Error('Configure issuer and audience')
  const endpoint = new URL('/.well-known/jwks.json', issuer)
  if (!sets.has(endpoint.href)) sets.set(endpoint.href, createRemoteJWKSet(endpoint))
  const { payload } = await jwtVerify(token, sets.get(endpoint.href), {
    issuer,
    audience,
    algorithms: ['RS256'],
    typ: 'at+jwt',
    requiredClaims: ['exp', 'iat', 'sub', 'aud'],
  })
  return payload
}
export function hasEntitlement(claims, product) {
  return Array.isArray(claims.entitlements) && claims.entitlements.includes(product)
}
export function requireEntitlement(
  product,
  options = { issuer: process.env.PLATFORM_ISSUER, audience: process.env.PLATFORM_CLIENT_ID },
) {
  async function status(header) {
    try {
      const token = header?.match(/^Bearer (\S+)$/i)?.[1]
      if (!token) return 401
      return hasEntitlement(await verifyToken(token, options), product) ? 200 : 403
    } catch {
      return 401
    }
  }
  return async function middleware(req, res, next) {
    const express = typeof next === 'function'
    const header = express ? req.headers.authorization : req.headers.get('authorization')
    const result = await status(header)
    if (result === 200) return express ? next() : undefined
    return express ? res.status(result).end() : new Response(null, { status: result })
  }
}
