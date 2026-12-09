import { randomBytes, randomUUID } from 'node:crypto'
import Stripe from 'stripe'
import { handleStripe } from '../src/lib/billing'
import { signInEmail } from '../src/content/email'
import { customerEmail } from '../src/lib/customer-mail'
import { vi } from 'vitest'
import { get, type IncomingMessage } from 'node:http'
import { test, expect } from 'vitest'
import { load } from 'cheerio'
import { db } from '../src/lib/db'
import { brand } from '../src/content/brand'
import { products } from '../src/products.config'
const origin = process.env.APP_URL!
function client() {
  const jar = new Map<string, string>()
  async function request(path: string, init: RequestInit = {}) {
    const url = new URL(path, origin)
    if (url.origin !== origin) throw Error('Unexpected external redirect')
    const response = await fetch(url, {
      ...init,
      redirect: 'manual',
      headers: { cookie: [...jar].map(([k, v]) => k + '=' + v).join('; '), ...init.headers },
    })
    if (response.headers.get('content-type')?.includes('text/html') && response.ok) {
      const $ = load(await response.clone().text())
      $('script, style, template, [hidden]').remove()
      expect($('body').text(), path).not.toMatch(
        /!|\b(?:elite|best|unleash|dominate|transform|next[\s-]+level|freak)\b/i,
      )
    }
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(';')[0],
        sep = pair.indexOf('=')
      jar.set(pair.slice(0, sep), pair.slice(sep + 1))
    }
    return response
  }
  async function form(
    path: string,
    button: string,
    fields: Record<string, string> = {},
    rowEmail?: string,
    submit = request,
    formOrigin = origin,
  ) {
    const html = await request(path).then((r) => r.text()),
      $ = load(html)
    const f = $('form')
      .filter(
        (_, e) =>
          $(e).find('button').text().trim() === button &&
          (!rowEmail || $(e).closest('tr').text().includes(rowEmail)),
      )
      .first()
    expect(f.length, 'Form ' + button + ' on ' + path).toBe(1)
    const body = new FormData()
    f.find('input[type=hidden]').each((_, e) => {
      body.append($(e).attr('name')!, ($(e).val() as string) || '')
    })
    for (const [k, v] of Object.entries(fields)) body.set(k, v)
    return submit(f.attr('action') || path, {
      method: 'POST',
      headers: { origin: formOrigin },
      body,
    })
  }
  async function mail(email: string, next = '/dashboard') {
    const sent = await form('/signin', 'Send sign-in link', { email, next })
    expect([303, 302]).toContain(sent.status)
    const inbox = await request('/signin/inbox').then((r) => r.text())
    const $ = load(inbox),
      link = $('a')
        .filter((_, a) => $(a).text() === 'Open sign-in link')
        .attr('href')
    expect(link, 'local browser-bound inbox has magic link').toBeTruthy()
    const url = new URL(link!)
    return {
      path: url.pathname + url.search,
      token: url.hash.slice(1),
      code: $('section strong').text(),
      id: url.searchParams.get('id')!,
    }
  }
  async function login(email: string) {
    const m = await mail(email)
    const callback = await form(m.path, 'Confirm sign in', { link: m.token })
    expect(callback.status).toBe(303)
    expect(jar.get('authjs.session-token')).toBeTruthy()
  }
  return { request, form, login, mail }
}
test('website forms complete local magic link, purchase, account update and cancellation', async () => {
  const c = client()
  await c.login('site-test@example.test')
  const checkout = await c.form('/pricing', 'Subscribe', {
    plan: 'coach-db-month',
    name: 'Subscriber Name',
  })
  expect(checkout.headers.get('location')).toContain('/demo/checkout')
  const confirmed = await c.form(checkout.headers.get('location')!, 'Confirm demo purchase')
  expect(confirmed.headers.get('location')).toBe('/dashboard?checkout=complete')
  const email = 'site-test@example.test'
  const dashboard = async () => load(await c.request('/dashboard').then((r) => r.text()))('main')
  expect((await dashboard()).text()).toContain(
    'Access being set up. You will receive an invitation by email.',
  )
  expect((await dashboard()).find('a[href="/open/coach-db"]')).toHaveLength(0)
  expect((await c.request('/open/coach-db')).status).toBe(403)
  const admin = client()
  await admin.login('admin@example.test')
  const task = async () =>
    load(await admin.request('/admin').then((r) => r.text()))('#coach-database tr').filter(
      (_, row) => load(row).text().includes(email),
    )
  const pendingCsv = '/admin/coach-database.csv?status=pending'
  expect((await c.request(pendingCsv)).status).toBe(403)
  expect(await admin.request(pendingCsv).then((r) => r.text())).toContain(email)
  expect((await task()).text()).toContain('managed-access')
  expect((await task()).text()).toContain('Invitation requested')
  expect((await task()).text()).toContain('pending')
  await admin.form('/admin', 'Account created', {}, email)
  expect((await task()).text()).toContain('active')
  expect(await admin.request(pendingCsv).then((r) => r.text())).not.toContain(email)
  expect((await dashboard()).find('a[href="/open/coach-db"]').text()).toBe('Open Coach Database')
  expect(await c.request('/open/coach-db').then((r) => r.headers.get('location'))).toContain(
    '/demo/database',
  )
  const account = await c.form('/account', 'Save profile', {
    name: 'Local Coach',
    sport: 'Baseball',
    role: 'coach',
  })
  expect(account.headers.get('location')).toBe('/account?saved=1')
  expect(await c.request('/account').then((r) => r.text())).toContain('Local Coach')
  expect((await c.request('/admin/waitlist.csv')).status).toBe(403)
  expect((await c.form('/dashboard', 'Manage billing')).headers.get('location')).toBe(
    '/demo/billing',
  )
  await c.form('/demo/billing', 'Cancel demo subscription')
  expect((await dashboard()).find('a[href="/open/coach-db"]')).toHaveLength(0)
  expect((await task()).text()).toContain('to remove')
  await admin.form('/admin', 'Account removed', {}, email)
  expect(await task()).toHaveLength(0)
  expect((await c.request('/open/coach-db')).status).toBe(403)
})
test('hidden products, waitlist signup, staff grant and CSV are enforced through the website', async () => {
  const c = client()
  expect((await c.request('/products/mocap')).status).toBe(404)
  expect(
    (
      await c.form('/products/training', 'Join waitlist', { email: 'waitlist@example.test' })
    ).headers.get('location'),
  ).toContain('joined')
  expect((await c.request('/admin')).headers.get('location')).toContain('/signin')
  await c.login('admin@example.test')
  const grant = await c.form('/admin', 'Update access', {
    product: 'training',
    email: 'coach@example.test',
    operation: 'grant',
  })
  expect(grant.headers.get('location')).toBe('/admin?notice=saved')
  expect(await c.request('/admin/waitlist.csv').then((r) => r.text())).toContain(
    'waitlist@example.test',
  )
  const row = await db.user.findUniqueOrThrow({ where: { email: 'coach@example.test' } })
  expect(
    await db.entitlement.findFirst({
      where: { userId: row.id, productKey: 'training', active: true },
    }),
  ).toBeTruthy()
})
test('marketing pages, legal labels, monthly prices and security headers', async () => {
  const { request } = client()
  for (const path of [
    '/',
    '/products',
    ...products.filter((p) => p.status !== 'hidden').map((p) => '/products/' + p.key),
    '/about',
    '/signin',
    '/signin/error',
    '/signin/inbox',
    '/pricing?interval=year',
    '/terms',
    '/privacy',
    '/refunds',
  ]) {
    const r = await request(path)
    expect(r.status).toBe(200)
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    const $ = load(await r.text())
    expect(r.headers.get('content-security-policy')).toContain("'strict-dynamic'")
    expect(r.headers.get('x-content-type-options')).toBe('nosniff')
    expect(r.headers.get('referrer-policy')).toBe('no-referrer')
    expect(r.headers.get('x-frame-options')).toBe('DENY')
    expect($('h1')).toHaveLength(1)
    if (path === '/' || path === '/products' || path.startsWith('/pricing'))
      expect(
        $('main p')
          .map((_, el) => $(el).text())
          .get(),
      ).toContain(
        'Remote Training has no direct contact with the trainer. Remote Training 1-on-1 includes direct contact with the trainer.',
      )
    if (path === '/' || path === '/products' || path.startsWith('/pricing')) {
      const cards = $('main article')
      expect(cards).toHaveLength(5)
      cards.each((_, card) => {
        const photo = $(card).find('img.product-photo')
        const product = products.find((p) => $(card).find('h2, h3').text() === p.name)!
        expect(photo.attr('alt')).toBe(product.photoAlt)
        expect(photo.attr('src')).toContain(
          encodeURIComponent('/brand/photos/products/' + product.photo + '.webp'),
        )
      })
    }
    if (path === '/about') {
      expect($('h1').text()).toBe('Michael Smith')
      expect(
        $('.credentials li')
          .map((_, li) => $(li).text())
          .get(),
      ).toEqual(brand.certifications)
    } else expect($('main').text()).not.toContain('Michael Smith')
    if (path === '/products/coach-db') {
      expect($('figure img').attr('alt')).toBe(
        "Example Coach Database chart: one athlete's vertical jump results over time compared with the population mean and one standard deviation above and below.",
      )
      expect($('figcaption').text()).toBe(
        "Example output: an athlete's results compared with the population mean and standard deviation.",
      )
    }
    if (path.startsWith('/products/')) {
      const product = products.find((p) => path === '/products/' + p.key)!
      expect($('img.product-photo').attr('alt')).toBe(product.photoAlt)
      expect($('img.product-photo').attr('src')).toContain(
        encodeURIComponent('/brand/photos/products/' + product.photo + '.webp'),
      )
      expect($('figure.database-chart')).toHaveLength(product.key === 'coach-db' ? 1 : 0)
      expect($('h1').text()).toBe(product.name)
      expect($('meta[name=description]').attr('content')).toBe(product.description)
      expect($('main section p').first().text()).toBe(product.description)
      expect(
        $('main h2')
          .map((_, el) => $(el).text())
          .get(),
      ).toEqual([
        'What it is',
        "Who it's for",
        'Requirements',
        "What's included",
        'How it works',
        'Price',
      ])
    }
    if (path.startsWith('/pricing')) {
      expect(
        $('main article h2')
          .map((_, el) => $(el).text())
          .get(),
      ).toEqual([
        'Throwing',
        'Strength Training',
        'Remote Training 1-on-1',
        'Remote Training',
        'Coach Database',
      ])
      expect(
        $('.price strong')
          .map((_, el) => $(el).text())
          .get(),
      ).toEqual(['$200', '$300', '$200', '$150', '$100'])
      expect(
        $('form input[name=plan]')
          .map((_, el) => $(el).val())
          .get(),
      ).toEqual([
        'throwing-month',
        'strength-training-month',
        'remote-coaching-month',
        'coach-db-month',
      ])
      expect($('#training').text()).toContain('Coming soon')
      expect($('#training a').last().text()).toBe('Join waitlist')
      expect($('main').text()).not.toMatch(/year|annual/i)
    }
    if (['/terms', '/privacy', '/refunds'].includes(path))
      expect($('main').text()).toContain('Draft pending owner review')
  }
})

