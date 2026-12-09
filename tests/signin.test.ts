import { randomUUID } from 'node:crypto'
import { expect, test, vi } from 'vitest'
import { issueChallenge, redeemChallenge } from '../src/lib/email-signin'
import { db } from '../src/lib/db'
import { localReturn, deliveryError } from '../src/lib/security'
import { csvDownload } from '../src/lib/csv'

test('each challenge allows five code attempts across devices and expires after 15 minutes', async () => {
  const ip = randomUUID(),
    email = randomUUID() + '@example.test',
    now = Date.now()
  const m = (await issueChallenge(email, '/account', ip))!
  const row = await db.signInChallenge.findUniqueOrThrow({ where: { id: m.id } })
  expect(+row.expiresAt).toBeGreaterThanOrEqual(now + 900000)
  expect(+row.expiresAt).toBeLessThanOrEqual(Date.now() + 900000)
  expect(row.codeHash).not.toBe(m.code)
  expect(row.linkHash).not.toBe(new URL(m.url).hash.slice(1))
  const wrong = m.code === '000000' ? '000001' : '000000'
  const rejected = await Promise.all(
    Array.from({ length: 5 }, () => redeemChallenge(m.id, 'code', wrong, randomUUID())),
  )
  expect(rejected.filter((r) => r.error === 'incorrect')).toHaveLength(4)
  expect(rejected.filter((r) => r.error === 'locked')).toHaveLength(1)
  expect((await redeemChallenge(m.id, 'code', m.code, ip)).error).toBe('locked')
  expect(
    (await redeemChallenge(m.id, 'link', new URL(m.url).hash.slice(1), ip)).session,
  ).toBeTruthy()
})

test('simultaneous code and link confirmation create exactly one session', async () => {
  const ip = randomUUID(),
    m = (await issueChallenge(randomUUID() + '@example.test', '/', ip))!
  const results = await Promise.all([
    redeemChallenge(m.id, 'code', m.code, ip),
    redeemChallenge(m.id, 'link', new URL(m.url).hash.slice(1), ip),
  ])
  expect(results.filter((r) => r.session)).toHaveLength(1)
  expect(results.filter((r) => r.error === 'used')).toHaveLength(1)
})
test('request and verification limits apply across challenges by email and by IP', async (ctx) => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now())
  ctx.onTestFinished(() => {
    clock.mockRestore()
  })
  const email = randomUUID() + '@example.test',
    ip = randomUUID()
  const requests = []
  for (let i = 0; i < 8; i++) requests.push((await issueChallenge(email, '/', randomUUID()))!)
  expect(await issueChallenge(email, '/', randomUUID())).toBeNull()
  for (let i = 0; i < 20; i++)
    await redeemChallenge(requests[i % 8].id, 'code', 'invalid', randomUUID())
  expect(
    (await redeemChallenge(requests[0].id, 'code', requests[0].code, randomUUID())).error,
  ).toBe('limit')
  for (let i = 0; i < 30; i++)
    expect(await issueChallenge(randomUUID() + '@example.test', '/', ip)).toBeTruthy()
  expect(await issueChallenge(randomUUID() + '@example.test', '/', ip)).toBeNull()
  for (let i = 0; i < 60; i++) await redeemChallenge('absent', 'code', 'invalid', ip)
  expect(
    (await redeemChallenge(requests[0].id, 'link', new URL(requests[0].url).hash.slice(1), ip))
      .error,
  ).toBe('limit')
})
test('return URLs stay local, delivery diagnostics omit secrets and CSV cells are escaped', async () => {
  expect(localReturn(process.env.APP_URL + '//example.test')).toBe('/dashboard')
  expect(localReturn('/account?from=signin')).toBe('/account?from=signin')
  expect(deliveryError(new Error('sensitive fixture'))).toBe('Delivery failed')
  const csv = await csvDownload('export.csv', [
    ['=SUM(1,2)', ' +1', '@ref', '-2', '"normal"'],
  ]).text()
  expect(await csvDownload('export.csv', [['＝SUM(1)']]).text()).toBe(`"'＝SUM(1)"`)
  expect(csv).toBe('"\'=SUM(1,2)","\' +1","\'@ref","\'-2","""normal"""')
})

test('only a matching credential creates a session, including on the fifth code attempt', async () => {
  const email = randomUUID() + '@example.test',
    ip = randomUUID()
  const m = (await issueChallenge(email, '/', ip))!
  expect((await redeemChallenge(m.id, 'link', 'invalid', ip)).error).toBe('invalid')
  for (let i = 0; i < 4; i++)
    expect((await redeemChallenge(m.id, 'code', 'invalid', ip)).error).toBe('incorrect')
  expect(await db.user.count({ where: { email } })).toBe(0)
  expect((await redeemChallenge(m.id, 'code', m.code, ip)).session).toBeTruthy()
})
