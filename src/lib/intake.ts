import { queueCustomerMail } from './customer-mail'
import { db, type Tx } from './db'
import { products } from '../products.config'

export const intakeFields = {
  name: { label: 'Name', limit: 100 },
  sport: { label: 'Sport', limit: 100 },
  position: { label: 'Position', limit: 100 },
  age: { label: 'Age', limit: 3 },
  goals: { label: 'Goals', limit: 1000 },
  injuries: { label: 'Injuries', limit: 1000 },
  availability: { label: 'Availability', limit: 500 },
}

export async function coachingSubscription(userId: string, productKey: string, tx: Tx = db) {
  if (!products.some((p) => p.key === productKey && p.kind === 'coaching')) return null
  return tx.subscription.findFirst({
    where: {
      userId,
      productKey,
      source: 'stripe',
      status: { in: ['active', 'trialing'] },
      OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gt: new Date() } }],
    },
    include: { intake: { select: { subscriptionId: true } } },
    orderBy: { currentPeriodEnd: 'desc' },
  })
}

export async function saveIntake(userId: string, productKey: string, form: FormData) {
  const values = {} as Record<keyof typeof intakeFields, string>
  for (const key of Object.keys(intakeFields) as (keyof typeof intakeFields)[]) {
    const value = form.get(key)
    if (typeof value !== 'string' || !value.trim() || value.trim().length > intakeFields[key].limit)
      return 'invalid'
    values[key] = value.trim()
  }
  if (!/^\d{1,3}$/.test(values.age) || Number(values.age) < 1 || Number(values.age) > 120)
    return 'invalid'
  return db.$transaction(async (tx) => {
    const sub = await coachingSubscription(userId, productKey, tx)
    if (!sub) return 'unavailable'
    const result = await tx.coachingIntake.createMany({
      data: { subscriptionId: sub.id, ...values, age: Number(values.age) },
      skipDuplicates: true,
    })
    if (result.count) {
      await queueCustomerMail(tx, sub, 'intake_received')
      await tx.delivery.create({
        data: {
          target: 'coach-email',
          kind: 'intake.submitted',
          payload: { subscriptionId: sub.id },
        },
      })
    }
    return 'saved'
  })
}
