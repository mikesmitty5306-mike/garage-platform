import { Shell, ActionLink } from '@/components/ui'
export default function ErrorPage() {
  return (
    <Shell
      title="Sign-in link unavailable"
      description="Request another link to sign in. Each link expires after ten minutes."
    >
      <ActionLink href="/signin">Back to sign in</ActionLink>
    </Shell>
  )
}
