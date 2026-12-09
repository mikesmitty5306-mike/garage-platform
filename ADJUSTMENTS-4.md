Pre-launch work on The Garage platform. Do NOT push or deploy. Do NOT read, print or change render.env. Follow docs/BRANDING.md. Keep every existing test passing.

1. PHONE SIGN-IN (top priority). The magic link works on a laptop but fails on a phone, probably because the link opens in a different browser or app from the one that requested it.
- Make the emailed link work in any browser or device, single-use, with a 15-minute expiry. Don't require the requesting browser's cookies. Keep CSRF protection on the request form.
- Also put a 6-digit code in the same email, with a 'Enter code' screen right after requesting, so the person can type it on the same device without switching apps. Limit to 5 attempts, a 15-minute expiry and single use, and rate-limit by email and IP.
- Email link scanners and previews (for example Outlook/Apple) must not use up the token: the GET shows a 'Confirm sign in' button, and the POST signs in.
- Clear plain error pages ('This link has expired. Request a new one.' with a button). Tests for each case.

2. SECURITY REVIEW (write SECURITY_REVIEW.md, then fix every critical and high finding):
- authentication and sessions, admin authorisation on every admin route and action
- the Stripe webhook (signature, idempotency, replay)
- the Coach Database provisioning signatures and the retry queue
- the OIDC provider (PKCE, redirect URI matching, token lifetimes)
- intake data access (customers see only their own)
- CSV exports (formula injection)
- rate limits, security headers and CSP
- secrets never logged, npm audit
Add tests for each fix. List medium and low findings for the owner.

3. CUSTOMER LIFECYCLE CHECK
- Walk through these with tests: new customer → purchase → intake → dashboard; failed payment → retry → access rules; cancel at period end → access until the end date → removal; re-subscribe.
- Make sure each step sends the right plain email and shows the right dashboard state.
- Add a 'Billing history' link (to the Stripe portal) on the dashboard.

4. FINISH
- Run lint, typecheck, build and all tests.
- Add 'Adjustments 4' to the top of MORNING_REPORT.md: changes, security findings (fixed and open), test results, and the exact review and push commands.
- Create DONE-4 when everything passes.
