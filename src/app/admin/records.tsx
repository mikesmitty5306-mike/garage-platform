import Link from 'next/link'
import { canResendCoachInvitation } from '@/lib/coach-access'
import { confirmDatabaseAccount, reviewIntake } from '../actions'
import {
  accessHeaders,
  accessRow,
  intakeHeaders,
  intakeRow,
  type listCoachAccess,
  type listIntakes,
} from '@/lib/admin-records'

export function Records({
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
                  <th key={h} scope="col">
                    {h}
                  </th>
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
export function AccessTable({
  access,
  inAccountList = false,
}: {
  access: Awaited<ReturnType<typeof listCoachAccess>>
  inAccountList?: boolean
}) {
  return (
    <Records
      title="Coach Database access"
      headers={[...accessHeaders, 'Invitation sent (UTC)', 'Action']}
      rows={access.map((task) => {
        const actions = []
        if (task.status === 'pending') actions.push(['created', 'Account created'])
        if (task.status === 'to_remove') actions.push(['removed', 'Account removed'])
        if (canResendCoachInvitation(task)) actions.push(['resend', 'Resend invitation'])
        return [
          ...accessRow(task),
          task.invitationSentAt?.toUTCString(),
          actions.map(([operation, label]) => (
            <form action={confirmDatabaseAccount} key={operation}>
              {inAccountList && <input type="hidden" name="view" value="accounts" />}
              <input type="hidden" name="userId" value={task.userId} />
              <input type="hidden" name="revision" value={task.revision} />
              <input type="hidden" name="operation" value={operation} />
              <button className="btn secondary">{label}</button>
            </form>
          )),
        ]
      })}
    />
  )
}

export function IntakeTable({ intakes }: { intakes: Awaited<ReturnType<typeof listIntakes>> }) {
  return (
    <Records
      title="Coaching intakes"
      headers={[...intakeHeaders, 'Action']}
      rows={intakes.map((i) => [
        ...intakeRow(i),
        !i.reviewedAt && (
          <form action={reviewIntake} key={i.subscriptionId}>
            <input type="hidden" name="subscriptionId" value={i.subscriptionId} />
            <button className="btn secondary">Mark reviewed</button>
          </form>
        ),
      ])}
    />
  )
}

export function RecordPages({
  path,
  filters,
  skip,
  hasMore,
}: {
  path: string
  filters: URLSearchParams
  skip: number
  hasMore: boolean
}) {
  function href(page: number) {
    const params = new URLSearchParams(filters)
    params.set('page', String(page))
    return path + '?' + params
  }
  const page = skip / 25 + 1
  return (
    <nav aria-label="Record pages">
      {page > 1 && (
        <Link className="textlink" href={href(page - 1)}>
          Previous page
        </Link>
      )}
      {hasMore && (
        <Link className="textlink" href={href(page + 1)}>
          Next page
        </Link>
      )}
    </nav>
  )
}
