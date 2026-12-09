import { brand } from './brand'

export function signInEmail(url: string, code: string) {
  return {
    subject: brand.name + ' sign-in link',
    text:
      'Enter this code to sign in: ' +
      code +
      '\n\nOr open this link and select Confirm sign in.\n' +
      url +
      '\n\nBoth expire in 15 minutes. Use either one once.',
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

export function coachInvitationEmail(url: string, expiresAt: Date) {
  const label = 'Set up your Coach Database account'
  const expiry = 'This invitation expires on ' + expiresAt.toUTCString() + '.'
  const href = url
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
  return {
    subject: label,
    text: label + '\n' + url + '\n\n' + expiry,
    html:
      '<p><a style="display:inline-block;padding:12px 18px;background:#161712;color:#fff;text-decoration:none" href="' +
      href +
      '">' +
      label +
      '</a></p><p>' +
      expiry +
      '</p>',
  }
}

export function coachRestoredEmail(url: string) {
  return {
    subject: 'Your Coach Database access is restored',
    text: 'Your Coach Database access is restored. Sign in to Coach Database.\n\n' + url,
  }
}

export function coachAccessEmail(kind: string, email: string, name: string | null, url?: string) {
  if (kind === 'resend_failed')
    return {
      subject: 'Coach Database invitation needs review',
      text:
        'The invitation for ' +
        email +
        ' could not be resent. Review the account in Admin.\n\n' +
        url,
    }
  if (kind === 'invitation_requested')
    return {
      subject: 'Your Coach Database invitation is on its way',
      text:
        'Your Coach Database invitation is on its way to ' +
        email +
        '. Accept the invitation, then sign in at ' +
        url +
        '.',
    }
  if (kind === 'grant_failed' || kind === 'revoke_failed')
    return {
      subject: 'Coach Database access needs manual action',
      text:
        'Automatic provisioning failed. ' +
        (kind === 'grant_failed'
          ? 'Check the account and send an invitation to '
          : 'Remove access for ') +
        email +
        '. Confirm the result in Admin.\n\n' +
        url,
    }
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

export function adminTestEmail() {
  return {
    subject: brand.name + ' test email',
    text: 'You requested this delivery check from the admin dashboard.',
  }
}
