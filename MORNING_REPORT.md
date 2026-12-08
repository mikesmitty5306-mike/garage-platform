# Morning report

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

