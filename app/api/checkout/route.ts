import { NextResponse } from "next/server"
import type Stripe from "stripe"
import { getStripe } from "@/lib/stripe"
import { products } from "@/lib/products"
import { MAX_QTY_PER_ITEM, PICKUP, US_SHIPPING, type Fulfillment } from "@/lib/checkout-config"
import { getInventory, locationFor, maxOrderable } from "@/lib/inventory"

export const runtime = "nodejs"

// POST /api/checkout
// body: { items: [{ id: "2", quantity: 1 }, { id: "8-20g", quantity: 2 }], fulfillment: "pickup" | "ship" }
// Returns { url } for the Stripe-hosted checkout page.
//
// Prices always come from lib/products.ts on the server, never from the
// browser, so the cart can't change what a customer is charged.
export async function POST(req: Request) {
  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 })
  }

  const fulfillment: Fulfillment = body?.fulfillment === "ship" ? "ship" : "pickup"
  const items = body?.items
  if (!Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ error: "Your cart is empty" }, { status: 400 })
  }

  // Merge duplicates and look each cart line up in the product list.
  const qtyById = new Map<string, number>()
  for (const item of items) {
    const id = String(item?.id ?? "")
    const qty = Math.floor(Number(item?.quantity))
    if (!/^[0-9]{1,4}(-[0-9]{1,4}g)?$/.test(id) || !(qty >= 1)) {
      return NextResponse.json({ error: "Invalid cart item" }, { status: 400 })
    }
    qtyById.set(id, Math.min((qtyById.get(id) ?? 0) + qty, MAX_QTY_PER_ITEM))
  }

  // Check availability/stock for where the order will be fulfilled.
  const location = locationFor(fulfillment)
  const inventory = await getInventory()
  const unavailable: string[] = []
  for (const [id, quantity] of qtyById) {
    const max = maxOrderable(inventory, id, location)
    if (quantity > max) {
      const [productId, weight] = id.split("-")
      const name = products.find((p) => p.id === productId)?.name ?? id
      unavailable.push(`${name}${weight ? ` (${weight})` : ""}${max > 0 ? ` — only ${max} left` : ""}`)
    }
  }
  if (unavailable.length) {
    const where = location === "us" ? "for US shipping" : "for pickup in Huaraz"
    return NextResponse.json(
      { error: `Not available ${where}: ${unavailable.join(", ")}`, unavailable },
      { status: 409 },
    )
  }

  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = []
  for (const [id, quantity] of qtyById) {
    const [productId, weight] = id.split("-")
    const product = products.find((p) => p.id === productId)
    const size = weight ? product?.sizes?.find((s) => s.weight === weight) : undefined
    if (!product || (weight && !size)) {
      return NextResponse.json({ error: "An item in your cart is no longer available" }, { status: 400 })
    }
    const unitPrice = size ? size.price : product.price
    lineItems.push({
      quantity,
      price_data: {
        currency: "usd",
        unit_amount: Math.round(unitPrice * 100),
        product_data: {
          name: size ? `${product.name} (${size.weight})` : product.name,
          metadata: { site_id: id },
        },
      },
    })
  }

  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(req.url).origin
  const spanish = body?.language === "es"

  const params: Stripe.Checkout.SessionCreateParams = {
    mode: "payment",
    line_items: lineItems,
    // No payment_method_types: Stripe picks cards, Apple Pay, Google Pay,
    // Link etc. from your Dashboard settings.
    phone_number_collection: { enabled: true },
    allow_promotion_codes: true,
    // Charge online orders in USD only (no automatic conversion to soles etc.).
    adaptive_pricing: { enabled: false },
    locale: spanish ? "es" : "auto",
    metadata: { fulfillment },
    payment_intent_data: { metadata: { fulfillment } },
    success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/cart`,
  }

  // Product subtotal in cents, for the free-shipping threshold.
  const subtotalCents = lineItems.reduce(
    (sum, li) => sum + (li.price_data?.unit_amount ?? 0) * (li.quantity ?? 0),
    0,
  )
  const freeShipping = subtotalCents >= US_SHIPPING.freeOverCents

  if (fulfillment === "ship") {
    params.shipping_address_collection = { allowed_countries: ["US"] }
    params.shipping_options = [
      {
        shipping_rate_data: {
          type: "fixed_amount",
          display_name: freeShipping
            ? spanish
              ? "Envío gratis en EE. UU."
              : "Free US shipping"
            : spanish
              ? US_SHIPPING.labelEs
              : US_SHIPPING.label,
          fixed_amount: { amount: freeShipping ? 0 : US_SHIPPING.amountCents, currency: "usd" },
          delivery_estimate: {
            minimum: { unit: "business_day", value: US_SHIPPING.minDays },
            maximum: { unit: "business_day", value: US_SHIPPING.maxDays },
          },
        },
      },
    ]
    // US sales tax via Stripe Tax. Turn on with STRIPE_TAX_ENABLED=true once
    // the head office address is set in Dashboard → Tax → Settings.
    if (process.env.STRIPE_TAX_ENABLED === "true") {
      params.automatic_tax = { enabled: true }
    }
  } else {
    params.custom_text = {
      submit: {
        message: spanish
          ? `${PICKUP.labelEs}. Te escribiremos por WhatsApp para coordinar.`
          : `${PICKUP.label}. We'll message you on WhatsApp to arrange pickup.`,
      },
    }
  }

  try {
    const session = await getStripe().checkout.sessions.create(params)
    return NextResponse.json({ url: session.url })
  } catch (err) {
    console.error("Stripe checkout error", err)
    return NextResponse.json({ error: "Could not start checkout. Please try again." }, { status: 500 })
  }
}