test('coaching checkout stores one intake, notifies the coach and grants no app access', async () => {
  const c = client()
  await c.login('coaching-intake@example.test')
  const path = '/intake/throwing'
  const getMain = async (route: string) =>
    load(await c.request(route).then((r) => r.text()))('main').text()
  expect(await getMain(path)).toContain('Intake opens when')
  const checkout = await c.form('/products/throwing', 'Subscribe')
  const purchase = await c.form(checkout.headers.get('location')!, 'Confirm demo purchase')
  expect(purchase.headers.get('location')).toBe(path)
  expect(await getMain('/dashboard')).toContain('Start intake')
  const details = {
    name: 'Test Intake Customer',
    sport: 'Baseball',
    position: 'Pitcher',
    age: '19',
    goals: 'Plan throwing sessions',
    injuries: 'None',
    availability: 'Monday afternoons',
  }
  const invalid = await c.form(path, 'Submit intake', { ...details, age: '0' })
  expect(invalid.headers.get('location')).toContain('invalid')
  const responses = await Promise.all([
    c.form(path, 'Submit intake', details),
    c.form(path, 'Submit intake', details),
  ])
  expect(responses.map((r) => r.headers.get('location'))).toEqual([
    path + '?notice=saved',
    path + '?notice=saved',
  ])
  const user = await db.user.findUniqueOrThrow({ where: { email: 'coaching-intake@example.test' } })
  const sub = await db.subscription.findFirstOrThrow({
    where: { userId: user.id },
    include: { intake: true },
  })
  expect(sub.intake).toMatchObject({ ...details, age: 19 })
  expect(await db.entitlement.count({ where: { userId: user.id } })).toBe(0)
  const emails = await db.delivery.findMany({
    where: { target: 'coach-email', payload: { path: ['subscriptionId'], equals: sub.id } },
  })
  expect(emails).toHaveLength(1)
  expect(emails[0].deliveredAt).toBeTruthy()
  expect(await getMain(path)).toContain('Intake submitted')
  expect((await c.request('/admin')).headers.get('location')).toContain('/dashboard')
  const admin = client()
  await admin.login('admin@example.test')
  const adminText = load(await admin.request('/admin').then((r) => r.text()))('main').text()
  expect(adminText).toContain(details.name)
  expect(adminText).toContain(details.availability)
  const date = sub.intake!.createdAt.toISOString().slice(0, 10)
  const filters = '?product=throwing&status=pending&date=' + date
  expect((await c.request('/admin/intakes.csv')).status).toBe(403)
  const exportIntakes = (filters: string) =>
    admin.request('/admin/intakes.csv' + filters).then((r) => r.text())
  expect(await exportIntakes(filters)).toContain(details.name)
  expect(await exportIntakes('?product=strength-training')).not.toContain(details.name)
  expect(await exportIntakes('?date=1999-01-01')).not.toContain(details.name)
  await admin.form('/admin/intakes' + filters, 'Mark reviewed', {}, user.email)
  expect(await exportIntakes(filters)).not.toContain(details.name)
  expect(await exportIntakes('?product=throwing')).toContain('"Reviewed"')
  const sent = await admin.form('/admin', 'Send test email')
  expect(sent.headers.get('location')).toBe('/admin?notice=email-demo#email')
})

