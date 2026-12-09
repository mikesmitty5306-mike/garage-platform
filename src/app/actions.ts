'use server'
import { adminTestEmail, signInEmail } from '@/content/email'
import { sendEmail } from '@/lib/email'
import { confirmCoachAccess } from '@/lib/coach-access'
import { saveIntake } from '@/lib/intake'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { challengeSeconds, issueChallenge, redeemChallenge } from '@/lib/email-signin'
import { signIn, signOut, googleEnabled } from '@/auth'
import { checkForm, requireUser, adminUser } from '@/lib/session'
import { db } from '@/lib/db'
import { products } from '@/products.config'
import { rateLimit, localReturn, peerAddress } from '@/lib/security'
import { checkout, portal, mockPurchase, purchasable, checkoutReturn } from '@/lib/billing'
import { manualGrant } from '@/lib/entitlements'
import { enqueue, drain } from '@/lib/outbox'
import { mockMode, secureCookies } from '@/lib/config'
const field = (f: FormData, k: string) => String(f.get(k) || '').trim()
export async function login(f: FormData) {
  await checkForm()
  const email = field(f, 'email').toLowerCase(),
    next = localReturn(f.get('next'))
  if (
    !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email) ||
    email.length > 254 ||
    (mockMode() && !email.endsWith('@example.test'))
  )
    redirect('/signin?error=email&next=' + encodeURIComponent(next))
  const challenge = await issueChallenge(email, next, peerAddress(await headers()))
  if (!challenge) redirect('/signin/error?reason=limit')
  const jar = await cookies()
  const options = {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/signin/inbox',
    secure: secureCookies(),
    maxAge: challengeSeconds,
  }
  if (mockMode()) {
    jar.set('local-mail', JSON.stringify(challenge), options)
  } else {
    try {
      await sendEmail(email, signInEmail(challenge.url, challenge.code))
    } catch {
      redirect('/signin/error?reason=delivery')
    }
  }
  jar.set('signin-request', challenge.id, options)
  redirect('/signin/inbox?id=' + challenge.id)
}
export async function confirmSignIn(f: FormData) {
  await checkForm()
  const method = f.has('code') ? 'code' : 'link'
  const id = field(f, 'id')
  const result = await redeemChallenge(id, method, field(f, method), peerAddress(await headers()))
  if (!result.session) {
    if (result.error === 'incorrect')
      redirect('/signin/inbox?error=incorrect&id=' + encodeURIComponent(id))
    redirect('/signin/error?reason=' + result.error)
  }
  const secure = secureCookies()
  ;(await cookies()).set(
    (secure ? '__Secure-' : '') + 'authjs.session-token',
    result.session.sessionToken,
    {
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      secure,
      expires: result.session.expires,
    },
  )
  redirect(result.next)
}
export async function googleLogin(f: FormData) {
  await checkForm()
  if (!googleEnabled) redirect('/signin')
  await signIn('google', { redirectTo: localReturn(f.get('next')) })
}
export async function logout() {
  await checkForm()
  await signOut({ redirectTo: '/' })
}
export async function setTheme(f: FormData) {
  await checkForm()
  const theme = field(f, 'theme')
  ;(await cookies()).set('theme', theme === 'dark' ? 'dark' : 'light', {
    sameSite: 'lax',
    path: '/',
    maxAge: 31536000,
  })
  revalidatePath('/', 'layout')
}
export async function joinWaitlist(f: FormData) {
  await checkForm()
  const key = field(f, 'product'),
    email = field(f, 'email').toLowerCase()
  if (!products.some((p) => p.key === key && p.status === 'waitlist')) redirect('/products')
  const back = '/products/' + key
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email) || email.length > 254)
    redirect(back + '?notice=email')
  if (
    !(await rateLimit(
      'waitlist:' + ((await headers()).get('x-forwarded-for')?.split(',').at(-1) || 'local'),
      20,
      60,
    ))
  )
    redirect(back + '?notice=limit')
  await db.waitlistEntry.upsert({
    where: { email_productKey: { email, productKey: key } },
    create: { email, productKey: key },
    update: {},
  })
  redirect(back + '?notice=joined')
}
export async function subscribe(f: FormData) {
  await checkForm()
  const id = field(f, 'plan')
  const plan = purchasable(id)
  const user = await requireUser('/products/' + plan.productKey)
  if (plan.productKey === 'coach-db' && !user.name?.trim()) {
    const name = field(f, 'name')
    if (!name || name.length > 80) redirect('/products/coach-db?notice=name')
    await db.user.update({ where: { id: user.id }, data: { name } })
  }
  redirect(await checkout(user, id))
}
export async function manageBilling() {
  await checkForm()
  redirect(await portal(await requireUser()))
}
export async function confirmDemo(f: FormData) {
  await checkForm()
  const user = await requireUser()
  const plan = field(f, 'plan')
  const cancel = field(f, 'cancel') === 'yes'
  await mockPurchase(user.id, plan, cancel)
  redirect(cancel ? '/dashboard' : checkoutReturn(purchasable(plan).productKey))
}
export async function updateAccount(f: FormData) {
  await checkForm()
  const user = await requireUser('/account'),
    role = field(f, 'role'),
    name = field(f, 'name'),
    sport = field(f, 'sport')
  if (!['coach', 'athlete'].includes(role) || name.length > 80 || sport.length > 80)
    redirect('/account?error=details')
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        name: name || null,
        sport: sport || null,
        roles: [
          ...(user.roles.includes('admin') ? ['admin' as const] : []),
          role as 'coach' | 'athlete',
        ],
      },
    })
    await tx.auditLog.create({ data: { action: 'user.updated', subject: user.id } })
    await enqueue(tx, 'user.updated', {
      userId: user.id,
      email: user.email,
      name: name || null,
      sport: sport || null,
    })
  })
  await drain()
  redirect('/account?saved=1')
}
export async function grant(f: FormData) {
  await checkForm()
  const admin = await adminUser()
  const user = await db.user.findUnique({ where: { email: field(f, 'email').toLowerCase() } })
  const key = field(f, 'product'),
    expiry = field(f, 'expiry')
  const end = expiry ? new Date(expiry + 'T23:59:59Z') : null
  if (
    !user ||
    !products.some((p) => p.key === key && p.kind === 'app') ||
    (end && (!Number.isFinite(+end) || +end <= Date.now()))
  )
    redirect('/admin?notice=invalid')
  await manualGrant(
    admin.id,
    { userId: user.id },
    key,
    end,
    field(f, 'operation') === 'revoke' ? 'canceled' : 'active',
  )
  await drain()
  redirect('/admin?notice=saved')
}

