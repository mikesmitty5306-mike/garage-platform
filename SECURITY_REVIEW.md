# Pre-launch security review

## Findings addressed

| Severity | Finding | Local change and verification |
| --- | --- | --- |
| Critical, dependency audit | The full npm audit flagged tinypool and Vitest as critical and the Vitest mocker as moderate. These were development dependencies. | Updated Vitest to 4.1.12 and its lockfile. Both the full and production-only npm audits returned zero advisories. |
| High | The public Auth.js session response included the database session token and internal user fields. Browser JavaScript could read the bearer credential despite its HttpOnly cookie. | The response now selects the expiry and public profile fields explicitly. An HTTP regression checks the session response and cookie attributes. |
| High | An address removed from ADMIN_EMAILS kept its stored admin role and could still use an existing session. | Admin pages, actions, downloads, service-layer grants and OIDC profile claims use the current allowlist and stored role. A regression exercises a logged-in former admin, every admin page, all three downloads and all four privileged server actions. |
| High, availability | A mail preview could consume the sign-in credential before the customer opened it. | GET and HEAD only display the confirmation page. The link proof stays in a URL fragment until the form POST. The six-digit code and the link share one database record. Tests cover separate cookie jars, concurrent redemption, expiry, lockout, invalid proofs, form origin and both rate limits. |
| Medium | A same-origin return URL could produce a destination beginning with two slashes. | Return destinations are checked before saving and redirecting. Regression coverage includes a normal local return and the ambiguous path. |
| Medium | Some dependency exceptions were written verbatim to logs or durable delivery errors. | Auth and maintenance logs use fixed messages. Queue errors retain an allowlisted HTTP status. Sign-in and authorization request URLs are excluded from application request logging. Tests cover redaction, status diagnostics, sender behavior and source secret scanning. |
| Medium | A scheduled cancellation during a Stripe retry could produce an open-ended app grant. Remote removal could also wait for the daily reconciliation if the final webhook was delayed. | Scheduled grants use the paid end time. Reads enforce the deadline and the existing 30-second worker reconciles expired Coach Database grants for removal. Tests cover retry grace, the cutoff and the removal task. |

## Controls reviewed

| Area | Behavior and evidence |
| --- | --- |
| Email authentication and sessions | Each email contains a random 256-bit link proof and a uniformly generated six-digit code. The database stores keyed digests. Both expire after 900 seconds. Row locking commits consumption and creation of one database session together. Five failed code submissions lock the code. The unguessable link remains usable until success or expiry. Confirming in a new browser requires no request cookie. The demo inbox is confined to local mode. Legacy email callbacks lead to a new request. Google requires a verified email. Sign-out invalidates the database session. |
| CSRF, limits and response headers | The request and confirmation forms require the configured Origin. Database-backed fixed windows limit requests to 8 per email and 30 per IP per 15 minutes. Verification allows 20 code submissions per email and 60 submissions per IP per 15 minutes, across challenges. OAuth, Auth.js, waitlist and Stripe routes also have limits. Website responses set a nonce-based script CSP, deny framing and content sniffing and suppress referrers. Production uses HSTS and secure session cookies. |
| Stripe | The SDK verifies the original request body with the destination secret and its 300-second signature tolerance. The event ID, canonical subscription update and notifications commit together. A per-subscription lock serializes fresh reads from Stripe. Duplicate events, stale signatures, delayed updates, refunds and provider failures have regression coverage. Reconciliation also uses canonical Stripe state. |
| Coach Database and retry queue | The sender uses HMAC-SHA256, fresh timestamps, HTTPS for external destinations, blocked redirects and a stable revision ID across retries. The worker locks the customer's access state and rechecks revision and entitlement before delivery. Five unsuccessful provisioning attempts produce a manual task and alert. In-process and loopback receiver tests exercise the wire contract, retries and superseded work. |
| OIDC | Only exact registered redirect strings and S256 PKCE are accepted. The authorization code lasts five minutes and is consumed under lock. RS256 access and ID tokens last 15 minutes. Refresh rotation preserves the original 30-day family deadline and reuse revokes the family. The API validates token type, issuer, registered client audience and scope. Web, native-client and SDK tests exercise these paths. |
| Intake and exports | Reads and submissions use the session user and an eligible coaching subscription. A uniqueness constraint prevents duplicate intake or notification. Admin-only CSV routes share quoting, escaping and formula-prefix protection, including whitespace and full-width formula prefixes. Email contains no intake answers. |
| Customer lifecycle | Signed fixture events and HTTP forms cover purchase, intake, failed payment, recovery, scheduled cancellation, the period boundary and a fresh subscription. The dashboard and portal use the customer's own Stripe mapping. |

## Open owner findings

| Severity | Owner action |
| --- | --- |
| Medium | Verify that the hosted reverse proxy appends or replaces the client IP at the trusted end of X-Forwarded-For and restricts direct origin access. The application relies on that boundary for IP limits. |
| Medium | Confirm that the external Coach Database rejects stale signatures and persists event IDs atomically with membership changes. The current POST protocol signs the timestamp and body. It relies on TLS and receiver validation of the grant or revoke operation. The external service and its logs were outside this checkout. |
| Medium | Restrict access to database backups and revoke sessions after a suspected database disclosure. Auth.js stores live database session handles. |
| Low | Offline app entitlement claims can remain valid until the 15-minute token expiry. Consumers that require immediate removal can use the online entitlement endpoint. |
| Low | OIDC publishes one active signing key. Coordinate rotation with app operators and plan an overlap window for public keys. |

Live mail delivery and link rewriting, real-device rendering, hosted proxy behavior and external vendor enforcement require owner checks. Local tests use simulated mail, Stripe and Coach Database services.
