import { db } from '../src/lib/db'
import { stripeClient } from '../src/lib/billing'
import { recompute } from '../src/lib/entitlements'
import { drain } from '../src/lib/outbox'
import { mockMode } from '../src/lib/config'
import { reconcileStripe } from '../src/lib/reconciliation'
async function main() {
  const failures = mockMode() ? [] : await reconcileStripe(stripeClient())

  const rows = await db.subscription.findMany({ distinct: ['userId', 'orgId', 'productKey'] })
  for (const { userId, orgId, productKey } of rows)
    await db.$transaction((tx) =>
      recompute(tx, userId ? { userId } : { orgId: orgId! }, productKey),
    )
  while (
    await db.delivery.count({
      where: { deliveredAt: null, failedAt: null, nextAttempt: { lte: new Date() } },
    })
  )
    await drain()
  await db.signInChallenge.deleteMany({ where: { expiresAt: { lt: new Date() } } })
  await db.rateBucket.deleteMany({ where: { expiresAt: { lt: new Date() } } })
  await db.authorizationCode.deleteMany({ where: { expiresAt: { lt: new Date() } } })
  await db.refreshToken.deleteMany({ where: { expiresAt: { lt: new Date() } } })
  if (failures.length) throw new Error('Reconciliation failed for ' + failures.join(', '))
}
main()
  .catch(() => {
    console.error('Billing reconciliation failed')
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
