import Link from "next/link"
import { getStripe } from "@/lib/stripe"
import { ClearCartOnMount } from "./clear-cart"

export const dynamic = "force-dynamic"

export default async function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string }>
}) {
  const { session_id } = await searchParams

  let paid = false
  let email: string | null | undefined
  let fulfillment: string | undefined
  if (session_id?.startsWith("cs_")) {
    try {
      const session = await getStripe().checkout.sessions.retrieve(session_id)
      paid = session.payment_status !== "unpaid"
      email = session.customer_details?.email
      fulfillment = session.metadata?.fulfillment
    } catch {
      // Unknown session: show the generic message.
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 text-center" style={{ backgroundColor: "#f5f0e8" }}>
      {paid && <ClearCartOnMount />}
      <h1 className="font-display font-bold text-2xl md:text-3xl mb-3" style={{ color: "#0d3320" }}>
        {paid ? "¡Gracias! Your order is paid." : "Thanks for your order!"}
      </h1>
      <p className="text-muted-foreground max-w-md mb-2">
        {email ? `A receipt is on its way to ${email}.` : "You'll receive an email receipt shortly."}
      </p>
      <p className="text-muted-foreground max-w-md mb-8">
        {fulfillment === "ship"
          ? "We'll email you when your order ships."
          : "We'll message you on WhatsApp to arrange pickup in Huaraz."}
      </p>
      <Link
        href="/shop"
        className="font-display font-bold px-10 py-3 rounded-full"
        style={{ backgroundColor: "#0d3320", color: "#F7F2E4" }}
      >
        Back to the Shop
      </Link>
    </div>
  )
}
