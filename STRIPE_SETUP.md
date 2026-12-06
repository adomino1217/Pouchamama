# Card payments with Stripe

The cart page now offers two ways to order:

1. **Pay by card (USD)** through Stripe's hosted checkout. The customer picks
   **Pickup in Huaraz** (free) or **Ship within the US** (flat rate, with address
   collection and optional US sales tax).
2. **Order via WhatsApp**: pickup in Huaraz, paid in person or with Yape (unchanged flow).

Prices come from `lib/products.ts` on the server, including snack sizes (e.g. `8-20g`),
so changing a price there updates checkout too. Nothing needs to be set up in Stripe's
product catalog.

## Files

| File | Purpose |
|---|---|
| `app/cart/page.tsx` | Adds the pickup/ship choice and "Pay by card" button; WhatsApp now mentions Yape |
| `app/api/checkout/route.ts` | Builds the Stripe Checkout Session from the cart |
| `app/api/webhooks/stripe/route.ts` | Receives signed "order paid" events from Stripe |
| `app/checkout/success/*` | Thank-you page; empties the cart after payment |
| `lib/checkout-config.ts` | **US shipping price** and labels (edit here) |
| `lib/stripe.ts` | Stripe client (server only) |

## Vercel environment variables

Project → Settings → Environment Variables:

| Name | Preview | Production |
|---|---|---|
| `STRIPE_SECRET_KEY` | `sk_test_…` | live key (`rk_live_…` restricted key preferred) |
| `STRIPE_WEBHOOK_SECRET` | test endpoint's `whsec_…` | live endpoint's `whsec_…` |
| `STRIPE_TAX_ENABLED` | `true` after Tax setup | `true` after Tax setup |
| `NEXT_PUBLIC_SITE_URL` | (leave empty) | `https://pouchamama.com` |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `INVENTORY_SHEET_ID` | see INVENTORY_SETUP.md | same |

Never commit keys to the repo.

## Webhook

Stripe Dashboard → Developers → Webhooks → Add endpoint
- URL: `https://pouchamama.com/api/webhooks/stripe`
- Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
  `checkout.session.async_payment_failed`

Also turn on email alerts for each payment: Dashboard → Settings → Notifications.

## Stripe Tax (US-shipped orders only)

1. Dashboard → Tax → Settings: set the head office address and a preset tax code
   (candidates: `txcd_40040000` Food for Non-Immediate Consumption; `txcd_40070005`
   Snack Foods; confirm with your accountant).
2. Add registrations only for states where you must collect. Until then no tax is
   collected; Stripe flags states as you approach their thresholds (Tax → Locations).
3. Set `STRIPE_TAX_ENABLED=true`.

## Test

Card `4242 4242 4242 4242`, any future date, any CVC. Declined: `4000 0000 0000 0002`.
