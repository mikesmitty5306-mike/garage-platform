import Link from 'next/link'
import { requireUser } from '@/lib/session'
import { db } from '@/lib/db'
import { userProducts } from '@/lib/entitlements'
import { products } from '@/products.config'
import { ProductPhoto, RemoteComparison, Shell, ActionLink, Notice } from '@/components/ui'
import { manageBilling } from '../actions'
import { mockMode } from '@/lib/config'
export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string }>
}) {
  const u = await requireUser()
  const [grants, coachAccess, subs] = await Promise.all([
    userProducts(u.id),
    db.coachDatabaseAccess.findUnique({ where: { userId: u.id } }),
    db.subscription.findMany({
      where: { OR: [{ userId: u.id }, { org: { memberships: { some: { userId: u.id } } } }] },
      include: { product: true, plan: true, intake: { select: { subscriptionId: true } } },
    }),
  ])
  const owned = products
    .filter((p) => p.kind === 'app')
    .filter((p) => grants.some((g) => g.active && g.productKey === p.key))
  return (
    <Shell eyebrow="Dashboard" title="Your dashboard">
      <nav className="account-nav">
        <Link className="textlink" href="/account">
          Account settings
        </Link>
        {u.roles.includes('admin') && (
          <Link className="textlink" href="/admin">
            Admin
          </Link>
        )}
      </nav>
      {(await searchParams).checkout && (
        <Notice>Checkout complete. Access appears once Stripe confirms your subscription.</Notice>
      )}
      <RemoteComparison
        productKeys={[...owned.map((p) => p.key), ...subs.map((s) => s.productKey)]}
      />
      <h2>App access</h2>
      {owned.length ? (
        <div className="aud-grid">
          {owned.map((p) => (
            <article className="panel" key={p.key}>
              <ProductPhoto product={p} />
              <h3>{p.name}</h3>
              <p>{p.description}</p>
              {p.key === 'coach-db' && coachAccess?.invitationSentAt && (
                <p>
                  Invitation sent{' '}
                  <time dateTime={coachAccess.invitationSentAt.toISOString()}>
                    {coachAccess.invitationSentAt.toUTCString()}
                  </time>
                </p>
              )}
              {p.key === 'coach-db' && coachAccess?.status !== 'active' ? (
                <p>Access being set up. You will receive an invitation by email.</p>
              ) : (
                <ActionLink href={p.destination}>Open {p.name}</ActionLink>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="panel narrow">
          <p>This account has no active app access.</p>
          <ActionLink href="/pricing">View plans</ActionLink>
        </div>
      )}
      <h2 className="subheading">Subscriptions</h2>
      {subs.length ? (
        <div className="tablebox">
          <table className="table">
            <thead>
              <tr>
                {['Product', 'Source', 'Status', 'Billing period ends'].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {subs.map((s) => (
                <tr key={s.id}>
                  <td>
                    {s.product.name}
                    {s.plan ? ' · ' + s.plan.interval : ''}
                    {s.userId === u.id &&
                      products.some((p) => p.key === s.productKey && p.kind === 'coaching') &&
                      ['active', 'trialing'].includes(s.status) &&
                      (!s.currentPeriodEnd || s.currentPeriodEnd > new Date()) &&
                      (s.intake ? (
                        <p>Intake submitted</p>
                      ) : (
                        <p>
                          <Link className="textlink" href={'/intake/' + s.productKey}>
                            Start intake
                          </Link>
                        </p>
                      ))}
                  </td>
                  <td>{s.source}</td>
                  <td>
                    {s.cancelAtPeriodEnd && s.currentPeriodEnd && s.currentPeriodEnd <= new Date()
                      ? 'Ended'
                      : {
                          past_due: 'Payment failed. Check your payment method.',
                          incomplete: 'Payment incomplete',
                          unpaid: 'Unpaid',
                          canceled: 'Ended',
                        }[s.status] || s.status}
                    {s.cancelAtPeriodEnd && (!s.currentPeriodEnd || s.currentPeriodEnd > new Date())
                      ? ' · ends at period close'
                      : ''}
                  </td>
                  <td>{s.currentPeriodEnd?.toISOString().slice(0, 10) || 'No expiry'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No subscriptions yet.</p>
      )}
      {(u.stripeCustomerId || mockMode()) && (
        <div className="account-nav">
          {/* The portal redirects to Stripe and needs a full browser navigation. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="textlink" href="/billing/history">
            Billing history
          </a>
          <form action={manageBilling}>
            <button className="btn secondary">Manage billing</button>
          </form>
        </div>
      )}
    </Shell>
  )
}
