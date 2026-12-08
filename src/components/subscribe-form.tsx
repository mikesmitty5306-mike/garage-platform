import { subscribe } from '@/app/actions'
import { currentUser } from '@/lib/session'
import type { ProductDefinition } from '@/products.config'

export async function SubscribeForm({
  product,
  planId,
}: {
  product: ProductDefinition
  planId: string
}) {
  const user = product.connector === 'managed-access' ? await currentUser() : null
  return (
    <form action={subscribe}>
      <input type="hidden" name="plan" value={planId} />
      {user && !user.name?.trim() && (
        <label>
          Name for your database invitation
          <input name="name" autoComplete="name" required maxLength={80} />
        </label>
      )}
      <button className="btn">Subscribe</button>
    </form>
  )
}
