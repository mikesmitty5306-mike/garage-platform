import { notFound } from 'next/navigation'
import { mockMode } from '@/lib/config'
import { requireUser } from '@/lib/session'
import { db } from '@/lib/db'
import { RemoteComparison, Shell, ActionLink } from '@/components/ui'
import { confirmDemo } from '@/app/actions'
export default async function Billing() {
  if (!mockMode()) notFound()
  const u = await requireUser()
  const subs = await db.subscription.findMany({
    where: { userId: u.id, source: 'stripe', status: 'active' },
    include: { product: true },
  })
  return (
    <Shell eyebrow="Local billing portal" title="Manage billing">
      <RemoteComparison productKeys={subs.map((s) => s.productKey)} />
      {subs.map((s) => (
        <div key={s.id} className="row">
          <h2>{s.product.name}</h2>
          <form action={confirmDemo}>
            <input type="hidden" name="plan" value={s.planId || ''} />
            <input type="hidden" name="cancel" value="yes" />
            <button className="btn secondary">Cancel demo subscription</button>
          </form>
        </div>
      ))}
      {!subs.length && <p>No active demo purchases.</p>}
      <ActionLink href="/dashboard">Return to dashboard</ActionLink>
    </Shell>
  )
}
