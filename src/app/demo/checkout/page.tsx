import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/session'
import { mockMode } from '@/lib/config'
import { products } from '@/products.config'
import { purchasable } from '@/lib/billing'
import { Shell } from '@/components/ui'
import { confirmDemo } from '@/app/actions'
export default async function Demo({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  if (!mockMode()) notFound()
  await requireUser()
  const p = purchasable((await searchParams).plan || '')
  return (
    <Shell
      eyebrow="Local checkout"
      title="Confirm subscription"
      description="This purchase is simulated. No card information is collected."
    >
      <div className="panel narrow">
        <h2>{products.find((v) => v.key === p.productKey)?.name}</h2>
        <p>
          USD ${p.amount} per {p.interval}
        </p>
        <form action={confirmDemo}>
          <input type="hidden" name="plan" value={p.id} />
          <button className="btn">Confirm demo purchase</button>
        </form>
      </div>
    </Shell>
  )
}
