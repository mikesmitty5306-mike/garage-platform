Daytime work on The Garage platform. The staging site is deployed on Render from GitHub main. Do NOT push or deploy, and do NOT read, print or change render.env (it holds secrets). Follow docs/BRANDING.md: plain, requirement-driven copy, no hype, no '!'. Keep every existing test passing.

0. CATCH UP: if ADJUSTMENTS-2.md exists, finish any of its items that aren't done (check the code and MORNING_REPORT.md). Skip anything already complete.

1. HEALTH AND DEPLOY SAFETY
- Add GET /api/health: returns 200 with {ok, db} after a quick database query, and 503 if the database is unreachable. Set healthCheckPath: /api/health for the web service in render.yaml.
- On startup, log one clear line listing any missing required env vars (names only, never values).

2. LAUNCH DOCS (plain steps for a non-technical owner)
- GO_LIVE.md, an ordered checklist to switch from test to live:
  - activate the Stripe account (business details, bank, ID)
  - run stripe-setup with the live key
  - create the live webhook with all seven events, including checkout.session.completed, using Snapshot payloads
  - update the Render env vars (live keys, price IDs, webhook secret); STAGING_MODE=false
  - real purchase and refund test
  - legal pages reviewed
- DOMAIN_MOVE.md, for moving garagetraining.net from Squarespace to this site:
  - check where the domain is registered; keep it renewed
  - before cancelling Squarespace, list the existing DNS records, especially MX/email, and keep them
  - add the Render records for the apex and www
  - verify the domain in Resend (SPF/DKIM records)
  - set EMAIL_FROM to an address at garagetraining.net
  - update APP_URL/AUTH_URL and the Stripe webhook URL
  - only then cancel the Squarespace website plan
  - remind the owner that existing Squarespace subscribers must re-subscribe here

3. EMAIL READINESS
- Make the sender address configurable (EMAIL_FROM), and document that onboarding@resend.dev only reaches the Resend account owner.
- Check that every email template follows the copy rules and works with any sender.
- Add a 'Send test email' button in Admin that emails the signed-in admin, to check delivery.

4. ADMIN AND COACH TOOLS
- Admin home: counts (active subscriptions per product, pending intakes, pending Coach Database provisioning and removals) with links.
- Intake list: filter by product and date, 'mark reviewed', CSV export.
- Coach Database access page: the full pending/active/to-remove cycle works; add a CSV export.

5. QUALITY
- Run axe-core with jsdom over server-rendered HTML for the main pages (no browser; don't try to launch Chromium or WebKit) and fix serious or critical issues.
- Check mobile CSS at 375px: no horizontal scroll, tap targets at least 44px, the nav collapses, and pricing cards stack.
- Write REVIEW_CHECKLIST.md: a short manual phone check, page by page.

6. FINISH
- Run lint, typecheck, build and all tests.
- Add 'Adjustments 3' to the top of MORNING_REPORT.md: what changed, test results, anything not done, and the exact commands for the owner to review, commit and push (git add -A; git commit; git push).
- When everything is done and passing, create an empty file named DONE-3.
