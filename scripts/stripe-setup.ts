import { existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import Stripe from 'stripe'
import { products, plansFor, priceEnv } from '../src/products.config'
export async function setupStripeCatalog(stripe: Stripe) {
  const current = new Set<string>()
  for (const product of products) {
    const id = 'platform_' + product.key
    const copy = { name: product.name, description: product.description }
    let defaultPrice: string | Stripe.Price | null | undefined
    try {
      const existing = await stripe.products.retrieve(id)
      defaultPrice = existing.default_price
      if (
        !existing.active ||
        existing.name !== copy.name ||
        existing.description !== copy.description
      )
        await stripe.products.update(id, { ...copy, active: true })
    } catch (e) {
      if (!(e instanceof Stripe.errors.StripeInvalidRequestError) || e.code !== 'resource_missing')
        throw e
      await stripe.products.create({
        id,
        ...copy,
        metadata: { platform_key: product.key },
      })
    }
    for (const plan of plansFor(product)) {
      const lookup = ['platform', product.key, plan.interval, plan.amount, 'usd'].join('_')
      current.add(lookup)
      const existing = await stripe.prices.list({ lookup_keys: [lookup], active: true, limit: 1 })
      const price =
        existing.data[0] ??
        (await stripe.prices.create({
          product: id,
          lookup_key: lookup,
          transfer_lookup_key: true,
          unit_amount: plan.amount * 100,
          currency: 'usd',
          recurring: { interval: plan.interval },
        }))
      if (defaultPrice !== price.id) await stripe.products.update(id, { default_price: price.id })
      console.log(priceEnv(product.key, plan.interval) + '=' + price.id)
    }
  }
  // Retire only prices created by this setup script, including retired catalog entries.
  for await (const product of stripe.products.list({ active: true, limit: 100 })) {
    const key = product.metadata.platform_key
    if (!key || product.id !== 'platform_' + key) continue
    if (!products.some((p) => p.key === key)) {
      await stripe.products.update(product.id, { active: false })
      continue
    }
    for await (const price of stripe.prices.list({
      product: product.id,
      active: true,
      limit: 100,
    })) {
      if (price.lookup_key?.startsWith('platform_' + key + '_') && !current.has(price.lookup_key))
        await stripe.prices.update(price.id, { active: false })
    }
  }
}
class StripeModeError extends Error {}
async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env')
  const key = process.env.STRIPE_SECRET_KEY || ''
  const live = process.argv.includes('--live')
  const mode = live ? 'live' : 'test'
  if (!['sk', 'rk'].some((prefix) => key.startsWith(prefix + '_' + mode + '_')))
    throw new StripeModeError('Provide a Stripe ' + mode + '-mode secret key')
  await setupStripeCatalog(new Stripe(key))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e) => {
    console.error(
      e instanceof StripeModeError ? e.message : 'Stripe catalog setup failed',
    )
    process.exitCode = 1
  })
