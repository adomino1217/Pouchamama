// Checkout settings you may want to change. Amounts are in US cents.

export type Fulfillment = "pickup" | "ship"

export const PICKUP = {
  label: "Pickup in Huaraz, Peru",
  labelEs: "Recojo en Huaraz",
}

export const US_SHIPPING = {
  label: "Shipping within the US",
  labelEs: "Envío dentro de EE. UU.",
  // Flat US shipping price (cents). 1000 = $10.00
  amountCents: 1000,
  // Orders with a product subtotal at or above this ship free (cents). 5000 = $50.00
  freeOverCents: 5000,
  // Delivery estimate shown at checkout, in business days.
  minDays: 3,
  maxDays: 7,
}

export const MAX_QTY_PER_ITEM = 50
