import { expect, test, vi } from 'vitest'
import { adminTestEmail, coachAccessEmail, intakeEmail, signInEmail } from '../src/content/email'
import { sendEmail } from '../src/lib/email'

test('all messages use the configured sender and preserve their recipient and text', async () => {
  const user = 'member@example.test'
  const admin = 'admin@example.test'
  const url = 'https://garage.example.test'
  const mail = [
    [user, signInEmail(url + '/signin', '012345')],
    [admin, intakeEmail(url + '/admin')],
    [admin, coachAccessEmail('provision', user, 'Casey')],
    [admin, coachAccessEmail('to_remove', user, null)],
    [user, coachAccessEmail('account_created', user, 'Casey', url)],
    [admin, adminTestEmail()],
  ] as const
  const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response())
  vi.stubEnv('AUTH_RESEND_KEY', 'fixture')
  try {
    for (const from of ['office@example.test', 'The Garage <delivery@example.test>']) {
      vi.stubEnv('EMAIL_FROM', from)
      for (const [to, message] of mail) {
        await sendEmail(to, message)
        expect(JSON.parse(String(transport.mock.lastCall?.[1]?.body))).toEqual({
          from,
          to,
          ...message,
        })
      }
    }
  } finally {
    transport.mockRestore()
    vi.unstubAllEnvs()
  }
})

test('customer notifications use the subscription owner and omit intake answers', async () => {
  const { customerEmail } = await import('../src/lib/customer-mail')
  const message = customerEmail('intake_received', {
    productKey: 'throwing',
    injuries: 'private answer',
  })
  const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response())
  vi.stubEnv('AUTH_RESEND_KEY', 'fixture')
  vi.stubEnv('EMAIL_FROM', 'office@example.test')
  try {
    await sendEmail('customer@example.test', message, 'delivery-id')
    const init = transport.mock.calls[0][1]!
    expect(JSON.parse(String(init.body))).toMatchObject({
      to: 'customer@example.test',
      text: expect.stringContaining('received your coaching intake'),
    })
    expect(init.body).not.toContain('private answer')
    expect(new Headers(init.headers).get('Idempotency-Key')).toBe('delivery-id')
  } finally {
    transport.mockRestore()
    vi.unstubAllEnvs()
  }
})
