import { expect, test, vi } from 'vitest'
import { randomBytes } from 'node:crypto'
import { jwtVerify } from 'jose'
import { createConnector } from '../src/connectors'
const user = { id: 'user1', email: 'user@example.test' },
  url = 'https://resource.example.test/records',
  issuer = 'https://platform.example.test'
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
test('invite API provisions, checks and removes membership idempotently', async () => {
  const members = new Set<string>()
  const fetcher = vi.fn(async (target: RequestInfo | URL, opts?: RequestInit) => {
    expect(new Headers(opts?.headers).get('authorization')).toBe('Bearer fake')
    const email = decodeURIComponent(new URL(String(target)).pathname.split('/').at(-1)!)
    if (opts?.method === 'PUT') members.add(email)
    if (opts?.method === 'DELETE') members.delete(email)
    return new Response(null, { status: members.has(email) ? 200 : 404 })
  })
  const c = createConnector('invite-api', {
    url,
    issuer,
    entitled: async () => true,
    apiUrl: 'https://fake.example.test',
    apiToken: 'fake',
    fetcher,
  })
  expect(await c.status(user)).toBe(false)
  await c.grant(user)
  await c.grant(user)
  expect(await c.status(user)).toBe(true)
  expect(await c.open(user)).toBe(url)
  await c.revoke(user)
  await c.revoke(user)
  expect(await c.status(user)).toBe(false)
})
