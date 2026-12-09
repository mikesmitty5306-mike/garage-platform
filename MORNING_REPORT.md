# Morning report

## Invite email

The platform emails invited customers a **Set up your Coach Database account** button and the link expiry. Customers with an existing active account receive an access-restored email with the returned login link. Both Admin and the dashboard show **Invitation sent** and the UTC send time after the mail service accepts an invitation.

**Resend invitation** in Admin calls grant with a new event ID. Automatic retries reuse the original grant and email idempotency key. Invitation URLs pass directly from the provisioning response to the email service. Apply migration `0008_coach_invitation_sent` to add the send timestamp.

Lint and typecheck passed. Separate runs passed 54 repository tests in Vitest and the Python SDK test. The fake provisioning service covered both grant responses, resend, mail retries and token exclusion from stored records. A separate render check verified the timestamp on both screens and the Admin action. The full `npm test` runner was blocked at startup when the sandbox denied its local PostgreSQL listener (`EPERM`).

## Adjustments 4

### Sign-in and customer account

- The sign-in email contains a link and six-digit code. The request opens **Enter code** immediately. A customer can also open the link in another browser and select **Confirm sign in**. Mail previews can fetch the page repeatedly. Only a same-origin form submission creates a session.
- The link and code expire together after 15 minutes. Using either spends both. Five incorrect guesses lock the code. The emailed link remains available until use or expiry. Requests and code checks are limited by email and IP. The production email proof stays in the fragment and POST body, outside the request URL. Apply migration `0007_signin_challenge` with the existing migration process. Links issued by the previous release direct the customer to request a new email.
- Customers receive plain emails for subscription activation, intake receipt, payment failure and recovery, scheduled cancellation and the end of a subscription. A fresh subscription opens a fresh coaching intake. Existing access policies continue during payment retries. Coaching intake requires an active or trialing paid period. Coach Database retains access during retries until an unpaid or canceled state or a scheduled end date.
- **Billing history** opens the signed-in customer's Stripe portal. The dashboard shows failed payments, scheduled end dates and ended access. Local reads enforce the cutoff even when Stripe delivers the final event late. The delivery worker checks for expired Coach Database grants every 30 seconds.

### Security

The full audit initially reported two critical development dependency entries and one moderate entry. Updating Vitest and its dependencies resolved them. The review also fixed three high findings involving the readable session token, retained admin authority and sign-in links consumed by previews. Other fixes cover local return URLs, error logging, CSV cell prefixes and access at scheduled cancellation.

Three medium owner checks remain. Verify the proxy's client IP handling, verify the Coach Database receiver's signature and replay enforcement, and restrict backup access to database session handles. Two low findings cover offline entitlement expiry and OIDC signing-key rotation. The review includes the controls, regression coverage and owner actions. [Security review](SECURITY_REVIEW.md)

