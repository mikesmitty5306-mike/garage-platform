# Owner setup

Start with the local preview. The remaining steps create your own test installation and, when you choose, a separate installation that can charge customers.

## 1. Try the site on your Mac

Open Terminal in the project folder. Use Node 20.19 or newer and its included npm. Run these commands one line at a time.

```sh
npm install
npm run dev
```

Open **http://localhost:3000**. Look for the mock-mode banner. The first run sets up a private local database. Sign in as `coach@example.test` to see a pending Coach Database invitation, `athlete@example.test` to try checkout, or `admin@example.test` to review subscriptions. Open the local inbox shown by the sign-in page to follow your magic link. Press Control-C in Terminal to stop the site. Keep the local preview for demonstrations. The hosted test below exercises Stripe and Resend with your own accounts.

## 2. Create the Stripe test catalog

1. Create your Stripe account. In the Dashboard account picker, open a sandbox. Open **Developers → API keys** in that sandbox and copy its secret test key into your password manager. [Stripe keys and sandboxes](https://docs.stripe.com/keys)
2. In the project folder, copy `.env.example` to `.env`. Open `.env` in a plain-text editor and enter that key after `STRIPE_SECRET_KEY=`. Save this private file locally. The example file stays blank.
3. Run the following command in Terminal. It uses the product catalog from this project to create sandbox products and recurring prices. Keep the printed variable names and their matching price IDs for Render.

   ```sh
   npm run stripe-setup
   ```

4. Check **Product catalog** in the same sandbox. Check each monthly USD price against `src/products.config.ts`. The athlete app opens for checkout when its status changes to live. [Stripe products and prices](https://docs.stripe.com/products-prices/manage-prices)
5. Open **Settings → Billing → Customer portal**. Save a portal configuration with payment method management and subscription cancellation enabled. Choose whether cancellation takes effect immediately or at the end of the paid period. Leave switching products disabled while Training is on the waitlist. [Configure the Customer Portal](https://docs.stripe.com/customer-management/configure-portal)

## 3. Set up sign-in email

1. Create a Resend account. Add a domain you own under **Domains**. A subdomain such as `mail.yourdomain.com` keeps these sign-in messages separate from other business mail.
2. At your domain registrar or DNS host, add the DNS records shown by Resend. Return to Resend and verify the sending domain. Choose a From address on that exact verified domain. [Resend verification](https://resend.com/docs/dashboard/domains/introduction)
3. Under **API Keys**, create a sending key restricted to that domain. Store it privately. You will enter the key and From address in Render. [Resend API keys](https://resend.com/docs/dashboard/api-keys/introduction)

## 4. Create a Render test installation

1. Put the project source and its lockfile in a private Git repository connected to Render. Include `render.yaml`. Keep private environment files, logs, local databases and `node_modules` out of the repository.
2. Generate the OAuth signing key on your Mac in a private terminal with session recording disabled. This command places a new private key on your clipboard with escaped line breaks. Paste it into the `OIDC_PRIVATE_KEY` field in Render, save a copy in your password manager, then clear your clipboard.

   ```sh
   node -e "const c=require('node:crypto'); process.stdout.write(c.generateKeyPairSync('rsa',{modulusLength:3072}).privateKey.export({format:'pem',type:'pkcs8'}).toString().trim().split(String.fromCharCode(10)).join(String.fromCharCode(92)+'n'))" | pbcopy
   ```

3. For a sandbox, remove the production domain from the sandbox Blueprint and use the sandbox HTTPS origin for both `APP_URL` and `AUTH_URL`. In Render choose **New → Blueprint**, connect the repository, select its branch and leave the path as `render.yaml`. Review the three resources and their charges before applying. The web service runs the website, managed PostgreSQL stores the accounts, and the scheduled job reconciles billing daily at **04:15 UTC**. Each uses Render's default paid compute size. [Render Blueprints](https://render.com/docs/infrastructure-as-code) · [Render cron jobs](https://render.com/docs/cronjobs)
4. Fill the prompts using the table below. Click **Deploy Blueprint**. Wait for the database and web service to become available. The web service's Events tab shows the build, database migration and server start. Open its HTTPS address.

| Setting | Value to use |
| --- | --- |
| `ADMIN_EMAILS` | Your own sign-in email. Use commas between multiple administrators. |
| `AUTH_RESEND_KEY`, `EMAIL_FROM` | The Resend key and From address from step 3. |
| `OIDC_PRIVATE_KEY` | The generated private key. Keep it stable across restarts. |
| `STRIPE_SECRET_KEY` | The Stripe sandbox secret key. |
| `STRIPE_PRICE_<KEY>_MONTH` | Each monthly price ID printed by the setup script. |
| `COACH_INTAKE_EMAIL` | Coach notification mailbox. Give the coach admin access through `ADMIN_EMAILS`. |
| `COACH_DB_URL` | The destination a paying coach should open, including `https://`. |
| `DATABASE_URL`, `AUTH_SECRET`, `APP_URL`, `AUTH_URL` | Supplied automatically by the Blueprint. The production public address is `https://garagetraining.net`. |
| `STRIPE_WEBHOOK_SECRET` | Add this to the web service after creating the Stripe event destination in step 5. |

Coach Database uses managed invitations. The external database must require a member sign-in. The platform charges $100 monthly through Stripe. Remote Training is on the waitlist. Stripe Tax defaults to off.

To change the displayed business name, edit `src/content/brand.ts`. Before switching Training to live, set `TRAINING_APP_URL` to the real app. The locally seeded clients and granted coach account are only created in local mode. Register your production apps as described in [the integration contract](docs/INTEGRATION.md).

Add the per-app webhook signing secrets to that shared group when registering outbound webhooks so scheduled retries can sign them. Enter these secret values in the Render dashboard. Keep the group’s non-secret defaults in the Blueprint.

For optional Google login, create a Web application OAuth client in Google Cloud, register the exact callback `https://YOUR-SITE/api/auth/callback/google`, and add `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` to the web service. Replace `YOUR-SITE` with your hostname. [Google OAuth web client](https://developers.google.com/identity/protocols/oauth2/web-server)

## 5. Connect Stripe to the test site

1. In the **same Stripe sandbox**, open **Workbench → Webhooks**. Add an event destination for events on your account. Choose a webhook endpoint and enter the full address `https://YOUR-SITE/api/stripe/webhook`. Replace `YOUR-SITE` with the hostname Render assigned. Use snapshot events for these six types. [Stripe webhook endpoints](https://docs.stripe.com/webhooks)

   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.paid`
   - `invoice.payment_failed`

2. Reveal the destination's **Signing secret**. In Render open the web service, choose **Environment → Add Environment Variable**, name it `STRIPE_WEBHOOK_SECRET` and enter the value. Save and redeploy. Stripe uses a different signing secret for each destination. [Stripe signature verification](https://docs.stripe.com/webhooks/signature)
3. Sign in on the hosted site with your admin email. Open the link from the email, visit Admin, and confirm that you can see the users, subscriptions, waitlist and webhook history.

## 6. Buy and cancel a test subscription

1. In a private browser window, sign in with a second email address you control. Open Pricing and choose a monthly Coach subscription. Confirm that Stripe Checkout shows the sandbox and expected price.
2. Enter test card **4242 4242 4242 4242**, a future expiry, any three-digit CVC, and a valid billing postal code. Complete Checkout. [Stripe test cards](https://docs.stripe.com/testing)
3. Open the dashboard and refresh after the webhook arrives. Check for the invitation setup message. In the external database, send the invitation to the subscriber’s email. In Admin under **Coach Database access**, click **Account created**. Verify that the customer receives instructions and that **Open Coach Database** opens the configured destination. In Stripe, inspect the subscription and successful webhook deliveries. If access is missing, check the signing secret and price IDs first, then resend a failed delivery from the destination's history.
4. Open **Manage billing** and cancel. Immediate cancellation should remove access after its webhook. A cancellation scheduled for period end should preserve access through the paid period. Check that the link disappears when access ends. Remove the external account, then click **Account removed** in Admin.
5. In Render, open the reconciliation cron job and trigger a run. Check its logs for a successful exit. With the default retry setting, an unpaid renewal remains accessible while Stripe reports the subscription past due. The unpaid or canceled status ends that source of access.

## 7. Connect the domain and switch to live payments

1. Prepare a **separate** production installation with its own database, signing key and credentials. A fresh database keeps sandbox customers, Stripe IDs and manual grants out of the paying customer environment. The same Blueprint can be used in a separate Render workspace. In one workspace, give every resource and its references a unique production name before applying.
2. In the production web service, open **Settings → Custom Domains**, verify `garagetraining.net` and `www.garagetraining.net` and follow Render's DNS instructions at your registrar. Click **Verify** and wait for HTTPS to work. The production Blueprint uses `https://garagetraining.net` for both origins. Verify that www redirects to the same path on the apex domain. Update any Google callback and first-party apps with the final issuer. Do this before people sign in. [Render custom domains](https://render.com/docs/custom-domains)
3. Activate your Stripe account and complete its business and payout settings. From each sandbox product use **Copy to live mode**, or create matching live recurring products and prices in the Dashboard. Copy each **live price ID** from the live catalog. The setup script only creates sandbox prices. [Stripe catalog management](https://docs.stripe.com/products-prices/manage-prices) · [Going live](https://docs.stripe.com/get-started/checklist/go-live)
4. Configure the **live** Customer Portal, cancellation behavior, failed-payment retries and invoice settings. Set exhausted retries to cancel the subscription or mark it unpaid so Stripe reports a terminal status. If collecting tax through Stripe, configure registrations, product tax codes and pricing behavior first, then set `STRIPE_TAX=true` in the production Blueprint. [Stripe Tax and Checkout](https://docs.stripe.com/tax/checkout)
5. Repeat step 5 in Stripe **live mode**, using the production domain. Enter its signing secret, the live Stripe secret key and matching live price IDs into production. Save and redeploy the web service and cron. The sandbox remains available for future test purchases.
6. Check sign-in, company details, reviewed legal pages, published prices and the Coach Database destination. Open Checkout from the production pricing page and confirm its name, price, interval and currency before exiting. Test cards belong in the sandbox. Once sales begin, check the first real customer's subscription, webhook delivery and entitlement in Admin.

## Run the local checks

From the project folder, run the commands below. The test suite starts its own temporary PostgreSQL database, website and Training stub. It leaves your local demo records separate. Python 3 with the venv module is needed for the Python SDK test. The npm test command installs its dependencies into the project's ignored `.local/python` environment on first use.

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

For optional browser smoke testing on a machine with working Chromium, start the local demo in another terminal and run `CHROMIUM_PATH="/path/to/chromium" node scripts/browser-smoke.mjs`. It uses the seeded athlete account and exercises a simulated Coach purchase and cancellation.
