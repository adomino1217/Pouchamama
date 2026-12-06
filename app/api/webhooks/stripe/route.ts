import { NextResponse } from "next/server"
import type Stripe from "stripe"
import { getStripe } from "@/lib/stripe"
import { decrementStock, locationFor } from "@/lib/inventory"

export const runtime = "nodejs"

// Stripe calls this after a payment. It's the reliable "order paid" signal,
// because customers don't always reach the success page.
// Dashboard → Developers → Webhooks → endpoint https://pouchamama.com/api/webhooks/stripe
// Copy the signing secret into STRIPE_WEBHOOK_SECRET.
export async function POST(req: Request) {
  const signature = req.headers.get("stripe-signature")
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!signature || !secret) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 })
  }

  const stripe = getStripe()
  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(await req.text(), signature, secret)
  } catch (err) {
    console.error("Webhook signature check failed", err)
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 })
  }

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object as Stripe.Checkout.Session
      if (session.payment_status !== "unpaid") await recordPaidOrder(session.id)
      break
    }
    case "checkout.session.async_payment_failed": {
      const session = event.data.object as Stripe.Checkout.Session
      console.warn("Payment failed for checkout session", session.id)
      break
    }
  }

  return NextResponse.json({ received: true })
}

async function recordPaidOrder(sessionId: string) {
  // Stripe can send the same event twice, so keep anything added here safe to repeat.
  const session = await getStripe().checkout.sessions.retrieve(sessionId, {
    expand: ["line_items.data.price.product"],
  })

  // Subtract sold units from the right location in the inventory sheet.
  // If this throws, Stripe retries the webhook later; the sheet skips orders
  // it has already logged, so stock is never subtracted twice.
  const fulfillment = session.metadata?.fulfillment === "ship" ? "ship" : "pickup"
  const sold = (session.line_items?.data ?? [])
    .map((li) => {
      const product = li.price?.product as Stripe.Product | undefined
      return { id: product?.metadata?.site_id ?? "", quantity: li.quantity ?? 0, name: li.description ?? "" }
    })
    .filter((i) => i.id)
  await decrementStock(session.id, locationFor(fulfillment), sold)

  console.log(
    JSON.stringify({
      order: session.id,
      fulfillment: session.metadata?.fulfillment,
      total_usd: (session.amount_total ?? 0) / 100,
      name: session.customer_details?.name,
      email: session.customer_details?.email,
      phone: session.customer_details?.phone,
      ship_to: session.collected_information?.shipping_details?.address ?? null,
      items: session.line_items?.data.map((li) => `${li.quantity} × ${li.description}`),
    }),
  )

  // Next step if wanted: email or WhatsApp the team about the new order.
  // Meanwhile, Stripe can email you on every successful payment:
  // Dashboard → Settings → Notifications → "Successful payments".
}