For the hosted billing walkthrough, verify invoice history is enabled and cancellation is set to the end of the billing period in the active portal configuration. [Stripe portal settings](https://docs.stripe.com/api/customer_portal/configurations/create)

### Local verification

| Check | Result |
| --- | --- |
| `npm run lint`, `npm run typecheck`, `npm run build` | Passed. The optimized Next.js build includes confirmation, code entry and the billing history route. |
| `npm test` | 89 Vitest tests across 16 files and one Python SDK test passed. The suite ran against a fresh embedded PostgreSQL database, an HTTP website and local provider fixtures. |
| `npm audit` and `npm audit --omit=dev` | Zero reported vulnerabilities in each audit. |
| Local production HTTP check | Verified HSTS, per-request script nonces and the production CSP on successive responses. |
| Phone sign-in verification | Separate HTTP clients exercised the requester, scanner and confirming browser. A DOM test verified the actual confirmation button submits the link fragment only on click. Missing and malformed links reached the recovery page. |

Chromium, Firefox and WebKit could not start a controllable browser in this environment. A physical phone, hosted inbox and live billing or provisioning service were outside local verification. The workspace stayed local and the private environment file was left untouched.

### Review and push commands

Run these from the project directory. The working tree includes earlier pre-launch work. Inspect the untracked files and each staged hunk. The supplied task briefs and existing Stripe setup output are excluded from the staging commands below.

```sh
cd /Users/michaelsmith1/Projects/performance-platform
git status --short --branch
git diff --check -- . ':(exclude)render.env'
git add -N -- . ':(exclude)render.env' ':(exclude)ADJUSTMENTS-*.md' ':(exclude)STRIPE-SETUP-OUTPUT.txt'
git diff -- . ':(exclude)render.env'
git add -p -- . ':(exclude)render.env' ':(exclude)ADJUSTMENTS-*.md' ':(exclude)STRIPE-SETUP-OUTPUT.txt'
git diff --cached --check
git diff --cached --stat
git diff --cached -- . ':(exclude)render.env'
```

The following commands are for the owner when ready to release. Pushing `main` triggers the configured staging deployment.

```sh
git commit -m "Complete The Garage pre-launch adjustments 4"
git push origin main
```

## Coach DB automation

Set `COACH_DB_API_URL` and `COACH_DB_PROVISIONING_SECRET` together to enable signed Coach Database provisioning. Keep `COACH_DB_URL` as the customer sign-in destination. With either provisioning setting absent, staff handle access through Admin.

An effective grant queues provisioning and sends the customer email described under **Invite email**. An effective revoke hides the link immediately and records the account as revoked once the API succeeds. Admin shows each coach’s connector mode and most recent result.

The outbox retries with the same event ID after 30 seconds, 1 minute, 2 minutes and 4 minutes. A fifth failure creates a manual account task and queues an alert to `ADMIN_EMAILS`. Migration `0006_coach_provisioning` preserves existing managed accounts.

Lint and typecheck passed. Separate runs passed 42 Vitest tests and the Python SDK test, including the signed-request and queued-access tests using an in-process fake service. The full `npm test` run and the HTTP fake-server test were blocked when the sandbox denied a loopback listener (`EPERM`).

## Adjustments 3

### Site and admin changes

- Render's web health check now calls `GET /api/health`. It runs a short PostgreSQL query and returns HTTP 200 with `{"ok":true,"db":true}` or HTTP 503 with both values false. At web startup, one line lists missing required settings by name.
- Admin shows linked counts for active subscriptions by product, submitted intakes awaiting review, database accounts to create and accounts to remove. Intake filters use product and submission date in UTC. **Mark reviewed** saves the review time. Existing submissions start pending. Migration `0005_intake_review` runs with the existing deploy migration command.
- The intake and Coach Database CSV downloads include all matching rows across pages. Only admins can download them. The database account list retains the invitation, confirmation and removal workflow.
- **Send test email** uses the configured `EMAIL_FROM` and the signed-in admin's address. Sign-in, intake and database emails share the same sender setting. The local demo simulates delivery.
- The [live payment checklist](GO_LIVE.md) covers activation, prices, the seven Snapshot events and sales and refunds. The earlier checklist named six events. The seventh is `charge.refunded`, which appears in the Admin webhook log. The catalog command uses test keys by default and accepts a live key with `--live`. The [domain checklist](DOMAIN_MOVE.md) covers DNS, existing email and Squarespace subscribers.
- At phone widths, the main navigation opens from Menu, pricing cards stack, controls have a 44-pixel minimum target and wide tables scroll inside their own area. The [phone review checklist](REVIEW_CHECKLIST.md) covers each main page.

### Verification and owner checks

| Local check | Result |
| --- | --- |
| `npm run lint` and `npm run typecheck` | Passed |
| `npm run build` | Optimized production build passed in an isolated Next.js output directory |
| `npm test` | 68 Vitest tests across 14 files and the Python SDK test passed |
| Health and startup | HTTP 200 with a working database. The production server returned HTTP 503 in 1.7 seconds against a database connection that never answered. One startup line listed only the missing variable names. |
| Accessibility and mobile CSS | axe-core with jsdom found zero serious or critical violations on 21 server-rendered pages. The 375px CSS checks covered the collapsed menu, one-column pricing, 44px target minimums and table overflow. No browser was launched. |

An earlier run overlapped a build and timed out loading the local signing keys. The complete standalone rerun passed with the existing timeouts.

The remaining owner checks are physical-phone layout and contrast, hosted inbox delivery, legal approval, domain cutover, and live purchase and refund verification. The phone review includes a check for sideways page scroll. jsdom can check markup and CSS rules but cannot measure a rendered page. The live checklist uses a sandbox for the practice transaction and the first genuine sale and refund for live verification.

There was no `ADJUSTMENTS-2.md` in this checkout. All work stayed local. The project's private `render.env` was left untouched.

### Review, commit and push

Run the commands from the project folder. The working tree also contains earlier staging setup changes, the supplied task brief and an existing `STRIPE-SETUP-OUTPUT.txt`. Review the complete staged diff before committing. At the commit prompt, enter **Adjustments 3** and save. Pushing `main` triggers the staging deployment.

```sh
cd /Users/michaelsmith1/Projects/performance-platform
git status --short --branch
git diff
git add -A
git diff --cached --stat
git diff --cached
git commit
git push
```

## Copy fixes

Throwing is a one-month program with 1-on-1 coaching. Coaches use Coach Database to enter or import their own athletes’ assessment data, store it and run statistical analysis. Michael Smith builds the individualised program for both remote subscriptions.

Remote Training: individualised program, no coach contact. Remote Training 1-on-1: individualised program plus direct coaching.

Lint, typecheck, nine standalone Vitest tests and the Python SDK test passed. Render checks verified the comparison on the home, programs and pricing pages and the descriptions and metadata for all five products. The full test runner stopped before integration tests because the sandbox denied its local database listener.

## Adjustments 1

The display name, tagline, domain, Instagram handle, coach and credentials are centralized in `src/content/brand.ts`. The home page identifies Michael Smith, CSCS. About lists all six certifications in the requested order.

| Offering | Monthly USD | After checkout |
| --- | ---: | --- |
| Throwing | $200 | Coaching intake |
| Strength Training | $300 | Coaching intake |
| Remote Training 1-on-1 | $200 | Coaching intake |
| Remote Training | $150 | Waitlist until launch. Existing app grants use the same `training` key. |
| Coach Database | $100 | Database access |

The catalog, pricing, detail pages and Stripe setup use `src/products.config.ts`. The storefront accepts monthly plans only. Historical billing records and price mappings remain available for existing subscribers. The setup script renames existing sandbox products and retires superseded script-managed prices.

Customers can submit their name, sport, position, age, goals, injuries and availability after a confirmed coaching purchase. The dashboard provides a return link for unfinished intake. One submission per subscription creates one coach notification. Admin displays the answers. Production email links to Admin, and development records a simulated delivery. The coach's address belongs in `COACH_INTAKE_EMAIL` and their admin login in `ADMIN_EMAILS`.

The owner’s four photographs and German shepherd artwork are in `public/brand/photos/originals/`. The site serves compressed WebP versions. The former stock image was deleted. Both themes use the artwork palette, condensed headings and CSS grain. Product pages share the six requested sections. Copy rules, palette values and image sources are in `docs/BRANDING.md`.


### Verification and remaining work

Lint, typecheck and the optimized Next.js production build passed. The complete test command passed all 27 Vitest tests across nine files and the Python SDK test.

The HTTP integration tests cover sign-in, monthly checkout, waitlisting, intake validation, duplicate submissions, app entitlement boundaries and admin access. The email transport test checks the coach recipient, dashboard link and retry identifier. The catalog test adds an app through configuration and verifies its signed access claim.

All five images returned successfully through the site’s image handler. The tested body and notice text pairs were at least 6.08:1 in light mode and 7.35:1 in dark mode. Input borders exceeded 3:1 in both modes. The optional mobile browser smoke check stopped at browser startup. Chromium exited before loading a page, and WebKit also failed to start. Visual inspection of the rendered mobile layout remains pending.

Local verification used simulated payments and mail. Hosted checkout and inbox delivery require the configured Stripe prices, webhook credentials, Resend sender and coach mailbox. Production deployment and DNS changes were outside this adjustment.

## Original build handoff

| Owner input | Default used for this build |
| --- | --- |
| **[BUSINESS NAME]**, final logo and **[BRAND COLORS / LOGO]** | Performance Platform, a temporary wordmark, forest green and lime, light and dark themes. The home photograph and local font licenses are in `public/media`. |
| **[TOOL NAME + URL]**, access method and vendor API contract | Coach Database opens a local sample. Set `COACH_DB_URL` for hosting. The default `COACH_CONNECTOR=gated-link` hides the link. Anyone who knows the destination URL can use it. For membership enforcement, supply the vendor's API details and credentials, or configure a receiving tool that verifies signed redirects. |
| Prices, currency, trials, launch dates and visibility | USD 29/month or 290/year for Coach Database, live. USD 19/month or 190/year for Training, waitlist. Motion Capture is hidden, with provisional USD 19/190 pricing. Trials default to zero days. Decide when each product goes live. |
| Stripe account, keys, monthly/yearly price IDs, webhook signing secret, Portal settings, promotion codes and tax settings | Local simulated checkout and cancellation. Create sandbox credentials first. Configure the Stripe retry and cancellation policies. Platform grace during past due is enabled and Stripe Tax is disabled. |
| Domain, DNS, hosting account, Git remote and database | Loopback website and embedded PostgreSQL on this Mac. The Render Blueprint defines a web service, Postgres and a daily 04:15 UTC cron. Choose the deployment workspace, service names and budget before applying it. |
| Verified email domain, sender, Resend key, administrator addresses, optional Google credentials | Browser-bound local inbox for `@example.test`. `admin@example.test` is the local operator. Set the actual sender, admins and credentials in the hosting environment. |
| Production issuer, Auth.js secret, OIDC RSA private key and any connector or per-app HMAC secrets | Fresh in-memory keys for each local run. Keep production values in environment variables. The Blueprint generates the website session secret. |
| Training and Motion Capture destinations, client IDs, redirect URIs, permitted scopes, webhook endpoints and native app identity | Local Training stub at `http://localhost:4100`, seeded client `training-web`; simulated mobile client `mocap-mobile`, callback `com.yourbrand.mocap://callback`. Register actual clients and domains before launch. |
| Apple and Google product identifiers, receipt credentials, bundle/package IDs, storefront purchase rules | Reserved source adapters. Store purchases require the future app's server-side receipt and notification integration. |
| Legal business name and address, support/privacy contacts, acceptable use, minimum age, licensing, governing law, dispute terms, retention, privacy rights and refund eligibility/timing | Terms, Privacy and Refunds are clearly labeled templates. Have counsel complete and approve them. |

The complete variable list is in [.env.example](.env.example).

## What you can use now

- The responsive website includes audience-specific product pages, monthly/yearly pricing, a working waitlist, email sign-in, account editing, subscriptions, a customer dashboard and an admin area with grants, CSV export and delivery history.
- The same product configuration drives the database catalog, pricing, checkout eligibility, waitlists and dashboard destinations. The fourth-product fixture adds a product and verifies its annual price, subscription, effective access and signed token claim.
- Stripe Checkout and the Customer Portal are integrated through the official SDK. Signed, idempotent webhook processing and reconciliation read canonical subscription state. A historical price map preserves previously sold plans when prices change.
- Access combines personal and organization subscriptions across sources. Connector provisioning and signed outbound webhooks use a durable retry queue. Admin grants use the manual subscription source.
- The identity provider supports authorization codes with required S256 PKCE, discovery, JWKS, RS256 access and ID tokens, refresh rotation, family revocation, scoped user information and current entitlements. The separate web stub and simulated native client exercise the contract.

## Verification

| Check | Result |
| --- | --- |
| Clean npm install from lockfile on Node 20.19.0 | Passed, including Prisma client generation |
| Local startup and seed | Embedded database, six default plans, three example accounts, website and local mock banner |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed with strict TypeScript and route type generation |
| `npm test` | 22 Vitest tests in seven files and one Python SDK test passed |
| `npm run build` and production startup | Passed. Both production migrations and catalog seeding ran on a fresh embedded Postgres. The production home and public JWKS responded. The production seed created zero demo accounts. |
| Billing and integrations | All six signed Stripe event types, duplicate and late delivery, provider failure/retry, recovery of missed subscriptions and cancellations, grandfathered prices, team and manual entitlements, three connectors, HMAC retries, web/mobile OAuth and both SDKs passed. Stripe calls used fixtures or mocks. |
| Website HTTP flows | Actual Next.js forms completed magic-link login, checkout, cancellation, profile editing, waitlist registration and admin grant/export. Hidden pages and access restrictions were checked. |
| Dependency and secret checks | The distributable-source secret scan passed. `npm audit --omit=dev` reported zero known vulnerabilities for the verified lockfile. |
| Render Blueprint | Validated against Render’s published Blueprint JSON Schema. |
| Browser automation | Skipped under the requested Mac exception. Chromium crashed at launch in its crash reporter. Rendered mobile layout, keyboard navigation, dark-mode appearance and full WCAG AA conformance still need browser or device review. |

## Known gaps

The actual vendor, Stripe, Resend, Google, Render and mobile store accounts were not connected. The invite API assumes a documented membership contract until the owner selects the tool. Apple and Google receipt verification are intentional future work. The OIDC provider currently publishes one active signing key; replacing it requires coordinating reauthentication with clients. Offline entitlement checks can retain an issued grant for up to 15 minutes. The online entitlement API reads current access.

Git initialization was denied by the sandbox. All source and migrations are present in this directory, with no milestone commits. The unattended run used local test data and made no deployment, payment or email delivery.

## Exact next steps

1. From this directory run `npm install` and `npm run dev`. Open **http://localhost:3000**. Sign in with `coach@example.test` to open the sample database, `athlete@example.test` to try a mock purchase, or `admin@example.test` to manage access.
2. To try app SSO, run `npm run stub` in another terminal and open **http://localhost:4100**. Sign in, grant that user Training access from Admin, and refresh the stub.
3. Fill in the business identity, vendor choice, sender, domain and policy templates above. Put the source and lockfile in your Git repository.
4. Follow [SETUP.md](SETUP.md) to provision a separate Stripe sandbox, verified Resend domain and Render staging installation. Register the webhook and complete the documented 4242 purchase and cancellation.
5. Verify the actual tool's revocation behavior and review staging on a phone and keyboard before enabling live payments. Follow the live-mode section in the owner guide when ready.
6. Use [the app contract](docs/INTEGRATION.md) for Training launch and [the mobile integration guide](docs/MOBILE_INTEGRATION.md) for the native app. Platform choices and environment limits are recorded in [DECISIONS.md](DECISIONS.md) and [BLOCKERS.md](BLOCKERS.md).

