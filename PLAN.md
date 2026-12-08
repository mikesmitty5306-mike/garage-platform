# Build plan

1. Use a single product catalogue, Prisma migrations and an embedded PostgreSQL development runner.
2. Connect Auth.js database sessions to email sign-in and account maintenance.
3. Derive user and organization access from subscription sources. Audit administrative grants.
4. Route Checkout, Portal, verified Stripe events and daily reconciliation through the same subscription logic.
5. Connect Coach Database access changes to the selected provisioning adapter.
6. Register first-party clients, expose discovery, JWKS, rotating tokens and entitlements, and deliver signed events from an outbox.
7. Exercise both SDKs, a web client and a simulated native client.
8. Build the marketing, customer and operator pages with responsive light and dark themes.
9. Supply a Render Blueprint and owner and app integration guides.
10. Run the checks, record results and outstanding configuration, and report completion.
