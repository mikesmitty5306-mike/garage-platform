import { Shell, ActionLink } from '@/components/ui'
const messages: Record<string, string> = {
  expired: 'This link has expired. Request a new one.',
  used: 'This sign-in email has already been used. Request a new one.',
  locked:
    'All five code attempts have been used. Request a new code or open the link in your email.',
  limit: 'Too many sign-in attempts. Try again in 15 minutes.',
  delivery: 'We could not send the email. Request a new one.',
}
export default async function ErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>
}) {
  const { reason } = await searchParams
  return (
    <Shell
      title="Sign-in unavailable"
      description={
        Object.hasOwn(messages, reason || '')
          ? messages[reason!]
          : 'This sign-in link is invalid. Request a new one.'
      }
    >
      <ActionLink href="/signin">Request a new sign-in email</ActionLink>
    </Shell>
  )
}
