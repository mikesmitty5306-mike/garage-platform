import { confirmSignIn } from '@/app/actions'
import { redirect } from 'next/navigation'
import { db } from '@/lib/db'
import { challengeState } from '@/lib/email-signin'
import { Shell } from '@/components/ui'
import { ConfirmForm } from './confirm-form'

export default async function Confirm({
  searchParams,
}: {
  searchParams: Promise<{ id?: string | string[] }>
}) {
  const { id } = await searchParams
  if (typeof id !== 'string' || id.length !== 36) redirect('/signin/error?reason=invalid')
  const challenge = await db.signInChallenge.findUnique({
    where: { id },
    select: { email: true, usedAt: true, expiresAt: true },
  })
  const error = challengeState(challenge)
  if (error || !challenge) redirect('/signin/error?reason=' + error)
  return (
    <Shell
      eyebrow="Your account"
      title="Confirm sign in"
      description={'Continue as ' + challenge.email + '.'}
    >
      <ConfirmForm id={id} confirmAction={confirmSignIn} />
    </Shell>
  )
}
