import { Prisma } from '@prisma/client'
import { createHmac } from 'node:crypto'
import { db, type Tx } from './db'
import { coachDatabaseUrl, lockCoachAccess, coachEntitled } from './coach-access'
import { intakeEmail, coachAccessEmail } from '../content/email'
import { sendEmail } from './email'
import { required, origin, mockMode } from './config'
import { coachConnector } from '../connectors'
export async function enqueue(tx: Tx, kind: string, payload: Prisma.InputJsonObject) {
  const apps = await tx.appClient.findMany({ where: { webhookUrl: { not: null } } })
  const targets = apps.map((a) => 'app:' + a.id)
  if (targets.length)
    await tx.delivery.createMany({ data: targets.map((target) => ({ target, kind, payload })) })
}
export async function drain(limit = 100) {
  const jobs = await db.delivery.findMany({
    where: { deliveredAt: null, nextAttempt: { lte: new Date() } },
    orderBy: { nextAttempt: 'asc' },
    take: limit,
  })
  for (const job of jobs) {
    const claimed = await db.delivery.updateMany({
      where: { id: job.id, deliveredAt: null, nextAttempt: job.nextAttempt },
      data: { nextAttempt: new Date(Date.now() + 60_000), attempts: { increment: 1 } },
    })
    if (!claimed.count) continue
    try {
      const data = job.payload as Record<string, string>
      if (job.target === 'coach-db-email') {
        await db.$transaction(
          async (tx) => {
            await lockCoachAccess(tx, data.userId)
            const task = await tx.coachDatabaseAccess.findUnique({ where: { userId: data.userId } })
            const current =
              task?.revision === data.revision &&
              (await coachEntitled(tx, data.userId)) === (data.status !== 'to_remove')
            if (current && !mockMode()) {
              const customer = job.kind === 'account_created'
              await sendEmail(
                customer ? data.email : required('COACH_INTAKE_EMAIL'),
                coachAccessEmail(
                  job.kind,
                  data.email,
                  data.name,
                  customer ? coachDatabaseUrl() : undefined,
                ),
                job.id,
              )
            }
            await tx.auditLog.create({
              data: {
                action: current ? 'coach-db.email_delivered' : 'coach-db.email_superseded',
                subject: data.userId,
                detail: JSON.stringify({
                  deliveryId: job.id,
                  kind: job.kind,
                  simulated: mockMode(),
                }),
              },
            })
            await tx.delivery.update({
              where: { id: job.id },
              data: { deliveredAt: new Date(), lastError: null },
            })
          },
          { timeout: 20000 },
        )
        continue
      }
      if (job.target === 'coach-email') {
        if (!mockMode())
          await sendEmail(required('COACH_INTAKE_EMAIL'), intakeEmail(origin() + '/admin'), job.id)
      } else if (job.target === 'connector') {
        const { userProducts } = await import('./entitlements')
        const user = await db.user.findUniqueOrThrow({ where: { id: data.userId } })
        const active = (await userProducts(user.id)).some(
          (p) => p.productKey === data.productKey && p.active,
        )
        const connector = coachConnector()
        if (job.kind !== 'reconcile' || (await connector.status(user)) !== active)
          await (active ? connector.grant(user) : connector.revoke(user))
      } else {
        const app = await db.appClient.findUniqueOrThrow({ where: { id: job.target.slice(4) } })
        if (!app.webhookUrl || !app.webhookSecretEnv)
          throw new Error('Missing app webhook settings')
        const timestamp = String(Math.floor(Date.now() / 1000))
        const body = JSON.stringify({ id: job.id, type: job.kind, data: job.payload })
        const signature = createHmac('sha256', required(app.webhookSecretEnv))
          .update(timestamp + '.' + body)
          .digest('hex')
        const response = await fetch(app.webhookUrl, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
          headers: {
            'content-type': 'application/json',
            'x-platform-timestamp': timestamp,
            'x-platform-signature': signature,
          },
          body,
        })
        if (!response.ok) throw new Error('HTTP ' + response.status)
      }
      await db.delivery.update({
        where: { id: job.id },
        data: { deliveredAt: new Date(), lastError: null },
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Delivery failed'
      if (job.target === 'coach-db-email') {
        await db.auditLog.create({
          data: {
            action: 'coach-db.email_failed',
            subject: (job.payload as { userId: string }).userId,
            detail: JSON.stringify({
              deliveryId: job.id,
              kind: job.kind,
              attempt: job.attempts + 1,
            }),
          },
        })
      }
      await db.delivery.update({
        where: { id: job.id },
        data: {
          lastError: message.slice(0, 200),
          nextAttempt: new Date(
            Date.now() + Math.min(86400, 2 ** Math.min(16, job.attempts) * 30) * 1000,
          ),
        },
      })
    }
  }
}
