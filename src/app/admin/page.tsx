import { effectiveRoles } from '@/lib/admin'
import { Records, AccessTable, IntakeTable, RecordPages } from './records'
import {
  listIntakes,
  listCoachAccess,
  pageWindow,
  filterValues,
  type AdminQuery,
} from '@/lib/admin-records'
import { adminUser } from '@/lib/session'
import { coachConnectorMode } from '@/lib/config'
import { db } from '@/lib/db'
import { products } from '@/products.config'
import { RemoteComparison, Shell, Notice } from '@/components/ui'
import { grant, sendAdminTestEmail } from '../actions'
import Link from 'next/link'
export default async function Admin({ searchParams }: { searchParams: Promise<AdminQuery> }) {
  await adminUser()
  const q = filterValues(await searchParams),
    window = pageWindow(q.page)
  const active = {
    status: 'active',
    OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gt: new Date() } }],
  }
  const [users, subs, events, jobs, logs, intakes, access, counts, pendingIntakes, accessCounts] =
    await Promise.all([
      db.user.findMany({ ...window, orderBy: { createdAt: 'desc' } }),
      db.subscription.findMany({
        ...window,
        orderBy: { id: 'desc' },
        where: q.activeProduct ? { ...active, productKey: q.activeProduct } : {},
        include: { user: true, org: true },
      }),
      db.webhookEvent.findMany({ ...window, orderBy: { processedAt: 'desc' } }),
      db.delivery.findMany({ ...window, orderBy: { id: 'desc' } }),
      db.auditLog.findMany({ ...window, orderBy: { createdAt: 'desc' } }),
      listIntakes({}, window),
      listCoachAccess({}, window),
      db.product.findMany({
        orderBy: { name: 'asc' },
        select: { key: true, name: true, _count: { select: { subscriptions: { where: active } } } },
      }),
      db.coachingIntake.count({ where: { reviewedAt: null } }),
      db.coachDatabaseAccess.groupBy({ by: ['status'], _count: true }),
    ])
  return (
    <Shell eyebrow="Administration" title="Admin dashboard">
      <h2 className="subheading">Active subscriptions</h2>
      <ul className="admin-links">
        {counts.map((p) => (
          <li key={p.key}>
            <Link className="textlink" href={'/admin?activeProduct=' + p.key + '#subscriptions'}>
              {p.name} ({p._count.subscriptions})
            </Link>
          </li>
        ))}
      </ul>
      <h2 className="subheading">Pending work</h2>
      <ul className="admin-links">
        <li>
          <Link className="textlink" href="/admin/intakes?status=pending">
            Intakes to review ({pendingIntakes})
          </Link>
        </li>
        <li>
          <Link className="textlink" href="/admin/coach-database?status=pending">
            Accounts to create ({accessCounts.find((c) => c.status === 'pending')?._count || 0})
          </Link>
        </li>
        <li>
          <Link className="textlink" href="/admin/coach-database?status=to_remove">
            Accounts to remove ({accessCounts.find((c) => c.status === 'to_remove')?._count || 0})
          </Link>
        </li>
      </ul>
      <RemoteComparison
        productKeys={[
          ...products.filter((p) => p.kind === 'app').map((p) => p.key),
          ...intakes.map((i) => i.subscription.productKey),
          ...subs.map((s) => s.productKey),
        ]}
      />
      <section id="coach-database">
        {q.notice === 'task-changed' && (
          <Notice>This task has changed. Review its current status.</Notice>
        )}
        <p>Coach Database connector mode: {coachConnectorMode()}</p>
        <AccessTable access={access} />
        <Link className="textlink" href="/admin/coach-database">
          View Coach Database accounts
        </Link>
      </section>
      <IntakeTable intakes={intakes} />
      <Link className="textlink" href="/admin/intakes">
        View and filter intakes
      </Link>
      <section id="email">
        <h2 className="subheading">Email delivery</h2>
        <form action={sendAdminTestEmail}>
          <button className="btn">Send test email</button>
        </form>
        {q.notice === 'email-demo' && <Notice>Local demo email is simulated.</Notice>}
        {q.notice === 'email-sent' && (
          <Notice>Resend accepted the test email. Check your inbox.</Notice>
        )}
        {q.notice === 'email-failed' && (
          <Notice>
            Resend could not accept the test email. Check the sender and email settings.
          </Notice>
        )}
      </section>
      <Link className="textlink" href="/admin/waitlist.csv">
        Export waitlist as CSV
      </Link>
      <div className="panel narrow">
        <h2>Manual access</h2>
        {(q.notice === 'saved' || q.notice === 'invalid') && (
          <Notice>
            {q.notice === 'saved'
              ? 'Access updated.'
              : 'Choose an existing user, product and valid future expiry.'}
          </Notice>
        )}
        <form className="stack" action={grant}>
          <label>
            Account email
            <input type="email" name="email" required />
          </label>
          <label>
            Product
            <select name="product">
              {products
                .filter((p) => p.kind === 'app')
                .map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Expiry (optional, UTC)
            <input name="expiry" type="date" />
          </label>
          <label>
            Operation
            <select name="operation">
              <option value="grant">Grant manual access</option>
              <option value="revoke">Revoke manual access</option>
            </select>
          </label>
          <button className="btn">Update access</button>
        </form>
      </div>
      <Records
        title="Users"
        headers={['Email', 'Roles', 'Joined']}
        rows={users.map((u) => [
          u.email,
          effectiveRoles(u).join(', '),
          u.createdAt.toISOString().slice(0, 10),
        ])}
      />
      <section id="subscriptions">
        <Records
          title={
            q.activeProduct
              ? 'Active subscriptions for ' +
                (counts.find((p) => p.key === q.activeProduct)?.name || q.activeProduct)
              : 'Subscriptions'
          }
          headers={['Subject', 'Product', 'Source', 'Status']}
          rows={subs.map((s) => [
            s.user?.email || s.org?.name || '',
            s.productKey,
            s.source,
            s.status,
          ])}
        />
        {q.activeProduct && (
          <Link className="textlink" href="/admin#subscriptions">
            View all subscriptions
          </Link>
        )}
      </section>
      <Records
        title="Stripe webhook log"
        headers={['Event', 'Type', 'Processed']}
        rows={events.map((e) => [e.id, e.type, e.processedAt.toISOString()])}
      />
      <Records
        title="Outbound deliveries"
        headers={['Target', 'Event', 'Attempts', 'Result']}
        rows={jobs.map((d) => [
          d.target,
          d.kind,
          String(d.attempts),
          d.failedAt
            ? 'Failed: ' + d.lastError
            : d.deliveredAt
              ? 'Delivered'
              : d.lastError || 'Pending',
        ])}
      />
      <Records
        title="Audit log"
        headers={['Action', 'Subject', 'Detail', 'Time']}
        rows={logs.map((l) => [
          l.action,
          l.subject || '',
          l.detail || '',
          l.createdAt.toISOString(),
        ])}
      />
      <RecordPages
        path="/admin"
        filters={new URLSearchParams(q.activeProduct ? { activeProduct: q.activeProduct } : {})}
        skip={window.skip}
        hasMore={[users, subs, events, jobs, logs, intakes, access].some((r) => r.length === 25)}
      />
    </Shell>
  )
}
