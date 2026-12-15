import { products } from "@/lib/products"
import type { Fulfillment } from "@/lib/checkout-config"
import { appendRows, batchUpdateValues, getValues, sheetsConfigured, type Cell } from "@/lib/google-sheets"

// Availability and stock live in the "Pouchamama Inventory" Google Sheet
// (see INVENTORY_SETUP.md). The site reads and updates it with the Google
// Sheets API through a service account.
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

const INVENTORY_TAB = "Inventory"
const LOG_TAB = "Order log"
const CACHE_MS = 30_000

export const locationFor = (f: Fulfillment): Location => (f === "ship" ? "us" : "peru")

/** Cart IDs look like "2" or "8-20g". The meal planner can add a sized product without a size;
 *  that is the default (full-price) size, so map it to that size's ID. */
export function canonicalId(id: string): string {
  if (id.includes("-")) return id
  const product = products.find((p) => p.id === id)
  const size = product?.sizes?.find((s) => s.price === product.price) ?? product?.sizes?.at(-1)
  return size ? `${id}-${size.weight}` : id
}

const yes = (v: Cell) => v === true || /^(true|yes|sí|si|y|1|x)$/i.test(String(v ?? "").trim())
const num = (v: Cell) => (v === "" || v === null || v === undefined ? null : Number(v))

type Columns = { id: number; product: number; usAvail: number; usStock: number; peruAvail: number; peruStock: number }

function columns(header: Cell[]): Columns {
  const h = header.map((c) => String(c ?? "").trim().toLowerCase())
  const cols = {
    id: h.indexOf("id"),
    product: h.indexOf("product"),
    usAvail: h.indexOf("us available"),
    usStock: h.indexOf("us stock"),
    peruAvail: h.indexOf("peru available"),
    peruStock: h.indexOf("peru stock"),
  }
  if (Object.values(cols).some((i) => i < 0)) throw new Error(`Inventory sheet headers changed: ${h.join(", ")}`)
  return cols
}

function parse(values: Cell[][]): { cols: Columns; rows: { row: number; data: InventoryRow; raw: Cell[] }[] } {
  const cols = columns(values[0] ?? [])
  const rows = values
    .slice(1)
    .map((r, i) => ({ r, row: i + 2 }))
    .filter(({ r }) => String(r[cols.id] ?? "").trim() !== "")
    .map(({ r, row }) => ({
      row,
      raw: r,
      data: {
        id: String(r[cols.id]).trim(),
        us: { available: yes(r[cols.usAvail]), stock: num(r[cols.usStock]) },
        peru: { available: yes(r[cols.peruAvail]), stock: num(r[cols.peruStock]) },
      },
    }))
  return { cols, rows }
}

let cache: { at: number; inv: Inventory } | null = null

/** Why the last read worked or not, for the /api/availability status line. */
export let inventoryStatus: { ok: boolean; detail: string } = { ok: false, detail: "not read yet" }

export async function getInventory(): Promise<Inventory | null> {
  if (!sheetsConfigured()) {
    const missing = ["GOOGLE_SERVICE_ACCOUNT_EMAIL", "GOOGLE_PRIVATE_KEY", "INVENTORY_SHEET_ID"].filter(
      (k) => !process.env[k],
    )
    inventoryStatus = { ok: false, detail: `not configured: missing ${missing.join(", ")}` }
    return null
  }
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.inv
  try {
    const { rows } = parse(await getValues(`${INVENTORY_TAB}!A1:Z500`))
    const inv: Inventory = new Map(rows.map(({ data }) => [data.id, data]))
    cache = { at: Date.now(), inv }
    inventoryStatus = { ok: true, detail: `read ${inv.size} rows` }
    return inv
  } catch (err) {
    console.error("Inventory sheet unavailable", err)
    const msg = err instanceof Error ? err.message : String(err)
    const who = (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? "").trim()
    inventoryStatus = {
      ok: false,
      detail: `${msg.replace(/-----BEGIN[\s\S]*?-----END[^-]*-----/g, "[key]").slice(0, 300)} (email setting: "${who}")`,
    }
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

const colLetter = (i: number) => {
  let s = ""
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

/** Subtract sold units in the sheet and log them (called from the Stripe webhook). */
export async function decrementStock(
  orderId: string,
  location: Location,
  items: { id: string; quantity: number; name?: string }[],
): Promise<void> {
  if (!sheetsConfigured() || items.length === 0) return

  // Stripe can send the same order more than once: skip orders already logged.
  const logged = await getValues(`${LOG_TAB}!B:B`)
  if (logged.some((r) => r[0] === orderId)) return

  const { cols, rows } = parse(await getValues(`${INVENTORY_TAB}!A1:Z500`))
  const stockCol = location === "us" ? cols.usStock : cols.peruStock
  const when = new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC"
  const updates: { range: string; values: Cell[][] }[] = []
  const log: Cell[][] = []

  for (const item of items) {
    const id = canonicalId(item.id)
    const match = rows.find((r) => r.data.id === id)
    let after: Cell = "not in sheet"
    if (match) {
      const current = match.data[location].stock
      if (current === null) {
        after = "not counted"
      } else {
        after = current - item.quantity
        match.data[location].stock = after // in case the same item appears twice
        updates.push({ range: `${INVENTORY_TAB}!${colLetter(stockCol)}${match.row}`, values: [[after]] })
      }
    }
    log.push([
      when,
      orderId,
      location === "us" ? "US" : "Peru",
      id,
      String(match?.raw[cols.product] ?? item.name ?? ""),
      item.quantity,
      after,
    ])
  }

  await batchUpdateValues(updates)
  await appendRows(`${LOG_TAB}!A:G`, log)
  cache = null
}
