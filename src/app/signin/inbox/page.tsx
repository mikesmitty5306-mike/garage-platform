import { cookies } from 'next/headers'
import { mockMode, origin } from '@/lib/config'
import { Shell, Notice, ActionLink } from '@/components/ui'
import { confirmSignIn } from '@/app/actions'

export default async function Inbox({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; error?: string }>
}) {
  const query = await searchParams
  const jar = await cookies()
  const id = query.id || jar.get('signin-request')?.value
  const raw = mockMode() && jar.get('local-mail')?.value
  let mail: { url: string; code: string } | undefined
  if (raw) {
    try {
      const local = JSON.parse(raw)
      if (local.id === id && new URL(local.url).origin === origin() && /^\d{6}$/.test(local.code))
        mail = local
    } catch {
      /* Stale local inbox cookie */
    }
  }
  return (
    <Shell
      eyebrow="Your account"
      title="Enter code"
      description="Enter the six-digit code from your email. The code and link expire in 15 minutes."
    >
      {query.error === 'incorrect' && (
        <Notice>That code is incorrect. Check the six digits and try again.</Notice>
      )}
      {id && (
        <form action={confirmSignIn} className="panel stack narrow">
          <input type="hidden" name="id" value={id} />
          <label>
            Sign-in code
            <input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
            />
          </label>
          <button className="btn">Sign in with code</button>
        </form>
      )}
      {mail && (
        <section>
          <h2>Local inbox</h2>
          <p>
            Sign-in code: <strong>{mail.code}</strong>
          </p>
          <a className="btn" href={mail.url}>
            Open sign-in link
          </a>
        </section>
      )}
      <ActionLink href="/signin">Request a new email</ActionLink>
    </Shell>
  )
}
