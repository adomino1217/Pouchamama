import Stripe from "stripe"

// Server-only Stripe client. The secret key lives in Vercel's environment
// variables (STRIPE_SECRET_KEY), never in the code.
let client: Stripe | null = null

export function getStripe(): Stripe {
  if (!client) {
    const key = process.env.STRIPE_SECRET_KEY
    if (!key) throw new Error("STRIPE_SECRET_KEY is not set")
    client = new Stripe(key, { appInfo: { name: "pouchamama.com" } })
  }
  return client
}
