import { Shell, Notice } from '@/components/ui'
import { requireUser } from '@/lib/session'
import { updateAccount, logout } from '../actions'
export default async function Account({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>
}) {
  const u = await requireUser('/account'),
    q = await searchParams
  return (
    <Shell eyebrow="Account" title="Your profile" description={u.email}>
      <div className="panel narrow">
        {q.saved && <Notice>Profile saved.</Notice>}
        {q.error && <Notice>Check the profile fields and try again.</Notice>}
        <form className="stack" action={updateAccount}>
          <label>
            Name
            <input name="name" maxLength={80} autoComplete="name" defaultValue={u.name || ''} />
          </label>
          <label>
            Primary role
            <select name="role" defaultValue={u.roles.includes('coach') ? 'coach' : 'athlete'}>
              <option value="coach">Coach</option>
              <option value="athlete">Athlete</option>
            </select>
          </label>
          <label>
            Sport (optional)
            <input name="sport" maxLength={80} defaultValue={u.sport || ''} />
          </label>
          <button className="btn">Save profile</button>
        </form>
      </div>
      <form action={logout} className="stack">
        <button className="btn secondary">Sign out</button>
      </form>
    </Shell>
  )
}
