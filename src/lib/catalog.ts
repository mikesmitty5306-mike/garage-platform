import { db } from './db'
import { products, plansFor, type ProductDefinition } from '../products.config'
export async function syncCatalog(catalog: ProductDefinition[] = products) {
  await db.$transaction(async (tx) => {
    for (const p of catalog) {
      const { key, name, status } = p
      await tx.product.upsert({
        where: { key },
        update: { name, status },
        create: { key, name, status },
      })
      for (const { id, productKey, interval, trialDays, stripePriceId } of plansFor(p)) {
        const data = { productKey, interval, trialDays, stripePriceId }
        await tx.plan.upsert({ where: { id }, create: { id, ...data }, update: data })
        if (stripePriceId) {
          const price = await tx.stripePrice.upsert({
            where: { id: stripePriceId },
            create: { id: stripePriceId, planId: id },
            update: {},
          })
          if (price.planId !== id)
            throw Error('A Stripe price cannot be reassigned to a different plan')
        }
      }
    }
  })
}
