import { customerEmail } from './customer-mail'
import { deliveryError } from './security'
import { Prisma } from '@prisma/client'
import { createHmac } from 'node:crypto'
import { db, type Tx } from './db'
import {
  coachDatabaseUrl,
  lockCoachAccess,
  coachEntitled,
  reconcileCoachAccess,
} from './coach-access'
import { intakeEmail, coachAccessEmail } from '../content/email'
import { sendEmail } from './email'
import { required, origin, mockMode } from './config'
import { deliverCoachProvisioning } from './coach-provisioning'
export async function enqueue(tx: Tx, kind: string, payload: Prisma.InputJsonObject) {
  const apps = await tx.appClient.findMany({ where: { webhookUrl: { not: null } } })
  const targets = apps.map((a) => 'app:' + a.id)
  if (targets.length)
    await tx.delivery.createMany({ data: targets.map((target) => ({ target, kind, payload })) })
}
export async function drain(limit = 100) {
  const jobs = await db.delivery.findMany({
    where: { deliveredAt: null, failedAt: null, nextAttempt: { lte: new Date() } },
    orderBy: { nextAttempt: 'asc' },
    take: limit,
  })
  for (const job of jobs) {
    if (job.target === 'coach-db-api') {
      await deliverCoachProvisioning(job)
      continue
    }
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
              const customer = ['account_created', 'invitation_requested'].includes(job.kind)
              const escalation = ['grant_failed', 'revoke_failed', 'resend_failed'].includes(job.kind)
              const recipient = customer
                ? data.email
                : escalation
                  ? required('ADMIN_EMAILS')
                      .split(',')
                      .map((email) => email.trim())
                      .filter(Boolean)
                  : required('COACH_INTAKE_EMAIL')
              await sendEmail(
                recipient,
                coachAccessEmail(
                  job.kind,
                  data.email,
                  data.name,
                  customer
                    ? coachDatabaseUrl()
                    : escalation
                      ? origin() + '/admin/coach-database'
                      : undefined,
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
      if (job.target === 'customer-email') {
        const user = await db.user.findUniqueOrThrow({ where: { id: data.userId }, select: { email: true } })
        if (!mockMode()) await sendEmail(user.email, customerEmail(job.kind, data), job.id)
      } else if (job.target === 'coach-email') {
        if (!mockMode())
          await sendEmail(required('COACH_INTAKE_EMAIL'), intakeEmail(origin() + '/admin'), job.id)
      } else if (job.target === 'connector') {
        // Deliveries created by older releases have no access revision.
        await reconcileCoachAccess(data.userId)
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
      const message = deliveryError(error)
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
          lastError: message,
          nextAttempt: new Date(
            Date.now() + Math.min(86400, 2 ** Math.min(16, job.attempts) * 30) * 1000,
          ),
        },
      })
    }
  }
}