export async function submitIntake(f: FormData) {
  await checkForm()
  const key = field(f, 'product')
  const path = '/intake/' + encodeURIComponent(key)
  const user = await requireUser(path)
  const result = await saveIntake(user.id, key, f)
  if (result === 'saved') await drain()
  redirect(path + '?notice=' + result)
}

export async function confirmDatabaseAccount(f: FormData) {
  await checkForm()
  const admin = await adminUser()
  const saved = await confirmCoachAccess(
    admin.id,
    field(f, 'userId'),
    field(f, 'revision'),
    field(f, 'operation'),
  )
  if (saved) await drain()
  revalidatePath('/admin')
  revalidatePath('/dashboard')
  revalidatePath('/admin/coach-database')
  if (!saved) redirect('/admin?notice=task-changed#coach-database')
  if (field(f, 'view') !== 'accounts') redirect('/admin#coach-database')
}

export async function sendAdminTestEmail() {
  await checkForm()
  const admin = await adminUser()
  if (mockMode()) redirect('/admin?notice=email-demo#email')
  try {
    await sendEmail(admin.email, adminTestEmail())
  } catch {
    redirect('/admin?notice=email-failed#email')
  }
  redirect('/admin?notice=email-sent#email')
}

export async function reviewIntake(f: FormData) {
  await checkForm()
  await adminUser()
  await db.coachingIntake.updateMany({
    where: { subscriptionId: field(f, 'subscriptionId'), reviewedAt: null },
    data: { reviewedAt: new Date() },
  })
  revalidatePath('/admin/intakes')
  revalidatePath('/admin')
}
