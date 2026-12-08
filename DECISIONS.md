# Implementation decisions

- Use the supplied business name and price defaults in US dollars, with zero trial days until the owner chooses a trial. Training starts on the waitlist and motion capture stays hidden.
- Use Node 20-compatible Prisma 6, Next.js 15, Auth.js v5 beta and Vitest 3. The same versioned SQL migrations serve embedded and hosted PostgreSQL.
- Local development uses a loopback-only embedded database and loopback website with seeded example.test accounts. Production requires external configuration. The runner generates an in-memory signing key and session secret on every start. Existing local app tokens and unused magic links are invalidated across restarts.
- The requested Render Blueprint is the deployment target. No hosted resources are created during the build.
- The workspace arrived without a Git repository and the sandbox denied git init. Milestone files are written directly to the project.

- Prisma uses its pg driver adapter with unnamed statements. This works across multiple clients on PGlite's shared PostgreSQL connection and on Render Postgres.
- npm orchestrates installation, development and all tests. The Python SDK has native Python dependencies. Its test runner uses a project-local virtual environment and pip wheels for PyJWT and cryptography.
- Stripe 18 provides the item-level billing period and invoice subscription parent used by the integration. The webhook accepts the older invoice subscription reference too.
- The SDK and stub use public first-party clients, scoped claims and PKCE S256. Explicit refresh revocation and spent-token reuse invalidate the refresh family. Offline access snapshots last at most 15 minutes.
- Render selects Node 22 for hosting. The implementation and verification use Node 20.19 locally.
- Local development uses filesystem polling on this Mac after native filesystem watches reported EMFILE.

- Use Resend's built-in HTTP email provider. The optional SMTP transport is omitted. Pin patched PostCSS and Prisma CLI transitive utilities in npm overrides; verify migrations, generation and the production build with these pins.
- Keep a historical mapping from Stripe price IDs to plans. Grandfathered subscriptions continue to renew and cancel correctly after a price replacement.
- Store checkout and receipt evidence as subscriptions. Effective access combines direct and team entitlements. Membership mutations enqueue the same effective-access events as subscription changes.
