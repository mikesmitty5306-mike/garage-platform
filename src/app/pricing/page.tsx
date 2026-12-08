import Link from 'next/link'
import { ProductPhoto, RemoteComparison, Shell } from '@/components/ui'
import { products, plansFor } from '@/products.config'
import { SubscribeForm } from '@/components/subscribe-form'
export default function Pricing() {
  const visible = products.filter((p) => p.status !== 'hidden')
  return (
    <Shell
      title="Monthly pricing"
      description="Prices are in US dollars. This platform bills monthly subscriptions through Stripe."
    >
      <RemoteComparison productKeys={visible.map((p) => p.key)} />
      <div className="aud-grid">
        {visible.map((p) => {
          const [plan] = plansFor(p)
          return (
            <article id={p.key} className="panel" key={p.key}>
              <ProductPhoto product={p} />
              <p className="eyebrow">{p.audience}</p>
              <h2>
                <Link href={'/products/' + p.key}>{p.name}</Link>
              </h2>
              <p>{p.description}</p>
              <p className="price">
                <strong>${plan.amount}</strong> / month
              </p>
              {p.status === 'live' ? (
                <SubscribeForm product={p} planId={plan.id} />
              ) : (
                <>
                  <p>Coming soon</p>
                  <Link className="btn secondary" href={'/products/' + p.key}>
                    Join waitlist
                  </Link>
                </>
              )}
            </article>
          )
        })}
      </div>
    </Shell>
  )
}
