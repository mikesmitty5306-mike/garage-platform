import { SignJWT } from 'jose'
import { origin } from '../lib/config'
import { db } from '../lib/db'
import { coachDatabaseUrl, coachEntitled, reconcileCoachAccess } from '../lib/coach-access'

export class AccessRequiredError extends Error {}
export type ConnectorUser = { id: string; email: string }
export interface AccessConnector {
  grant(user: ConnectorUser): Promise<void>
  revoke(user: ConnectorUser): Promise<void>
  status(user: ConnectorUser): Promise<boolean>
  open(user: ConnectorUser): Promise<string>
}
type Settings = {
  url: string
  issuer: string
  secret?: string
  apiUrl?: string
  apiToken?: string
  fetcher?: typeof fetch
  entitled: (user: ConnectorUser) => Promise<boolean>
}
export function createConnector(kind: string, c: Settings): AccessConnector {
  const url = new URL(c.url)
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
  )
    throw new Error('Configure an HTTPS tool URL')
  const base: AccessConnector = {
    async grant() {},
    async revoke() {},
    status: c.entitled,
    async open(user) {
      if (!(await c.entitled(user))) throw new AccessRequiredError('Access required')
      return url.href
    },
  }
  if (kind === 'managed-access') {
    const status = async (user: ConnectorUser) =>
      (await c.entitled(user)) &&
      (await db.coachDatabaseAccess.findUnique({ where: { userId: user.id } }))?.status === 'active'
    return {
      grant: (user) => reconcileCoachAccess(user.id),
      revoke: (user) => reconcileCoachAccess(user.id),
      status,
      async open(user) {
        if (!(await status(user))) throw new AccessRequiredError('Access required')
        return url.href
      },
    }
  }
  if (kind === 'gated-link') return base
  if (kind === 'signed-redirect')
    return {
      ...base,
      async open(user) {
        await base.open(user)
        if (!c.secret || Buffer.byteLength(c.secret) < 32)
          throw new Error('Configure a signing secret of at least 32 bytes')
        const token = await new SignJWT({ email: user.email, purpose: 'coach-db' })
          .setProtectedHeader({ alg: 'HS256' })
          .setIssuer(c.issuer)
          .setSubject(user.id)
          .setAudience(url.origin)
          .setIssuedAt()
          .setExpirationTime('60s')
          .sign(new TextEncoder().encode(c.secret))
        const target = new URL(url)
        target.searchParams.set('token', token)
        return target.href
      },
    }
  if (kind !== 'invite-api') throw new Error('Unknown Coach Database connector')
  // TODO adapt the member path, payload and response mapping to the selected tool.
  async function member(user: ConnectorUser, method: string) {
    if (!c.apiUrl || !c.apiToken || new URL(c.apiUrl).protocol !== 'https:')
      throw new Error('Configure the HTTPS invitation API and its token')
    const endpoint = c.apiUrl.replace(/\/$/, '') + '/members/' + encodeURIComponent(user.email)
    const result = await (c.fetcher || fetch)(endpoint, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: { Authorization: 'Bearer ' + c.apiToken, 'Content-Type': 'application/json' },
      ...(method === 'PUT' ? { body: JSON.stringify({ email: user.email }) } : {}),
    })
    if (result.status === 404 && method !== 'PUT') return false
    if (!result.ok) throw new Error('Membership service returned ' + result.status)
    return true
  }
  return {
    ...base,
    grant: async (u) => {
      await member(u, 'PUT')
    },
    revoke: async (u) => {
      await member(u, 'DELETE')
    },
    status: (u) => member(u, 'GET'),
  }
}
export function coachConnector() {
  return createConnector('managed-access', {
    url: coachDatabaseUrl(),
    issuer: origin(),
    entitled: (user) => coachEntitled(db, user.id),
  })
}