test('www redirects permanently to the production origin with path and query', async () => {
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    get(
      origin + '/products/coach-db?from=home',
      { headers: { host: 'www.garagetraining.net' } },
      resolve,
    ).on('error', reject)
  })
  response.resume()
  expect(response.statusCode).toBe(308)
  expect(response.headers.location).toBe('https://garagetraining.net/products/coach-db?from=home')
})

test('database health is public and uncached', async () => {
  const response = await client().request('/api/health')
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toContain('no-store')
  expect(await response.json()).toEqual({ ok: true, db: true })
})

test('email preview and fresh-browser confirmation preserve the destination and protect the session', async () => {
  const requester = client(),
    phone = client(),
    scanner = client()
  const mail = await requester.mail('phone-link@example.test', '/account')
  expect(mail.code).toMatch(/^\d{6}$/)
  const message = signInEmail(origin + mail.path + '#' + mail.token, mail.code)
  expect(message.text).toContain(mail.code)
  expect(message.text).toContain(mail.token)
  expect(message.text).toContain('15 minutes')
  for (const method of ['GET', 'HEAD', 'GET']) {
    const preview = await scanner.request(mail.path, { method })
    expect(preview.status).toBe(200)
    expect(preview.headers.getSetCookie().join('')).not.toContain('authjs.session-token')
  }
  const confirmation = await phone.form(mail.path, 'Confirm sign in', { link: mail.token })
  expect(confirmation.headers.get('location')).toBe('/account')
  const cookie = confirmation.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith('authjs.session-token='))
  expect(Boolean(cookie && /HttpOnly/i.test(cookie) && /SameSite=lax/i.test(cookie))).toBe(true)
  const session = await phone.request('/api/auth/session').then((r) => r.json())
  expect(Object.keys(session).sort()).toEqual(['expires', 'user'])
  expect(Object.keys(session.user).sort()).toEqual(['email', 'id', 'image', 'name'])
  expect(session.user.email).toBe('phone-link@example.test')
  expect((await requester.request('/account')).headers.get('location')).toContain('/signin')
  expect((await scanner.request(mail.path)).headers.get('location')).toContain('reason=used')
  expect(
    (await requester.form('/signin/inbox', 'Sign in with code', { code: mail.code })).headers.get(
      'location',
    ),
  ).toContain('reason=used')
})

