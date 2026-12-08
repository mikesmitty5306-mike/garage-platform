# Connect the Motion Capture app

The platform signs in the athlete or coach and exposes their current access to product `mocap`. The app can integrate while the product is hidden. Use an admin grant for a test account until a sales channel is ready.

## Register the native client

Provision an `AppClient` with type `mobile`. The local seed uses client ID `mocap-mobile` and callback `com.yourbrand.mocap://callback`. The two slashes, host, path, case and trailing slash are part of the registered string. Use a scheme derived from a domain your organization controls in the release build. A verified universal link on iOS or app link on Android is also suitable when registered verbatim.

Set the issuer to the platform's HTTPS origin on a device. The simulated local test uses `http://localhost:3000`. A physical phone's localhost points to the phone. Configure the issuer as an app setting and load its metadata at `/.well-known/openid-configuration`. Keep the client ID public. The OAuth signing key, billing keys and outbound webhook secrets belong on servers. [OAuth for native apps](https://www.rfc-editor.org/rfc/rfc8252.html)

## Complete one sign-in

1. On **Sign in**, begin an authorization request with a fresh random state, OIDC nonce, and a fresh PKCE verifier. A maintained client library can generate all three. The verifier is a high-entropy URL-safe random string of 43–128 characters. The S256 challenge is the base64url encoding of the SHA-256 digest of its ASCII bytes, without padding. Keep the verifier, state and nonce with this pending request.
2. Open the system authentication browser at the discovered authorization endpoint (`/oauth/authorize`). Supply the following parameters through the URL builder in the library.

   | Parameter | Value |
   | --- | --- |
   | `response_type` | `code` |
   | `client_id` | `mocap-mobile` |
   | `redirect_uri` | `com.yourbrand.mocap://callback` for the seeded client |
   | `scope` | `openid email profile entitlements offline_access` |
   | `state`, `nonce` | The fresh values for this sign-in |
   | `code_challenge`, `code_challenge_method` | Generated challenge and `S256` |

3. When the app receives the callback, confirm the exact expected callback destination and compare `state` with the pending request. Reject unsolicited callbacks, missing values and mismatches. If the user cancels, clear the pending request and let them start again.
4. Exchange the returned `code` exactly once using an HTTPS `POST /oauth/token`. Use the form content type `application/x-www-form-urlencoded`. Send `grant_type=authorization_code`, `client_id`, the original `redirect_uri`, `code` and the original `code_verifier`. A public mobile client exchanges without a client secret. The code expires after five minutes. An expired or already-used code requires a new sign-in.
5. Use the OIDC library to validate the ID token signature, issuer, audience, expiration and the original nonce before treating it as proof of identity. The access token authorizes API requests. Keep access tokens in memory where possible. Store the current refresh token in Keychain or Android Keystore-backed secure storage. Avoid logging callbacks, verifier values or tokens.
6. Call the entitlements endpoint and gate the assessment on an active `mocap` entry. Check again when the app returns to the foreground or starts an assessment. Apply the same check on the server that runs assessments.

   ```ts
   async function canAssess(issuer: string, accessToken: string): Promise<boolean> {
     const response = await fetch(new URL('/api/v1/me/entitlements', issuer), {
       headers: { Authorization: 'Bearer ' + accessToken },
     })
     if (!response.ok) throw new Error('Entitlement check failed (' + response.status + ')')
     const { products } = await response.json() as {
       products: { productKey: string, active: boolean, expiresAt: string | null }[]
     }
     return products.some(p => p.productKey === 'mocap' && p.active &&
       (p.expiresAt === null || Date.parse(p.expiresAt) > Date.now()))
   }
   ```

7. Access tokens last 15 minutes. Use one refresh operation at a time. POST to `/oauth/token` with the same form encoding and `grant_type=refresh_token`, `client_id=mocap-mobile`, and `refresh_token`. Atomically replace the stored refresh token with the newly returned value before releasing other waiting requests. On `invalid_grant` discard the local session and open a new authorization request. A lost successful refresh response can also require signing in again. [OAuth security best current practice](https://www.rfc-editor.org/rfc/rfc9700.html#section-4.14)
8. On sign-out, send a form-encoded `POST /oauth/revoke` with `client_id` and `token` set to the saved refresh token to revoke its family. Clear local tokens and entitlement results even when offline. Revocation prevents future refreshes. Previously issued access tokens expire after 15 minutes. The device's system browser can retain its own platform login session for single sign-on.

## React Native with Expo

Use `expo-auth-session` with `expo-crypto`, `expo-web-browser` and `expo-secure-store`. Set `expo.scheme` to the registered scheme in app configuration, build a native development client, and install it on the device. Rebuild after changing the scheme. Use `useAutoDiscovery(issuer)`, construct an AuthRequest with `ResponseType.Code`, `usePKCE: true`, S256, the registered URI and allowed scopes. Include the fresh nonce in `extraParams`. Invoke the authorization prompt from a button, then pass the pending request's `codeVerifier` as `code_verifier` in `exchangeCodeAsync`. Supply the same redirect URI during exchange. Read the returned tokens and persist the rotating refresh token using SecureStore. Use an OIDC validation library when consuming an ID token. Expo Go cannot register your custom callback scheme. [Expo authentication guide](https://docs.expo.dev/guides/authentication/) · [AuthSession API](https://docs.expo.dev/versions/latest/sdk/auth-session/)

## Swift on iOS

Add AppAuth-iOS to the app. Register the custom scheme under the app target's URL Types, or configure Associated Domains for a claimed HTTPS callback. Discover the service from the fixed issuer with `OIDAuthorizationService`. Build an `OIDAuthorizationRequest` for a public client with the registered callback and scopes. Use AppAuth's authorization-code initializer with PKCE and retain its external user-agent session while presenting the system authorization UI. Forward matching callback URLs from the scene or app delegate to that session. Persist updated `OIDAuthState` securely in Keychain after token changes. Use its fresh-token operation before the API call. [AppAuth-iOS setup and examples](https://github.com/openid/AppAuth-iOS)

## Store billing and release tests

Digital subscriptions that unlock in-app functionality generally fall under App Store in-app purchase or Google Play Billing requirements. External purchase links and alternative billing programs depend on distribution channel, storefront and eligibility. Decide the mobile purchase UI for each supported storefront before submitting. The web stub's link to Stripe pricing is a web integration example. [Apple App Review Guidelines §3.1](https://developer.apple.com/app-store/review/guidelines/#payments) · [Google Play payments policy](https://support.google.com/googleplay/android-developer/answer/9858738)

Both store sources have reserved adapters. Before enabling purchases, finish server-side verification and account binding for each store, including transaction ownership, bundle or package identity, product mapping, expiry, renewals, refunds, restoration and duplicate notifications. Map a verified store transaction to a `Subscription` with source `apple` or `google`, then invoke the platform's subscription-derived entitlement calculation. One active source can continue granting access after another ends. Store purchase UI alone cannot grant access. [App Store Server API](https://developer.apple.com/documentation/appstoreserverapi) · [Verify Google Play purchases](https://developer.android.com/google/play/billing/security#verify)

Run `npm test` from the platform project for the simulated client flow. Before releasing the native app, also test on a device with and without an existing browser session, after force-quitting during sign-in, after entitlement revocation, and after refresh-token rotation. Confirm the app returns from the browser for the precise callback registered in that build.
