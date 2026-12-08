import { notFound } from 'next/navigation'
import { Shell, Notice } from '@/components/ui'
const templates: Record<string, { title: string; sections: [string, string][] }> = {
  terms: {
    title: 'Terms of use',
    sections: [
      [
        'Available services',
        'The pricing page lists available coaching services and app subscriptions.',
      ],
      [
        'Using your account',
        'Keep sign-in links private. Use licensed resources for their intended purpose.',
      ],
      [
        'Subscriptions',
        'The checkout page shows the price, billing interval and any trial before purchase.',
      ],
    ],
  },
  privacy: {
    title: 'Privacy notice',
    sections: [
      [
        'Account and billing information',
        'The platform stores account details, roles, product access, payment-provider references and account activity. Sign-in uses an email provider and subscriptions use Stripe.',
      ],
      [
        'How information is used',
        'Coaching intake records include your age, goals, injuries and availability. Your coach reads them in the admin dashboard. Account records support sign-in, billing, product access and waitlist communication. Connected first-party products can receive identity and access details.',
      ],
      ['Waitlist', 'Joining a waitlist stores your email address and the product you selected.'],
    ],
  },
  refunds: {
    title: 'Refund policy',
    sections: [
      [
        'Requesting a review',
        'A billing review requires the account email, product name and charge date. Leave out payment card details.',
      ],
      [
        'Eligibility and timing',
        'Refund eligibility and processing times are pending owner review.',
      ],
      [
        'Managing renewals',
        'Open Manage billing from your dashboard to review your subscription and its cancellation date.',
      ],
    ],
  },
}
export default async function Legal({ params }: { params: Promise<{ legal: string }> }) {
  const key = (await params).legal
  if (!Object.hasOwn(templates, key)) notFound()
  const doc = templates[key]
  return (
    <Shell eyebrow="Legal" title={doc.title}>
      <div className="narrow legal">
        <Notice>Draft pending owner review.</Notice>
        {doc.sections.map(([title, body]) => (
          <section key={title}>
            <h2>{title}</h2>
            <p>{body}</p>
          </section>
        ))}
      </div>
    </Shell>
  )
}
