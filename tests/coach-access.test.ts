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
