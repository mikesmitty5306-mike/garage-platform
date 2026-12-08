import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/session'
import { products } from '@/products.config'
import { coachingSubscription, intakeFields } from '@/lib/intake'
import { Shell, Notice, ActionLink } from '@/components/ui'
import { submitIntake } from '@/app/actions'

export default async function Intake({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>
  searchParams: Promise<{ notice?: string }>
}) {
  const { key } = await params
  const product = products.find((p) => p.key === key && p.kind === 'coaching')
  if (!product) notFound()
  const path = '/intake/' + key
  const user = await requireUser(path)
  const subscription = await coachingSubscription(user.id, key)
  const { notice } = await searchParams
  return (
    <Shell eyebrow={product.name} title="Coaching intake">
      {!subscription ? (
        <>
          <Notice>Intake opens when your coaching subscription is confirmed.</Notice>
          <ActionLink href={path}>Check subscription</ActionLink>
        </>
      ) : subscription.intake ? (
        <>
          <Notice>Intake submitted. The trainer can now review your answers.</Notice>
          <ActionLink href="/dashboard">View dashboard</ActionLink>
        </>
      ) : (
        <form action={submitIntake} className="panel stack narrow">
          <p>Complete each field. Enter “None” for any item that does not apply.</p>
          {notice === 'invalid' && (
            <Notice>Complete each field and enter an age between 1 and 120.</Notice>
          )}
          <input type="hidden" name="product" value={key} />
          {Object.entries(intakeFields).map(([key, { label, limit }]) => (
            <label key={key}>
              {label}
              {limit > 100 ? (
                <textarea required name={key} maxLength={limit} rows={2} />
              ) : (
                <input
                  required
                  name={key}
                  defaultValue={
                    key === 'name' ? user.name || '' : key === 'sport' ? user.sport || '' : ''
                  }
                  type={key === 'age' ? 'number' : 'text'}
                  min={1}
                  max={120}
                  maxLength={limit}
                />
              )}
            </label>
          ))}
          <button className="btn">Submit intake</button>
        </form>
      )}
    </Shell>
  )
}
