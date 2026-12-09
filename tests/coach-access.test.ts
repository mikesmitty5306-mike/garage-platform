import { fakeCoachApi } from './fixtures/coach-api'
import { coachConnector } from '../src/connectors'
import { expect, test, vi } from 'vitest'
import { db } from '../src/lib/db'
import { confirmCoachAccess } from '../src/lib/coach-access'
import { recordSubscription } from '../src/lib/entitlements'
import { drain } from '../src/lib/outbox'

test('managed invitations, retries, terminal failure, removal and resubscription', async () => {
  const user = await db.user.create({ data: { name: 'Casey', email: 'casey@example.test' } })
  const admin = await db.user.findUniqueOrThrow({ where: { email: 'admin@example.test' } })
  const where = { userId: user.id }
  const state = () => db.coachDatabaseAccess.findUniqueOrThrow({ where })
  const change = (status: string, cancelAtPeriodEnd = false) =>
    db.$transaction((tx) =>
      recordSubscription(tx, 'stripe', {
        subject: where,
        productKey: 'coach-db',
        externalId: 'managed-cycle',
        status,
        cancelAtPeriodEnd,
        currentPeriodEnd: new Date(Date.now() + 86400000),
      }),
    )
  const url = 'https://database.example.test/login'
  await drain()
  vi.stubEnv('PLATFORM_LOCAL', '0')
  vi.stubEnv('COACH_DB_URL', url)
  vi.stubEnv('COACH_INTAKE_EMAIL', 'intake@example.test')
  vi.stubEnv('EMAIL_FROM', 'office@example.test')
  vi.stubEnv('AUTH_RESEND_KEY', 'mock')
  const mail = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }))
  try {
    await change('active')
    await change('active')
    const pending = await state()
    expect(pending.status).toBe('pending')
    mail.mockResolvedValueOnce(new Response(null, { status: 503 }))
    await drain()
    const failed = await db.delivery.findFirstOrThrow({
      where: {
        target: 'coach-db-email',
        payload: { path: ['revision'], equals: pending.revision },
      },
    })
    expect(failed.lastError).toContain('503')
    await db.delivery.update({ where: { id: failed.id }, data: { nextAttempt: new Date(0) } })
    await drain()
    expect(
      mail.mock.calls
        .slice(0, 2)
        .map((call) => new Headers(call[1]?.headers).get('Idempotency-Key')),
    ).toEqual([failed.id, failed.id])
    const messages = () => mail.mock.calls.map((call) => JSON.parse(String(call[1]?.body)))
    expect(messages()[1]).toMatchObject({
      to: 'intake@example.test',
      text: 'New Coach Database subscriber: Casey, casey@example.test. Send them a Coach Database invitation.',
    })
    await expect(confirmCoachAccess(user.id, user.id, pending.revision, 'created')).rejects.toThrow(
      'Administrator',
    )
    expect(await confirmCoachAccess(admin.id, user.id, pending.revision, 'created')).toBe(true)
    expect(await confirmCoachAccess(admin.id, user.id, pending.revision, 'created')).toBe(false)
    await drain()
    expect(messages()[2]).toMatchObject({ to: user.email, text: expect.stringContaining(url) })
    await change('active', true)
    await change('past_due')
    expect((await state()).status).toBe('active')
    await change('unpaid')
    const removal = await state()
    expect(removal.status).toBe('to_remove')
    await drain()
    expect(messages()[3]).toMatchObject({
      to: 'intake@example.test',
      text: 'Remove Coach Database access for casey@example.test',
    })
    expect(await confirmCoachAccess(admin.id, user.id, removal.revision, 'removed')).toBe(true)
    expect(await db.coachDatabaseAccess.findUnique({ where })).toBeNull()
    await change('unpaid')
    expect(await db.coachDatabaseAccess.findUnique({ where })).toBeNull()
    expect(
      (await db.auditLog.findMany({ where: { subject: user.id } })).map((log) => log.action),
    ).toEqual(
      expect.arrayContaining([
        'coach-db.provision',
        'coach-db.email_failed',
        'coach-db.email_delivered',
        'coach-db.account_created',
        'coach-db.to_remove',
        'coach-db.account_removed',
      ]),
    )
    await change('active')
    await change('canceled')
    await change('active')
    expect(await confirmCoachAccess(admin.id, user.id, pending.revision, 'created')).toBe(false)
    await drain()
    expect(mail).toHaveBeenCalledTimes(5)
    expect((await state()).status).toBe('pending')
    expect(
      await db.auditLog.count({ where: { subject: user.id, action: 'coach-db.email_superseded' } }),
    ).toBe(2)
  } finally {
    mail.mockRestore()
    vi.unstubAllEnvs()
  }
})