test('phone code succeeds once and consumes the emailed link', async () => {
  const c = client(),
    mail = await c.mail('phone-code@example.test')
  expect(
    (await c.form('/signin/inbox', 'Sign in with code', { code: mail.code })).headers.get(
      'location',
    ),
  ).toBe('/dashboard')
  expect((await c.request('/dashboard')).status).toBe(200)
  expect((await c.request(mail.path)).headers.get('location')).toContain('reason=used')
  expect(
    (await c.form('/signin/inbox', 'Sign in with code', { code: mail.code })).headers.get(
      'location',
    ),
  ).toContain('reason=used')
})

test('expired links and codes explain how to request a new email', async () => {
  const c = client(),
    mail = await c.mail('phone-expired@example.test')
  await db.signInChallenge.update({ where: { id: mail.id }, data: { expiresAt: new Date(0) } })
  for (const response of [
    await c.request(mail.path),
    await c.form('/signin/inbox', 'Sign in with code', { code: mail.code }),
  ]) {
    const error = response.headers.get('location')!
    const $ = load(await c.request(error).then((r) => r.text()))
    expect($('main').text()).toContain('This link has expired. Request a new one.')
    expect($('main a[href="/signin"]').text()).toContain('Request')
  }
})

test('signed Stripe lifecycle updates the dashboard and queues each customer message once', async () => {
  const c = client(),
    email = 'stripe-cycle@example.test'
  await c.login(email)
  const customer = 'cus_website_cycle'
  const user = await db.user.update({ where: { email }, data: { stripeCustomerId: customer } })
  const plan = await db.plan.findUniqueOrThrow({ where: { id: 'throwing-month' } })
  const price = 'price_website_cycle'
  await db.stripePrice.create({ data: { id: price, planId: plan.id } })
  const secret = randomBytes(32).toString('hex')
  const stripe = new Stripe('local-fixture')
  const sub = {
    id: 'sub_website_cycle',
    customer,
    status: 'active',
    cancel_at_period_end: false,
    items: {
      data: [{ price: { id: price }, current_period_end: Math.floor(Date.now() / 1000) + 86400 }],
    },
  }
  vi.spyOn(stripe.subscriptions, 'retrieve').mockImplementation(
    async () => structuredClone(sub) as unknown as Stripe.Response<Stripe.Subscription>,
  )
  const deliver = async (type: string) => {
    const object = type.startsWith('invoice.') ? { subscription: sub.id } : sub
    const payload = JSON.stringify({ id: 'evt_' + randomUUID(), type, data: { object } })
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret })
    await handleStripe(payload, signature, stripe, secret)
    await handleStripe(payload, signature, stripe, secret)
  }
  const dashboard = async () =>
    load(await c.request('/dashboard').then((r) => r.text()))('main').text()
  expect(await dashboard()).toContain('No subscriptions yet.')
  await deliver('customer.subscription.created')
  expect(await dashboard()).toContain('Start intake')
  const intake = {
    name: 'Cycle Customer',
    sport: 'Baseball',
    position: 'Pitcher',
    age: '20',
    goals: 'Throwing',
    injuries: 'None',
    availability: 'Monday',
  }
  await c.form('/intake/throwing', 'Submit intake', intake)
  expect(await dashboard()).toContain('Intake submitted')
  expect((await c.request('/billing/history')).headers.get('location')).toBe('/demo/billing')
  expect(await dashboard()).toContain('Billing history')
  const outsider = client()
  await outsider.login('other-cycle@example.test')
  expect(await outsider.request('/intake/throwing').then((r) => r.text())).toContain(
    'Intake opens when',
  )
  expect(await outsider.request('/dashboard').then((r) => r.text())).not.toContain(
    'Intake submitted',
  )
  sub.status = 'past_due'
  await deliver('invoice.payment_failed')
  expect(await dashboard()).toContain('Payment failed')
  expect(await c.request('/intake/throwing').then((r) => r.text())).toContain('Intake opens when')
  sub.status = 'active'
  await deliver('invoice.paid')
  expect(await dashboard()).toContain('Intake submitted')
  sub.cancel_at_period_end = true
  await deliver('customer.subscription.updated')
  expect(await dashboard()).toContain('ends at period close')
  expect(await dashboard()).toContain('Intake submitted')
  // Model time crossing the paid boundary while Stripe's deletion is still in transit.
  await db.subscription.update({
    where: { source_externalId: { source: 'stripe', externalId: sub.id } },
    data: { currentPeriodEnd: new Date(0) },
  })
  expect(await dashboard()).toContain('Ended')
  expect(await dashboard()).not.toContain('Intake submitted')
  expect(await c.request('/intake/throwing').then((r) => r.text())).toContain('Intake opens when')
  sub.status = 'canceled'
  await deliver('customer.subscription.deleted')
  sub.id = 'sub_website_cycle_again'
  sub.status = 'active'
  sub.cancel_at_period_end = false
  await deliver('customer.subscription.created')
  expect(await dashboard()).toContain('Start intake')
  const jobs = await db.delivery.findMany({
    where: { target: 'customer-email', payload: { path: ['userId'], equals: user.id } },
    orderBy: { nextAttempt: 'asc' },
  })
  expect(jobs.map((j) => j.kind)).toEqual([
    'started',
    'intake_received',
    'payment_failed',
    'recovered',
    'ending',
    'ended',
    'started',
  ])
  for (const [i, phrase] of [
    'Complete your coaching intake',
    'received your coaching intake',
    'payment failed',
    'up to date',
    'You have access until then',
    'subscription has ended',
    'Complete your coaching intake',
  ].entries()) {
    expect(jobs[i].deliveredAt).toBeTruthy()
    expect(customerEmail(jobs[i].kind, jobs[i].payload as Record<string, string>).text).toContain(
      phrase,
    )
  }
})

