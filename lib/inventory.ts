import { products } from "@/lib/products"
import type { Fulfillment } from "@/lib/checkout-config"

// Availability and stock live in a Google Sheet (see INVENTORY_SETUP.md),
// read through a small Apps Script web app:
//   INVENTORY_URL   = the web app URL
//   INVENTORY_TOKEN = the shared password set in the script's properties
//
// Rules:
//  - "Available" unchecked → can't be ordered for that location.
//  - Stock blank → not counted (available as long as the box is checked).
//  - Stock a number → can't order more than that many.
//  - Item missing from the sheet, or sheet unreachable → treated as available,
//    so a sheet problem never blocks all sales (you confirm orders anyway).

export type Location = "us" | "peru"
type Slot = { available: boolean; stock: number | null }
export type InventoryRow = { id: string; us: Slot; peru: Slot }
export type Inventory = Map<string, InventoryRow>

export const locationFor = (f: Fulfillment): Location => (f === "ship" ? "us" : "peru")

/** Cart IDs look like "2" or "8-20g". The meal planner can add a sized product without a size;
 *  that is the default (full-price) size, so map it to that size's ID. */
export function canonicalId(id: string): string {
  if (id.includes("-")) return id
  const product = products.find((p) => p.id === id)
  const size = product?.sizes?.find((s) => s.price === product.price) ?? product?.sizes?.at(-1)
  return size ? `${id}-${size.weight}` : id
}

export async function getInventory(): Promise<Inventory | null> {
  const url = process.env.INVENTORY_URL
  const token = process.env.INVENTORY_TOKEN
  if (!url || !token) return null
  try {
    const res = await fetch(`${url}?token=${encodeURIComponent(token)}`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(8000),
    })
    const data = await res.json()
    if (!Array.isArray(data?.items)) throw new Error(data?.error ?? "Bad inventory response")
    return new Map((data.items as InventoryRow[]).map((r) => [r.id, r]))
  } catch (err) {
    console.error("Inventory sheet unavailable", err)
    return null
  }
}

/** How many of this item can be ordered for a location (Infinity = no limit). */
export function maxOrderable(inv: Inventory | null, id: string, location: Location): number {
  const row = inv?.get(canonicalId(id))
  if (!row) return Infinity
  const slot = row[location]
  if (!slot.available) return 0
  return slot.stock === null ? Infinity : Math.max(0, slot.stock)
}

/** Subtract sold units in the sheet (called from the Stripe webhook). */
export async function decrementStock(
  orderId: string,
  location: Location,
  items: { id: string; quantity: number; name?: string }[],
): Promise<void> {
  const url = process.env.INVENTORY_URL
  const token = process.env.INVENTORY_TOKEN
  if (!url || !token || items.length === 0) return
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain" }, // Apps Script reads e.postData.contents
    body: JSON.stringify({
      token,
      action: "decrement",
      orderId,
      location,
      items: items.map((i) => ({ ...i, id: canonicalId(i.id) })),
    }),
    signal: AbortSignal.timeout(20000),
  })
  const data = await res.json().catch(() => null)
  if (!data?.ok) throw new Error(`Inventory update failed: ${JSON.stringify(data)}`)
}
