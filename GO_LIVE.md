# Switch The Garage to live payments

Complete these steps before inviting customers to subscribe.

1. **Review the pages customers will read.** Open Terms, Privacy and Refunds from the footer. Have the owner and legal reviewer approve the business details, contact address, intake data use, cancellation terms and refund policy. Publish the approved text before opening sales.
2. **Check the purchase and refund in the Stripe sandbox.** Buy a monthly plan on staging with a Stripe test card. Check the subscription in Admin. In the sandbox, open the payment and choose **Refund**. Confirm the refund, then cancel the test subscription and check its status in Admin. Stripe requires practice transactions to use its sandbox. [Stripe testing guide](https://docs.stripe.com/testing)
3. **Activate the Stripe account.** Open Stripe Dashboard and complete the activation form. Enter the business details, representative or owner information and payout bank account. Supply the ID Stripe requests. Confirm the account can accept payments. In live mode, set up the customer portal, cancellation options and failed-payment reminders. Set the final retry to cancel the subscription or mark it unpaid. [Stripe launch checklist](https://docs.stripe.com/get-started/checklist/go-live)
4. **Prepare the production site.** Use a production Render web service and reconciliation job with their own database. If you reuse the staging Blueprint with the same service names, create the production services in a separate Render workspace. Staging contains test customer and subscription IDs. Keep staging available for future tests. Complete steps 1–6 of the domain checklist to connect the production domain and verify the sending address. [Domain move checklist](DOMAIN_MOVE.md)
5. **Create the live monthly prices.** In Stripe live mode, open API keys and copy the live secret key to your password manager. In Terminal, open the project folder with its dependencies installed. Run the command below, paste the key at the prompt and press Return. The prompt hides the key. Save the five lines beginning with `STRIPE_PRICE_` for the next steps. Compare each product's monthly price with the Pricing page.

   ```sh
   bash -c 'read -rsp "Stripe live secret key: " STRIPE_SECRET_KEY && echo && export STRIPE_SECRET_KEY && npm run stripe-setup -- --live'
   ```

6. **Connect Stripe to the live site.** In live mode, open **Workbench → Webhooks → Create an event destination**. Select events from your account, **Snapshot** payloads and a **Webhook endpoint**. Enter `https://garagetraining.net/api/stripe/webhook`. Select these seven events. Save the destination, reveal its signing secret and keep it in your password manager. [Stripe webhooks](https://docs.stripe.com/webhooks)

   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.paid`
   - `invoice.payment_failed`
   - `charge.refunded`

7. **Update the production settings together.** In the Render web service, open **Environment**. Set `STRIPE_SECRET_KEY` to the live secret key, all five `STRIPE_PRICE_…_MONTH` settings to the matching live price IDs and `STRIPE_WEBHOOK_SECRET` to the live destination's signing secret. Set `STAGING_MODE=false` and set both `APP_URL` and `AUTH_URL` to `https://garagetraining.net`. If using Stripe Tax, complete the tax registrations and product tax settings before enabling `STRIPE_TAX`. Save and deploy the production settings. Confirm the reconciliation job uses the same production database, keys and price IDs. Check the deployment log for a successful database migration and catalog seed (`npm run db:deploy`). Run that command in the production service shell if the settings update skipped the seed.
8. **Check sign-in and service health.** Open `https://garagetraining.net/api/health`. Both values should be true. Sign in as the admin, choose **Send test email**, and open the message in your inbox. Verify its From address. Open Checkout from Pricing and confirm the product, currency, amount and monthly interval.
9. **Verify the first real purchase and refund.** For the first genuine customer purchase, match the payment and subscription in live Stripe with the product in Admin. In the webhook destination, confirm successful delivery. When a real refund is due, open the payment in Stripe, select **Refund**, enter the approved amount and submit once. Check the refund status in Stripe and the matching `charge.refunded` event ID in the Admin webhook log. If renewals should end, cancel the subscription separately and verify the agreed end date in Admin. [Stripe refund instructions](https://docs.stripe.com/refunds)
