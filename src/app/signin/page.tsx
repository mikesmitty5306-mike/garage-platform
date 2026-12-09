import { Shell, Notice } from '@/components/ui'
import { googleEnabled } from '@/auth'
import { mockMode } from '@/lib/config'
import { localReturn } from '@/lib/security'
import { login, googleLogin } from '../actions'
export default async function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; callbackUrl?: string; error?: string }>
}) {
  const q = await searchParams
  const next = localReturn(q.next || q.callbackUrl)
  return (
    <Shell
      eyebrow="Your account"
      title="Sign in"
      description="Enter your email to receive a sign-in link and a six-digit code."
    >
      <div className="panel narrow">
        {q.error && (
          <Notice>Enter a valid {mockMode() ? 'example.test ' : ''}email address.</Notice>
        )}
        <form action={login} className="stack">
          <input type="hidden" name="next" value={next} />
          <label>
            Email address
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              maxLength={254}
              placeholder={mockMode() ? 'coach@example.test' : 'you@example.com'}
            />
          </label>
          <button className="btn">Send sign-in link</button>
        </form>
        {googleEnabled && (
          <form action={googleLogin}>
            <input type="hidden" name="next" value={next} />
            <button className="btn secondary">Continue with Google</button>
          </form>
        )}
        {mockMode() && (
          <p className="hint">
            Try coach@example.test, athlete@example.test or admin@example.test. Your link opens in
            the local inbox.
          </p>
        )}
      </div>
    </Shell>
  )
}
