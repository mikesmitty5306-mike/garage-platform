import { Shell, ActionLink } from '@/components/ui'
export default function Missing() {
  return (
    <Shell
      title="Page unavailable"
      description="Find the products currently available to coaches and athletes."
    >
      <ActionLink href="/products">Browse products</ActionLink>
    </Shell>
  )
}
