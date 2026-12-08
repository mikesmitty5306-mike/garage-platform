import { brand } from './brand'

export function signInEmail(url: string) {
  return {
    subject: brand.name + ' sign-in link',
    text: 'Use this link to sign in. It expires in ten minutes and can be used once.\n\n' + url,
  }
}
export function intakeEmail(adminUrl: string) {
  return {
    subject: brand.name + ' coaching intake',
    text:
      'A customer submitted a coaching intake. Sign in to the admin dashboard to review it.\n\n' +
      adminUrl,
  }
}

export function coachAccessEmail(kind: string, email: string, name: string | null, url?: string) {
  if (kind === 'provision')
    return {
      subject: 'New Coach Database subscriber',
      text:
        'New Coach Database subscriber: ' +
        (name ? name + ', ' : '') +
        email +
        '. Send them a Coach Database invitation.',
    }
  if (kind === 'to_remove')
    return {
      subject: 'Remove Coach Database access',
      text: 'Remove Coach Database access for ' + email,
    }
  if (kind === 'account_created' && url)
    return {
      subject: 'Your Coach Database account is ready',
      text:
        'Accept the Coach Database invitation in your email. Then open the link below and sign in with ' +
        email +
        '.\n\n' +
        url,
    }
  throw new Error('Unknown Coach Database notification')
}
