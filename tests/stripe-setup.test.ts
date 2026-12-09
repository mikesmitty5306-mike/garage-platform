import { spawnSync } from 'node:child_process'
import type Stripe from 'stripe'
import { expect, test, vi } from 'vitest'
import { setupStripeCatalog } from '../scripts/stripe-setup'
import { products } from '../src/products.config'

test('Stripe setup provisions configured monthly prices and retires only managed offers', async () => {
  const owned = { id: 'platform_training', metadata: { platform_key: 'training' } }
  const removed = { id: 'platform_retired', metadata: { platform_key: 'retired' } }
  const updateProduct = vi.fn(),
    updatePrice = vi.fn()
  const createPrice = vi.fn(async (data: { lookup_key: string }) => ({ id: data.lookup_key }))
  const stripe = {
    products: {
      retrieve: async () => ({ name: 'Old name', active: true, default_price: 'old_price' }),
      update: updateProduct,
      list: () => [owned, removed, { id: 'unrelated', metadata: {} }],
    },
    prices: {
      list: (query: { product?: string }) =>
        query.product
          ? [
              { id: 'old_annual', lookup_key: 'platform_training_year_190_usd' },
              { id: 'old_monthly', lookup_key: 'platform_training_month_19_usd' },
              { id: 'current', lookup_key: 'platform_training_month_150_usd' },
              { id: 'outside_setup', lookup_key: 'external' },
            ]
          : { data: [] },
      create: createPrice,
      update: updatePrice,
    },
  }
  const output = vi.spyOn(console, 'log').mockImplementation(() => {})
  try {
    await setupStripeCatalog(stripe as unknown as Stripe)
    expect(createPrice.mock.calls.map(([data]) => data)).toMatchObject(
      products.map((p) => ({
        product: 'platform_' + p.key,
        unit_amount: p.monthly * 100,
        recurring: { interval: 'month' },
      })),
    )
    expect(updateProduct).toHaveBeenCalledWith(owned.id, {
      name: 'Remote Training',
      description:
        'An individualised program built by the trainer. No direct contact with the trainer.',
      active: true,
    })
    expect(updateProduct).toHaveBeenCalledWith(removed.id, { active: false })
    expect(updatePrice.mock.calls).toEqual([
      ['old_annual', { active: false }],
      ['old_monthly', { active: false }],
    ])
    expect(output).toHaveBeenCalledTimes(products.length)
  } finally {
    output.mockRestore()
  }
})

test('live catalog changes require both the live flag and a live key', () => {
  for (const [flags, key, mode] of [
    [[], 'sk_live_fixture', 'test'],
    [['--live'], 'sk_test_fixture', 'live'],
  ] as const) {
    const result = spawnSync(
      process.execPath,
      ['--import', 'tsx', 'scripts/stripe-setup.ts', ...flags],
      {
        env: { ...process.env, STRIPE_SECRET_KEY: key },
        encoding: 'utf8',
      },
    )
    expect(result.status).toBe(1)
    expect(result.stderr.trim()).toBe('Provide a Stripe ' + mode + '-mode secret key')
  }
})
