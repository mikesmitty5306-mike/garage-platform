import { cookies } from 'next/headers'
import { mockMode, origin } from '@/lib/config'
import { Shell, ActionLink } from '@/components/ui'
export default async function Inbox() {
  const local = mockMode(),
    link = local ? (await cookies()).get('local-mail')?.value : null
  const url = link ? new URL(link) : null
  return (
    <Shell
      eyebrow={local ? 'Local inbox' : 'Your account'}
      title="Sign-in email"
      description="Your sign-in link is valid for ten minutes and can be used once."
    >
      {local && url?.origin === origin() && url.pathname === '/api/auth/callback/resend' ? (
        <ActionLink href={url.href}>Open sign-in link</ActionLink>
      ) : (
        <ActionLink href="/signin">Return to sign in</ActionLink>
      )}
    </Shell>
  )
}