test('a sign-in request requires the configured form origin', async () => {
  const c = client(),
    email = 'origin-check@example.test'
  await c.form(
    '/signin',
    'Send sign-in link',
    { email },
    undefined,
    c.request,
    'https://other.example.test',
  )
  expect(await db.signInChallenge.count({ where: { email } })).toBe(0)
})

test('removing admin authority applies to an existing session, downloads and submitted actions', async () => {
  const email = 'former-admin@example.test'
  const former = client(),
    admin = client()
  await former.login(email)
  const user = await db.user.update({ where: { email }, data: { roles: ['athlete', 'admin'] } })
  await admin.login('admin@example.test')
  for (const route of ['/admin', '/admin/intakes', '/admin/coach-database']) {
    expect((await former.request(route)).headers.get('location')).toContain('/dashboard')
  }
  for (const resource of ['waitlist.csv', 'intakes.csv', 'coach-database.csv']) {
    expect((await former.request('/admin/' + resource)).status).toBe(403)
  }
  for (const [label, fields] of [
    ['Update access', { product: 'training', email, operation: 'grant' }],
    ['Send test email', {}],
  ] as const) {
    const response = await admin.form(
      '/admin',
      label,
      fields as Record<string, string>,
      undefined,
      former.request,
    )
    expect(response.headers.get('location')).toContain('/dashboard')
  }
  expect(await db.subscription.count({ where: { userId: user.id } })).toBe(0)
  const sub = await db.subscription.create({
    data: {
      userId: user.id,
      externalId: randomUUID(),
      productKey: 'throwing',
      source: 'stripe',
      status: 'active',
      intake: {
        create: {
          name: 'Private intake',
          sport: 'Baseball',
          position: 'Pitcher',
          age: 20,
          goals: 'Training',
          injuries: 'None',
          availability: 'Monday',
        },
      },
    },
  })
  const revision = randomUUID()
  await db.coachDatabaseAccess.create({ data: { userId: user.id, revision, status: 'pending' } })
  for (const [path, label] of [
    ['/admin/intakes', 'Mark reviewed'],
    ['/admin/coach-database', 'Account created'],
  ]) {
    expect(
      (await admin.form(path, label, {}, email, former.request)).headers.get('location'),
    ).toContain('/dashboard')
  }
  expect(
    (await db.coachingIntake.findUniqueOrThrow({ where: { subscriptionId: sub.id } })).reviewedAt,
  ).toBeNull()
  expect(
    (await db.coachDatabaseAccess.findUniqueOrThrow({ where: { userId: user.id } })).revision,
  ).toBe(revision)
  await former.form('/account', 'Sign out')
  expect((await former.request('/account')).headers.get('location')).toContain('/signin')
})
