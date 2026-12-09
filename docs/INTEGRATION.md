# First-party app integration

The platform owns identity, payment records and product access. The app owns its training or assessment features. An app uses a product key to decide access. A client ID identifies the consuming app and serves as its token audience. Website sessions stay at the issuer.

## Launch Training

1. Set the Training entry to live with `TRAINING_STATUS=live`. Configure `TRAINING_APP_URL` and `STRIPE_PRICE_TRAINING_MONTH` for the same Stripe environment. Run `npm run db:deploy` on release to synchronize the catalogue.
2. Register the real callback in an AppClient. Save the example below with your actual values in a JSON file. In the service environment run `npm run register-client -- path/to/client.json`. Running it again replaces that client's settings. Registration is an operator command. Choose a separate client ID for every app and environment.
3. Add PKCE login and the SDK middleware or equivalent verification to the app. Use the online access endpoint for decisions needing current status. Test purchase, cancellation, refresh and sign-out on staging before opening sales.

```json
{
  "id":"training-web",
  "type":"web",
  "redirectUris":["https://training.example.com/callback"],
  "allowedScopes":["openid","profile","email","entitlements","offline_access"],
  "webhookUrl":"https://training.example.com/platform-events",
  "webhookSecretEnv":"TRAINING_WEBHOOK_SECRET"
}
```

Register trusted first-party receivers only. An app with a webhook receives platform-wide entitlement and profile events. Omit both webhook properties when the app uses polling. Store the per-app secret in the web and cron environments and the receiving app. Register native clients as described in [Mobile integration](MOBILE_INTEGRATION.md).

## Try the separate web app

Start `npm run dev` in one terminal and `npm run stub` in a second. Open http://localhost:4100. Sign in with an example.test address. The stub checks the API and displays **Subscribe**. In the platform, sign in as `admin@example.test` and grant Training manually to the original account. Refresh the stub to see **Access granted**. The seeded web callback is exactly `http://localhost:4100/callback`. The stub stores tokens server-side in memory. Its loopback HTTP cookie and temporary session store are local demonstration settings. Use HTTPS, Secure/HttpOnly cookies and a durable session store in the real web app.

## Authorization and tokens

Discover endpoints at `{issuer}/.well-known/openid-configuration` and public verification keys at `{issuer}/.well-known/jwks.json`. Configure the expected HTTPS issuer and client ID independently in each app.

| Endpoint | Request | Result |
| --- | --- | --- |
| `/oauth/authorize` | Browser GET with `response_type=code`, client ID, exact redirect URI, scope, PKCE challenge and method S256 | Website login if needed, then the registered callback with a single-use code and echoed state |
| `/oauth/token` | POST form with `grant_type=authorization_code`, `client_id`, `redirect_uri`, `code`, `code_verifier` | Bearer access token, ID token, lifetime in seconds and refresh token when requested |
| `/oauth/token` | POST form with `grant_type=refresh_token`, `client_id`, `refresh_token` | Fresh token bundle and rotated refresh token |
| `/oauth/revoke` | POST form with `client_id` and `token` containing a refresh token | Revokes the refresh-token family |
| `/oauth/userinfo` | GET with an access token bearing `openid` scope | Current identity claims permitted by scope |
| `/api/v1/me/entitlements` | GET with an access token bearing `entitlements` scope | Current effective products, flags, sources and expiries |

Token and revocation requests use `application/x-www-form-urlencoded`. Clients are public, with token endpoint authentication method `none`. For each login, generate a random 43–128 character verifier, a state value and a nonce. Store them in the initiating session. Send the unpadded base64url SHA-256 hash of the verifier as `code_challenge`. Check returned state before exchange. Validate the ID token's RS256 signature, issuer, audience, expiry and nonce. Compare the identity subject with the access token. The runnable web example implements this sequence. [PKCE specification](https://www.rfc-editor.org/rfc/rfc7636)

Authorization codes expire in five minutes. Access tokens have header type `at+jwt`, a registered client audience and a 15-minute lifetime. ID tokens have type `JWT`. The `openid` scope is required. Request `profile` for roles, `email` for email, `entitlements` for active product keys and `offline_access` for refresh. Request only registered scopes. Refresh tokens are opaque, stored as digests, and rotate within an absolute 30-day family lifetime. Serialize refresh requests. Reuse of a spent token revokes the family. Failed exchanges return HTTP 400 with an OAuth error. Invalid access tokens return 401. Insufficient API scope returns 403.

Signing keys must persist in production. Replacing `OIDC_PRIVATE_KEY` publishes a new key ID and invalidates previous tokens once caches update. Coordinate replacement with clients, refresh or reauthenticate them, and allow for the five-minute JWKS cache. This minimal provider supports one active key and registered first-party clients.

## Verify an app request

The JavaScript package is an npm workspace. Copy the package into another project or install its packed tarball. For Express, configure `PLATFORM_ISSUER` and `PLATFORM_CLIENT_ID`, then protect the route.

