import type Stripe from 'stripe'
import { db } from './db'
import { lock } from './entitlements'
import { syncStripe } from './billing'
export async function reconcileStripe(stripe: Stripe) {
  const failures: string[] = []
  const reconcileOne = async (id: string) => {
    try {
      await db.$transaction(
        async (tx) => {
          await lock(tx, 'stripe/' + id)
          await syncStripe(tx, await stripe.subscriptions.retrieve(id))
        },
        { timeout: 30000 },
      )
    } catch {
      failures.push(id)
    }
  }
  const visited = new Set<string>()
  try {
    for await (const sub of stripe.subscriptions.list({ status: 'all', limit: 100 })) {
      if (sub.status === 'canceled') continue
      await reconcileOne(sub.id)
      visited.add(sub.id)
    }
  } catch {
    failures.push('Stripe subscription listing')
  }
  for (const row of await db.subscription.findMany({
    where: { source: 'stripe', status: { not: 'canceled' } },
  })) {
    if (!visited.has(row.externalId)) await reconcileOne(row.externalId)
  }

  return failures
}