test('automated access retries the same event, notifies the customer, and escalates exhausted jobs', async () => {
  await drain()
  const admin = await db.user.findUniqueOrThrow({ where: { email: 'admin@example.test' } })
  const user = await db.user.create({ data: { name: 'André', email: 'coach+api@example.test' } })
  const where = { userId: user.id }
  const state = () => db.coachDatabaseAccess.findUniqueOrThrow({ where })
  const change = (status: string) =>
    db.$transaction((tx) =>
      recordSubscription(tx, 'stripe', {
        externalId: 'api-cycle',
        subject: where,
        productKey: 'coach-db',
        status,
        currentPeriodEnd: null,
      }),
    )
  const server = fakeCoachApi('fixture')
  const mail: { to: string | string[]; text: string }[] = []
  vi.stubEnv('PLATFORM_LOCAL', '0')
  vi.stubEnv('COACH_DB_URL', 'https://coach.example.test')
  vi.stubEnv('COACH_DB_API_URL', 'https://coach.example.test')
  vi.stubEnv('COACH_DB_PROVISIONING_SECRET', 'fixture')
  vi.stubEnv('ADMIN_EMAILS', admin.email)
  vi.stubEnv('EMAIL_FROM', 'office@example.test')
  vi.stubEnv('AUTH_RESEND_KEY', 'mock')
  const transport = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (String(input) === 'https://api.resend.com/emails') {
      mail.push(JSON.parse(String(init?.body)))
      return new Response()
    }
    return server.fetch(input, init)
  })
  async function retry(revision: string) {
    await db.delivery.updateMany({
      where: { target: 'coach-db-api', payload: { path: ['revision'], equals: revision } },
      data: { nextAttempt: new Date(0) },
    })
    await drain()
  }
  try {
    await change('active')
    await change('canceled')
    await change('active')
    const queued = await state()
    expect(queued).toMatchObject({ status: 'granting', connectorMode: 'invite-api' })
    await expect(coachConnector().open(user)).rejects.toThrow('Access required')
    server.fail = true
    await drain()
    expect((await state()).lastResult).toContain('503')
    const waiting = await db.delivery.findFirstOrThrow({
      where: { target: 'coach-db-api', payload: { path: ['revision'], equals: queued.revision } },
    })
    expect(waiting.attempts).toBe(1)
    expect(waiting.nextAttempt.getTime()).toBeGreaterThan(Date.now())
    await drain()
    expect(server.calls).toHaveLength(1)
    expect(mail).toHaveLength(0)
    expect(await confirmCoachAccess(admin.id, user.id, queued.revision, 'created')).toBe(false)
    server.fail = false
    await retry(queued.revision)
    expect(server.calls.map((call) => call.body.event_id)).toEqual([
      queued.revision,
      queued.revision,
    ])
    expect(await state()).toMatchObject({ status: 'active', lastResult: 'Grant succeeded' })
    expect(await coachConnector().open(user)).toContain('coach.example.test')
    await drain()
    expect(mail).toEqual([
      expect.objectContaining({
        to: user.email,
        text: expect.stringContaining('invitation is on its way'),
      }),
    ])

    await change('canceled')
    await drain()
    expect(await state()).toMatchObject({ status: 'revoked', lastResult: 'Revoke succeeded' })
    expect(await coachConnector().status(user)).toBe(false)
    await change('active')
    server.fail = true
    for (const operation of ['grant', 'revoke']) {
      const { revision } = await state()
      for (let n = 0; n < 5; n++) await retry(revision)
      const task = await state()
      expect(task.status).toBe(operation === 'grant' ? 'pending' : 'to_remove')
      expect(task.lastResult).toContain('attempt 5')
      expect(
        await db.delivery.findFirst({
          where: { failedAt: { not: null }, payload: { path: ['revision'], equals: revision } },
        }),
      ).toMatchObject({ attempts: 5 })
      await change(operation === 'grant' ? 'active' : 'canceled')
      await retry(revision)
      expect(server.calls.filter((call) => call.body.event_id === revision)).toHaveLength(5)
      expect(mail.at(-1)).toMatchObject({
        to: [admin.email],
        text: expect.stringContaining(user.email),
      })
      expect(
        await confirmCoachAccess(
          admin.id,
          user.id,
          task.revision,
          operation === 'grant' ? 'created' : 'removed',
        ),
      ).toBe(true)
      if (operation === 'grant') await change('canceled')
    }
    expect((await state()).status).toBe('revoked')
  } finally {
    transport.mockRestore()
    vi.unstubAllEnvs()
  }
})