```js
import { requireEntitlement } from 'platform-sdk-js'
app.get('/program', requireEntitlement('training'), showProgram)
```

For a Next.js route handler, return the denial response or continue into the route.

```js
const protect = requireEntitlement('training', { issuer, audience: 'training-web' })
export async function GET(request) {
  const denied = await protect(request)
  if (denied) return denied
  return Response.json({ access: 'granted' })
}
```

The lower-level helpers are `verifyToken(token, {issuer, audience})` and `hasEntitlement(verifiedClaims, productKey)`. Install the Python package from `packages/platform-sdk-python` into your app environment. It uses PyJWT with its cryptography backend.

```python
from platform_sdk import verify_token, has_entitlement
claims = verify_token(token, issuer=issuer, audience="training-web")
allowed = has_entitlement(claims, "training")
```

Offline checks see the access snapshot at token issuance. A cancellation, manual revocation or membership change can take up to 15 minutes to reach an offline verifier. The online API checks the database on every request. Use its response for immediate access decisions.

```json
{"products":[{"productKey":"training","active":true,"expiresAt":null,"sources":["manual"]}]}
```

An omitted product or one with `active:false` means no access. A null active expiry means the current grant has no fixed end. A user inherits organization grants via membership. A product stays available while any eligible subscription from any subject or source grants it. The API exposes inactive historical products too.

## Outbound events

The database transaction that processes a change also queues its deliveries. Each request is an HTTP POST with the exact UTF-8 JSON body `{"id":"…","type":"entitlement.granted","data":{"userId":"…","productKey":"training","connector":null}}`. The other types are `entitlement.revoked` and `user.updated`. Profile events include user ID, email, name and sport. Treat the event as a signal to read current state when order matters.

Check the Unix timestamp in `x-platform-timestamp` within a five-minute freshness window. Compute HMAC-SHA256 over the timestamp, a literal period and the original request bytes. Compare the 32-byte digest with the hex-decoded `x-platform-signature` using a constant-time comparison. Reject malformed headers, stale timestamps and invalid signatures. Deduplicate by event ID in the same transaction as your local update. Acknowledge with 2xx after committing. Retries reuse the event ID and sign with a fresh timestamp. The web worker checks every 30 seconds and the daily cron also drains pending jobs. Backoff starts at 30 seconds and caps at one day. Admin shows attempts, errors and delivery status.

## Add a product or a billing source

Add a complete entry to `src/products.config.ts`. Set its kind to `coaching` for post-checkout intake or `app` for a destination and entitlement. Set the monthly USD price, visibility, photo and product detail fields. Configure the printed `STRIPE_PRICE_<KEY>_MONTH` ID and sync the catalog. The config-only product fixture checks billing and token claims.

A billing source owns verification of its evidence. Write its verified subscription through `recordSubscription` in a transaction, with a stable external ID and exactly one user or organization subject. The derived entitlement aggregates overlapping subscriptions from each source. Admin grants use source `manual`. Apple and Google are reserved until their receipt adapters are implemented. The default past-due policy preserves access during Stripe retries. For other app products, `PAST_DUE_ACCESS=false` suspends access on past due. Canceled and unpaid records grant no access. Reconciliation retrieves canonical Stripe subscriptions, rebuilds derived state, and repairs tool membership.

## Coach Database access

With both `COACH_DB_API_URL` and `COACH_DB_PROVISIONING_SECRET` configured, Coach Database uses the invite-api connector. It signs each grant and revoke with HMAC-SHA256. Grant returns either `{state: "invited", invite_url, expires_at}` or `{state: "active", login_url}`. The platform emails the setup link and expiry or the restored-access login link during the grant job. The provisioning service must replay the same grant response for retries with the same event ID. The platform also uses that ID for mail idempotency.

Admin and the customer dashboard show **Invitation sent** with the UTC send time once the email service accepts an invitation. **Resend invitation** in Admin requests a fresh grant with a new event ID. The platform keeps the send time and excludes the invitation URL from its records and logs. Successful removals are marked revoked. After five failed attempts, Admin shows a manual task and the outbox alerts `ADMIN_EMAILS`.

With either setting absent, Coach Database uses the managed-access connector. An effective grant queues a provision task and email to `COACH_INTAKE_EMAIL`. Staff send the invitation in the external database and confirm **Account created** in Admin. The platform emails the customer the `COACH_DB_URL` and displays the dashboard link. Access stays available while Stripe retries a failed payment. When the last grant ends, the link disappears, staff receive a removal task and email, and **Account removed** closes the task. Each transition and email result is recorded in the audit log.

Organization integrations should call `setMembership(tx, userId, orgId, member)` when assigning or removing a seat. This updates inherited access, connector provisioning and app notifications. Apply team-management authorization before invoking this internal service.

When changing a Stripe price, create a new recurring price for the same product and interval, update the configured ID, and synchronize the catalog. The previous ID stays associated with its historical plan so future events for existing subscriptions still resolve.
