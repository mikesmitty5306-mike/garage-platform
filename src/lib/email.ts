import { required } from './config'

export async function sendEmail(
  to: string | string[],
  message: { subject: string; text: string; html?: string },
  deliveryId?: string,
) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: 'Bearer ' + required('AUTH_RESEND_KEY'),
      'Content-Type': 'application/json',
      ...(deliveryId ? { 'Idempotency-Key': deliveryId } : {}),
    },
    body: JSON.stringify({ from: required('EMAIL_FROM'), to, ...message }),
  })
  if (!response.ok) throw Error('Email service returned ' + response.status)
}
