import { NextResponse } from "next/server"
import { canonicalId, getInventory, inventoryStatus, maxOrderable } from "@/lib/inventory"

export const runtime = "nodejs"

// GET /api/availability?ids=2,8-20g
// → { items: { "2": { us: 12, peru: null }, ... } }  (null = no limit, 0 = unavailable)
export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get("ids") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^[0-9]{1,4}(-[0-9]{1,4}g)?$/.test(s))
    .slice(0, 100)

  const inv = await getInventory()
  const items: Record<string, { us: number | null; peru: number | null }> = {}
  for (const id of ids) {
    const us = maxOrderable(inv, canonicalId(id), "us")
    const peru = maxOrderable(inv, canonicalId(id), "peru")
    items[id] = { us: Number.isFinite(us) ? us : null, peru: Number.isFinite(peru) ? peru : null }
  }
  return NextResponse.json(
    { items, sheet: inventoryStatus },
    { headers: { "Cache-Control": "no-store" } },
  )
}
