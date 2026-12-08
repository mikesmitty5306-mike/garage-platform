import Image from 'next/image'
import { notFound } from 'next/navigation'
import { products, plansFor } from '@/products.config'
import { Shell, Notice, ProductPhoto } from '@/components/ui'
import { SubscribeForm } from '@/components/subscribe-form'
import { joinWaitlist } from '@/app/actions'
function visibleProduct(key: string) {
  const product = products.find((item) => item.key === key && item.status !== 'hidden')
  if (!product) notFound()
  return product
}

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }) {
  const product = visibleProduct((await params).key)
  return { title: product.name, description: product.description }
}

export default async function Product({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>
  searchParams: Promise<{ notice?: string }>
}) {
  const { key } = await params
  const p = visibleProduct(key)
  const { notice } = await searchParams
  const [plan] = plansFor(p)
  return (
    <Shell eyebrow={p.audience} title={p.name}>
      <div className="detail-grid">
        <div className="detail-copy">
          {[
            ['What it is', p.description],
            ["Who it's for", p.who],
            ['Requirements', p.requirements],
            ["What's included", p.includes],
            ['How it works', p.process],
          ].map(([heading, body]) => (
            <section key={heading}>
              <h2>{heading}</h2>
              <p>{body}</p>
            </section>
          ))}
          <section>
            <h2>Price</h2>
            <p className="price">
              <strong>${plan.amount}</strong> / month
            </p>
            {p.status === 'live' ? (
              <>
                {notice === 'name' && <Notice>Enter your name for the database invitation.</Notice>}
                <SubscribeForm product={p} planId={plan.id} />
              </>
            ) : (
              <>
                <p>Coming soon. Enter your email to join the waitlist.</p>
                {notice === 'joined' ? (
                  <Notice>Your email is on the waitlist.</Notice>
                ) : (
                  <form action={joinWaitlist} className="stack">
                    <input type="hidden" name="product" value={key} />
                    {notice && (
                      <Notice>
                        {notice === 'limit'
                          ? 'Try again in one minute.'
                          : 'Enter a valid email address.'}
                      </Notice>
                    )}
                    <label>
                      Email address
                      <input
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                        maxLength={254}
                      />
                    </label>
                    <button className="btn">Join waitlist</button>
                  </form>
                )}
              </>
            )}
          </section>
        </div>
        <ProductPhoto product={p} priority />
      </div>
      {p.key === 'coach-db' && (
        <figure className="database-chart">
          <Image
            src="/brand/photos/coach-database-chart.webp"
            width={1206}
            height={1878}
            sizes="(max-width: 680px) 100vw, 600px"
            alt="Example Coach Database chart: one athlete's vertical jump results over time compared with the population mean and one standard deviation above and below."
          />
          <figcaption>
            Example output: an athlete&apos;s results compared with the population mean and standard
            deviation.
          </figcaption>
        </figure>
      )}
    </Shell>
  )
}
