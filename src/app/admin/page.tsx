import { adminUser } from '@/lib/session'
import { db } from '@/lib/db'
import { products } from '@/products.config'
import { RemoteComparison, Shell, Notice } from '@/components/ui'
import { grant, confirmDatabaseAccount } from '../actions'
import Link from 'next/link'
function Records({
  title,
  headers,
  rows,
}: {
  title: string
  headers: string[]
  rows: React.ReactNode[][]
}) {
  return (
    <>
      <h2 className="subheading">{title}</h2>
      {rows.length ? (
        <div className="tablebox">
          <table className="table">
            <thead>
              <tr>
                {headers.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {r.map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No records on this page.</p>
      )}
    </>
  )
}
export default async function Admin({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; page?: string }>
}) {
  await adminUser()
  const q = await searchParams,
    page = Math.min(100000, Math.max(1, parseInt(q.page || '1', 10) || 1)),
    window = { take: 25, skip: (page - 1) * 25 }
  const [users, subs, events, jobs, logs, intakes, access] = await Promise.all([
    db.user.findMany({ ...window, orderBy: { createdAt: 'desc' } }),
    db.subscription.findMany({
      ...window,
      orderBy: { id: 'desc' },
      include: { user: true, org: true },
    }),
    db.webhookEvent.findMany({ ...window, orderBy: { processedAt: 'desc' } }),
    db.delivery.findMany({ ...window, orderBy: { id: 'desc' } }),
    db.auditLog.findMany({ ...window, orderBy: { createdAt: 'desc' } }),
    db.coachingIntake.findMany({
      ...window,
      orderBy: { createdAt: 'desc' },
      include: { subscription: { include: { product: true, user: true } } },
    }),
    db.coachDatabaseAccess.findMany({
      ...window,
      orderBy: [{ status: 'asc' }, { userId: 'asc' }],
      include: { user: true },
    }),
  ])
  return (
    <Shell eyebrow="Administration" title="Admin dashboard">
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
        <Records
          title="Coach Database access"
          headers={['Name', 'Email', 'Status', 'Action']}
          rows={access.map((task) => [
            task.user.name,
            task.user.email,
            task.status.replace('_', ' '),
            task.status !== 'active' && (
              <form key={task.revision} action={confirmDatabaseAccount}>
                <input type="hidden" name="userId" value={task.userId} />
                <input type="hidden" name="revision" value={task.revision} />
                <input
                  type="hidden"
                  name="operation"
                  value={task.status === 'pending' ? 'created' : 'removed'}
                />
                <button className="btn secondary">
                  {task.status === 'pending' ? 'Account created' : 'Account removed'}
                </button>
              </form>
            ),
          ])}
        />
      </section>
      <Records
        title="Coaching intakes"
        headers={[
          'Submitted',
          'Program',
          'Name',
          'Email',
          'Sport',
          'Position',
          'Age',
          'Goals',
          'Injuries',
          'Availability',
        ]}
        rows={intakes.map((i) => [
          i.createdAt.toISOString().slice(0, 10),
          i.subscription.product.name,
          i.name,
          i.subscription.user?.email || '',
          i.sport,
          i.position,
          String(i.age),
          i.goals,
          i.injuries,
          i.availability,
        ])}
      />
      <Link className="textlink" href="/admin/waitlist.csv">
        Export waitlist as CSV
      </Link>
      <div className="panel narrow">
        <h2>Manual access</h2>
        {q.notice && q.notice !== 'task-changed' && (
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
          u.roles.join(', '),
          u.createdAt.toISOString().slice(0, 10),
        ])}
      />
      <Records
        title="Subscriptions"
        headers={['Subject', 'Product', 'Source', 'Status']}
        rows={subs.map((s) => [
          s.user?.email || s.org?.name || '',
          s.productKey,
          s.source,
          s.status,
        ])}
      />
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
          d.deliveredAt ? 'Delivered' : d.lastError || 'Pending',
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
      <nav aria-label="Record pages">
        {page > 1 && (
          <Link className="textlink" href={'/admin?page=' + (page - 1)}>
            Previous page
          </Link>
        )}
        {[users, subs, events, jobs, logs, intakes, access].some((r) => r.length === 25) && (
          <Link className="textlink" href={'/admin?page=' + (page + 1)}>
            Next page
          </Link>
        )}
      </nav>
    </Shell>
  )
}
