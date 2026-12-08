import { test, expect, vi } from 'vitest'
import { createHmac, randomBytes } from 'node:crypto'
import { db } from '../src/lib/db'
import { enqueue, drain } from '../src/lib/outbox'
test('signed app deliveries retain stable IDs, back off on failure and retry', async () => {
  const secret = randomBytes(32).toString('hex')
  await db.appClient.create({
    data: {
      id: 'delivery-test',
      type: 'web',
      allowedScopes: [],
      redirectUris: [],
      webhookUrl: 'https://app.example.test/events',
      webhookSecretEnv: 'TEST_APP_SECRET',
    },
  })
  vi.stubEnv('TEST_APP_SECRET', secret)
  let first = true
  const requests: string[] = []
  const fake = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, options) => {
    const body = String(options?.body),
      headers = new Headers(options?.headers)
    expect(headers.get('x-platform-signature')).toBe(
      createHmac('sha256', secret)
        .update(headers.get('x-platform-timestamp') + '.' + body)
        .digest('hex'),
    )
    requests.push(JSON.parse(body).id)
    if (first) {
      first = false
      return new Response(null, { status: 503 })
    }
    return new Response(null, { status: 204 })
  })
  try {
    await db.$transaction((tx) => enqueue(tx, 'user.updated', { userId: 'test-user' }))
    await drain()
    const job = await db.delivery.findFirstOrThrow({ where: { target: 'app:delivery-test' } })
    expect(job.lastError).toContain('503')
    expect(job.nextAttempt.getTime()).toBeGreaterThan(Date.now())
    await drain()
    expect(requests.length).toBe(1)
    await db.delivery.update({ where: { id: job.id }, data: { nextAttempt: new Date(0) } })
    await drain()
    expect(requests).toEqual([job.id, job.id])
    expect(
      (await db.delivery.findUniqueOrThrow({ where: { id: job.id } })).deliveredAt,
    ).toBeTruthy()
  } finally {
    fake.mockRestore()
    vi.unstubAllEnvs()
    await db.appClient.delete({ where: { id: 'delivery-test' } })
  }
})

test('coach notification uses the configured mailbox and leaves intake answers in admin', async () => {
  vi.stubEnv('PLATFORM_LOCAL', '0')
  vi.stubEnv('COACH_INTAKE_EMAIL', 'coach@example.test')
  vi.stubEnv('EMAIL_FROM', 'office@example.test')
  vi.stubEnv('AUTH_RESEND_KEY', 'mock-mail-key')
  const fake = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }))
  try {
    const job = await db.delivery.create({
      data: {
        target: 'coach-email',
        kind: 'intake.submitted',
        payload: { subscriptionId: 'fixture-private-reference' },
      },
    })
    await drain()
    const call = fake.mock.calls.find(([url]) => url === 'https://api.resend.com/emails')
    const body = JSON.parse(String(call?.[1]?.body))
    expect(body).toMatchObject({ to: 'coach@example.test', from: 'office@example.test' })
    expect(body.text).toContain(process.env.APP_URL + '/admin')
    expect(body.text).not.toContain('fixture-private-reference')
    expect(new Headers(call?.[1]?.headers).get('Idempotency-Key')).toBe(job.id)
  } finally {
    fake.mockRestore()
    vi.unstubAllEnvs()
  }
})
