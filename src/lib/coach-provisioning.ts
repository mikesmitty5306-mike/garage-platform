import { deliveryError } from './security'
import type { Delivery } from '@prisma/client'
import { coachConnector } from '../connectors'
import { coachEntitled, lockCoachAccess, recordCoachState, syncCoachAccess } from './coach-access'
import { coachConnectorMode } from './config'
import { db } from './db'

const maxAttempts = 5

export function deliverCoachProvisioning(job: Delivery) {
  const { userId, revision, email, name } = job.payload as {
    userId: string
    revision: string
    email: string
    name: string | null
  }
  return db.$transaction(
    async (tx) => {
      await lockCoachAccess(tx, userId)
      const claimed = await tx.delivery.updateMany({
        where: { id: job.id, attempts: job.attempts, deliveredAt: null, failedAt: null },
        data: { attempts: { increment: 1 } },
      })
      if (!claimed.count) return
      const access = await tx.coachDatabaseAccess.findUnique({ where: { userId } })
      const complete = () =>
        tx.delivery.update({
          where: { id: job.id },
          data: { deliveredAt: new Date(), lastError: null },
        })
      if (access?.revision !== revision) {
        await complete()
        return
      }
      const grant = job.kind === 'grant' || job.kind === 'resend'
      const entitled = await coachEntitled(tx, userId)
      if (entitled !== grant || coachConnectorMode() !== 'invite-api') {
        await syncCoachAccess(tx, userId, entitled)
        await complete()
        return
      }
      const user = { id: userId, email, name }
      let invited = false
      try {
        const api = coachConnector()
        if (grant) invited = (await api.grant(user, revision)) === 'invited'
        else await api.revoke(user, revision)
      } catch (error) {
        const attempt = job.attempts + 1
        const lastError = deliveryError(error)
        const lastResult = job.kind + ' attempt ' + attempt + ': ' + lastError
        if (attempt >= maxAttempts) {
          await recordCoachState(
            tx,
            userId,
            access.status === 'active' ? 'active' : grant ? 'pending' : 'to_remove',
            'invite-api',
            job.kind + '_failed',
            lastResult + ' (manual action required)',
            { target: 'coach-db-email' },
          )
          await tx.delivery.update({
            where: { id: job.id },
            data: { failedAt: new Date(), lastError },
          })
        } else {
          await tx.coachDatabaseAccess.update({ where: { userId }, data: { lastResult } })
          await tx.delivery.update({
            where: { id: job.id },
            data: {
              nextAttempt: new Date(Date.now() + 30_000 * 2 ** job.attempts),
              lastError,
            },
          })
        }
        return
      }
      await recordCoachState(
        tx,
        userId,
        grant ? 'active' : 'revoked',
        'invite-api',
        invited ? 'invitation_sent' : grant ? 'access_restored' : 'account_removed',
        invited ? 'Invitation sent' : grant ? 'Access restored' : 'Revoke succeeded',
        { invitationSentAt: invited ? new Date() : null },
      )
      await complete()
    },
    { timeout: 20000 },
  )
}
