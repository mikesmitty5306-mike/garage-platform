import { createServer } from 'node:http'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { fakeCoachApi } from './fixtures/coach-api'
import { coachConnectorMode } from '../src/lib/config'
import { missingEnvironment } from '../src/lib/startup'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { randomBytes } from 'node:crypto'
import { jwtVerify } from 'jose'
import { createConnector } from '../src/connectors'
const user = { id: 'user1', email: 'user@example.test' },
  url = 'https://resource.example.test/records',
  issuer = 'https://platform.example.test'
beforeEach(() => {
  vi.stubEnv('PLATFORM_LOCAL', '1')
})
afterEach(() => vi.unstubAllEnvs())
test.each(['gated-link', 'signed-redirect'])(
  '%s uses current entitlement and opens the fake tool',
  async (kind) => {
    let active = false
    const secret = randomBytes(32).toString('hex')
    const c = createConnector(kind, { url, issuer, secret, entitled: async () => active })
    expect(await c.status(user)).toBe(false)
    await expect(c.open(user)).rejects.toThrow()
    active = true
    await c.grant(user)
    expect(await c.status(user)).toBe(true)
    const destination = new URL(await c.open(user))
    if (kind === 'signed-redirect') {
      const { payload } = await jwtVerify(
        destination.searchParams.get('token')!,
        new TextEncoder().encode(secret),
        { issuer, audience: new URL(url).origin, algorithms: ['HS256'] },
      )
      expect(payload.sub).toBe(user.id)
      expect(payload.exp! - payload.iat!).toBe(60)
    } else expect(destination.href).toBe(url)
    active = false
    await c.revoke(user)
    await expect(c.open(user)).rejects.toThrow()
  },
)
test('invite API signs grant and revoke bodies and the encoded status path', async () => {
  const secret = randomBytes(32).toString('hex')
  const server = fakeCoachApi(secret)
  const coach = { ...user, email: 'coach+spring@example.test', name: 'Renée "R"' }
  const settings = {
    url,
    issuer,
    entitled: async () => true,
    apiUrl: 'https://coach.example.test/',
    provisioningSecret: secret,
    fetcher: server.fetch,
  }
  const api = createConnector('invite-api', settings)
  await expect(
    createConnector('invite-api', { ...settings, provisioningSecret: 'wrong' }).grant(coach, 'x'),
  ).rejects.toThrow('401')
  expect(await api.status(coach)).toBe(false)
  expect(await api.grant(coach, 'event-1')).toBe('invited')
  expect(await api.grant(coach, 'event-1')).toBe('invited')
  expect(await api.status(coach)).toBe(true)
  await api.revoke(coach, 'event-2')
  expect(await api.status(coach)).toBe(false)
  expect(server.calls.map((call) => call.body)).toEqual([
    { email: coach.email, name: coach.name, event_id: 'event-1' },
    { email: coach.email, name: coach.name, event_id: 'event-1' },
    { email: coach.email, event_id: 'event-2' },
  ])
})

test.each([
  { state: 'invited', invite_url: 'https://coach.example.test/setup?token=private' },
  { state: 'invited', invite_url: 'https://coach.example.test/setup', expires_at: 'yesterday' },
  { state: 'active', login_url: 'javascript:void(0)' },
  { state: 'other', login_url: 'https://coach.example.test' },
])(
  'rejects an unusable grant response without sending email or exposing its contents',
  async (body) => {
    vi.stubEnv('PLATFORM_LOCAL', '0')
    const mail = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected email'))
    try {
      const connector = createConnector('invite-api', {
        url,
        issuer,
        entitled: async () => true,
        apiUrl: url,
        provisioningSecret: 'fixture',
        fetcher: async () => Response.json(body),
      })
      await expect(connector.grant(user)).rejects.toThrow(
        /^Invalid Coach Database (grant response|invitation expiry)$/,
      )
      expect(mail).not.toHaveBeenCalled()
    } finally {
      mail.mockRestore()
    }
  },
)

test.each([
  ['', '', 'managed-access', []],
  ['https://coach.example.test', '', 'managed-access', ['COACH_DB_PROVISIONING_SECRET']],
  ['', 'fixture', 'managed-access', ['COACH_DB_API_URL']],
  ['https://coach.example.test', 'fixture', 'invite-api', []],
] as const)(
  'selects a connector and checks the optional provisioning pair',
  (apiUrl, secret, mode, missing) => {
    vi.stubEnv('COACH_DB_API_URL', apiUrl)
    vi.stubEnv('COACH_DB_PROVISIONING_SECRET', secret)
    try {
      expect(coachConnectorMode()).toBe(mode)
      expect(
        missingEnvironment().filter((name) =>
          ['COACH_DB_API_URL', 'COACH_DB_PROVISIONING_SECRET'].includes(name),
        ),
      ).toEqual(missing)
    } finally {
      vi.unstubAllEnvs()
    }
  },
)

test('a Coach Database HTTP server accepts the signatures on the wire', async () => {
  const secret = randomBytes(32).toString('hex')
  const api = fakeCoachApi(secret)
  const http = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk)
    const response = await api.fetch(new URL(req.url!, 'http://localhost'), {
      method: req.method,
      headers: Object.fromEntries(
        Object.entries(req.headers).map(([name, value]) => [name, String(value)]),
      ),
      body: chunks.length ? Buffer.concat(chunks).toString('utf8') : undefined,
    })
    res.writeHead(response.status)
    res.end(await response.text())
  })
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  try {
    const connector = createConnector('invite-api', {
      url,
      issuer,
      entitled: async () => true,
      apiUrl: 'http://127.0.0.1:' + (http.address() as AddressInfo).port,
      provisioningSecret: secret,
    })
    const coach = { ...user, name: 'Año', email: 'coach+http@example.test' }
    await connector.grant(coach, 'http-grant')
    expect(await connector.status(coach)).toBe(true)
    await connector.revoke(coach, 'http-revoke')
    expect(await connector.status(coach)).toBe(false)
  } finally {
    await new Promise<void>((resolve) => http.close(() => resolve()))
  }
})
