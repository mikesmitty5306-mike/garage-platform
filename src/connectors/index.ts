import { createHmac, randomUUID } from 'node:crypto'
import { SignJWT } from 'jose'
import { coachConnectorMode, origin } from '../lib/config'
import { db } from '../lib/db'
import { coachDatabaseUrl, coachEntitled, reconcileCoachAccess } from '../lib/coach-access'

export class AccessRequiredError extends Error {}
export type ConnectorUser = { id: string; email: string; name?: string | null }
export interface AccessConnector {
  grant(user: ConnectorUser, eventId?: string): Promise<void>
  revoke(user: ConnectorUser, eventId?: string): Promise<void>
  status(user: ConnectorUser): Promise<boolean>
  open(user: ConnectorUser): Promise<string>
}
type Settings = {
  url: string
  issuer: string
  secret?: string
  apiUrl?: string
  provisioningSecret?: string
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
  const canOpen =
    kind === 'managed-access' || kind === 'invite-api'
      ? async (user: ConnectorUser) =>
          (await c.entitled(user)) &&
          (await db.coachDatabaseAccess.findUnique({ where: { userId: user.id } }))?.status ===
            'active'
      : c.entitled
  const base: AccessConnector = {
    async grant() {},
    async revoke() {},
    status: canOpen,
    async open(user) {
      if (!(await canOpen(user))) throw new AccessRequiredError('Access required')
      return url.href
    },
  }
  if (kind === 'managed-access') {
    return {
      ...base,
      grant: (user) => reconcileCoachAccess(user.id),
      revoke: (user) => reconcileCoachAccess(user.id),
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
  async function provision(
    user: ConnectorUser,
    action: 'grant' | 'revoke' | 'status',
    eventId?: string,
  ) {
    if (!c.apiUrl || !c.provisioningSecret) throw new Error('Configure Coach Database provisioning')
    const endpoint = new URL(c.apiUrl.replace(/\/+$/, '') + '/api/provisioning/coaches/' + action)
    if (
      endpoint.protocol !== 'https:' &&
      !(endpoint.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(endpoint.hostname))
    )
      throw new Error('Configure an HTTPS provisioning API URL')
    const read = action === 'status'
    if (read) endpoint.searchParams.set('email', user.email)
    const body = read
      ? undefined
      : JSON.stringify({
          email: user.email,
          ...(action === 'grant' ? { name: user.name || user.email } : {}),
          event_id: eventId,
        })
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signature = createHmac('sha256', c.provisioningSecret)
      .update(timestamp + '.' + (body ?? endpoint.pathname + endpoint.search))
      .digest('hex')
    const result = await (c.fetcher || fetch)(endpoint, {
      method: read ? 'GET' : 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: {
        'Content-Type': 'application/json',
        'X-Garage-Timestamp': timestamp,
        'X-Garage-Signature': signature,
      },
      body,
    })
    if (read && result.status === 404) return false
    if (!result.ok) throw new Error('Coach Database API returned HTTP ' + result.status)
    if (!read) return true
    const state = await result.json()
    if (typeof state?.active === 'boolean') return state.active
    if (state?.status === 'active') return true
    if (['inactive', 'revoked', 'pending'].includes(state?.status)) return false
    throw new Error('Invalid Coach Database status response')
  }
  return {
    ...base,
    async grant(user, eventId = randomUUID()) {
      await provision(user, 'grant', eventId)
    },
    async revoke(user, eventId = randomUUID()) {
      await provision(user, 'revoke', eventId)
    },
    status: (user) => provision(user, 'status'),
  }
}
export function coachConnector() {
  const mode = coachConnectorMode()
  return createConnector(mode, {
    url: coachDatabaseUrl(),
    issuer: origin(),
    apiUrl: process.env.COACH_DB_API_URL,
    provisioningSecret: process.env.COACH_DB_PROVISIONING_SECRET,
    entitled: (user) => coachEntitled(db, user.id),
  })
}
