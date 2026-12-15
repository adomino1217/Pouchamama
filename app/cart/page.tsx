"use client"

import Image from "next/image"
import Link from "next/link"
import { useEffect, useState } from "react"
import { Trash2, Plus, Minus, ShoppingBag, ArrowLeft, CreditCard, MessageCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useCart } from "@/lib/cart-context"
import { useLanguage } from "@/lib/language-context"
import { toPEN } from "@/lib/products"
import { US_SHIPPING, type Fulfillment } from "@/lib/checkout-config"

const WHATSAPP_NUMBER = "12035367236"

export default function CartPage() {
  const { items, removeItem, updateQuantity, clearCart, totalItems, totalPrice, totalPricePEN } = useCart()
  const { language } = useLanguage()
  const showPEN = language === "es"
  const [fulfillment, setFulfillment] = useState<Fulfillment>("pickup")
  const [waOption, setWaOption] = useState<"pickup" | "peru">("pickup")
  const [cardLoading, setCardLoading] = useState(false)
  const [cardError, setCardError] = useState<string | null>(null)

  // Availability per location from the inventory sheet (null = no limit).
  const [availability, setAvailability] = useState<Record<string, { us: number | null; peru: number | null }>>({})
  const idsKey = items.map((i) => i.id).sort().join(",")
  useEffect(() => {
    if (!idsKey) return
    fetch(`/api/availability?ids=${encodeURIComponent(idsKey)}`)
      .then((r) => r.json())
      .then((d) => setAvailability(d.items ?? {}))
      .catch(() => {})
  }, [idsKey])

  const limitFor = (id: string, loc: "us" | "peru") => {
    const v = availability[id]?.[loc]
    return v === undefined || v === null ? Infinity : v
  }
  const problemsFor = (loc: "us" | "peru") => items.filter((i) => i.quantity > limitFor(i.id, loc))
  const cardLocation = fulfillment === "ship" ? "us" : "peru"
  const cardProblems = problemsFor(cardLocation)
  const peruProblems = problemsFor("peru")
  const itemNote = (id: string, qty: number) => {
    const notes: string[] = []
    for (const loc of ["peru", "us"] as const) {
      const max = limitFor(id, loc)
      if (qty <= max) continue
      const where = loc === "us" ? (showPEN ? "envío en EE. UU." : "US shipping") : showPEN ? "pedidos en Perú" : "orders in Peru"
      notes.push(
        max === 0
          ? showPEN ? `No disponible para ${where}` : `Not available for ${where}`
          : showPEN ? `Solo ${max} para ${where}` : `Only ${max} left for ${where}`,
      )
    }
    return notes.join(" · ")
  }

  const handleCardCheckout = async () => {
    setCardLoading(true)
    setCardError(null)
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fulfillment,
          language,
          items: items.map((i) => ({ id: i.id, quantity: i.quantity })),
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.url) throw new Error(data.error ?? "Checkout failed")
      window.location.href = data.url
    } catch (e) {
      setCardError(e instanceof Error ? e.message : "Checkout failed")
      setCardLoading(false)
    }
  }

  const handleWhatsAppCheckout = () => {
    const lines = items.map(
      (item) => `• ${item.name} x${item.quantity} — ${showPEN ? toPEN(item.pricePEN * item.quantity) : `$${(item.price * item.quantity).toFixed(2)}`}`
    )
    const total = showPEN ? toPEN(totalPricePEN) : `$${totalPrice.toFixed(2)}`
    const intro =
      waOption === "peru"
        ? showPEN
          ? "¡Hola! Quisiera hacer un pedido con envío dentro del Perú (pago con Yape). Mi dirección de envío es:"
          : "Hi! I'd like to place an order shipped within Peru (I'll pay with Yape). My shipping address is:"
        : showPEN
          ? "¡Hola! Quisiera hacer un pedido para recoger en Huaraz (pago al recoger o con Yape):"
          : "Hi! I'd like to place an order for pickup in Huaraz (I'll pay in person or with Yape):"
    const message = [
      intro,
      ...(waOption === "peru" ? ["", showPEN ? "[escribe tu dirección aquí]" : "[write your address here]"] : []),
      "",
      ...lines,
      "",
      `Total: ${total}`,
    ].join("\n")

    window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`, "_blank")
  }

  if (items.length === 0) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 text-center" style={{ backgroundColor: "#f5f0e8" }}>
        <ShoppingBag className="w-16 h-16 mb-6 opacity-30" style={{ color: "#0d3320" }} />
        <h1 className="font-display font-bold text-2xl md:text-3xl mb-3" style={{ color: "#0d3320" }}>
          Your cart is empty
        </h1>
        <p className="text-muted-foreground mb-8">Add some meals or snacks from the shop.</p>
        <Button asChild size="lg" className="font-display font-bold px-10 rounded-full"
          style={{ backgroundColor: "#0d3320", color: "#F7F2E4" }}>
          <Link href="/shop">Browse the Shop</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="min-h-screen px-4 py-12" style={{ backgroundColor: "#f5f0e8" }}>
      <div className="max-w-3xl mx-auto">

        {/* Header */}
        <div className="flex items-center gap-4 mb-10">
          <Link href="/shop" className="opacity-50 hover:opacity-100 transition-opacity">
            <ArrowLeft className="w-5 h-5" style={{ color: "#0d3320" }} />
          </Link>
          <h1 className="font-display font-bold text-2xl md:text-3xl" style={{ color: "#0d3320" }}>
            Your Cart
            <span className="ml-3 text-base font-semibold opacity-50">({totalItems} {totalItems === 1 ? "item" : "items"})</span>
          </h1>
        </div>

        {/* Cart Items */}
        <div className="space-y-4 mb-10">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-4 rounded-2xl p-4"
              style={{ backgroundColor: "#fff", border: "1px solid rgba(13,51,32,0.1)" }}
            >
              {/* Photo */}
              <div className="relative w-20 h-20 rounded-xl overflow-hidden flex-shrink-0">
                <Image
                  src={item.image}
                  alt={item.name}
                  fill
                  sizes="80px"
                  className="object-cover"
                />
              </div>

              {/* Name + price */}
              <div className="flex-1 min-w-0">
                <p className="font-display font-bold text-base leading-tight truncate" style={{ color: "#0d3320" }}>
                  {item.name}
                </p>
                <p className="font-display text-sm mt-1 opacity-60" style={{ color: "#0d3320" }}>
                  {showPEN ? toPEN(item.pricePEN) : `$${item.price.toFixed(2)}`} each
                </p>
                {itemNote(item.id, item.quantity) && (
                  <p className="font-display text-xs mt-1" style={{ color: "#C13B0A" }}>
                    {itemNote(item.id, item.quantity)}
                  </p>
                )}
              </div>

              {/* Quantity stepper */}
              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  onClick={() => updateQuantity(item.id, item.quantity - 1)}
                  className="w-8 h-8 rounded-full flex items-center justify-center transition-opacity hover:opacity-70"
                  style={{ backgroundColor: "rgba(13,51,32,0.1)" }}
                >
                  <Minus className="w-3 h-3" style={{ color: "#0d3320" }} />
                </button>
                <span className="font-display font-bold w-6 text-center" style={{ color: "#0d3320" }}>
                  {item.quantity}
                </span>
                <button
                  onClick={() => updateQuantity(item.id, item.quantity + 1)}
                  className="w-8 h-8 rounded-full flex items-center justify-center transition-opacity hover:opacity-70"
                  style={{ backgroundColor: "rgba(13,51,32,0.1)" }}
                >
                  <Plus className="w-3 h-3" style={{ color: "#0d3320" }} />
                </button>
              </div>

              {/* Line total */}
              <div className="text-right flex-shrink-0 w-20">
                <p className="font-display font-bold" style={{ color: "#0d3320" }}>
                  {showPEN
                    ? toPEN(item.pricePEN * item.quantity)
                    : `$${(item.price * item.quantity).toFixed(2)}`}
                </p>
              </div>

              {/* Remove */}
              <button
                onClick={() => removeItem(item.id)}
                className="ml-1 opacity-30 hover:opacity-70 transition-opacity flex-shrink-0"
              >
                <Trash2 className="w-4 h-4" style={{ color: "#C13B0A" }} />
              </button>
            </div>
          ))}
        </div>

        {/* Summary */}
        <div className="rounded-2xl p-6" style={{ backgroundColor: "#0d3320" }}>
          <div className="flex justify-between items-center mb-2">
            <span className="font-display text-sm opacity-60" style={{ color: "#F7F2E4" }}>Subtotal</span>
            <span className="font-display font-bold text-lg" style={{ color: "#F7F2E4" }}>
              {showPEN ? toPEN(totalPricePEN) : `$${totalPrice.toFixed(2)}`}
            </span>
          </div>
          {/* Pay online by card (USD) */}
          <div className="mt-6 rounded-xl p-4" style={{ backgroundColor: "rgba(247,242,228,0.08)" }}>
            <p className="font-display font-bold text-sm mb-3" style={{ color: "#F7F2E4" }}>
              {showPEN ? "Pagar ahora con tarjeta" : "Pay now by card"}
            </p>
            <div className="grid grid-cols-2 gap-2 mb-3" role="radiogroup">
              {([
                ["pickup", showPEN ? "Recojo en Huaraz" : "Pickup in Huaraz", showPEN ? "Gratis" : "Free"],
                [
                  "ship",
                  showPEN ? "Envío en EE. UU." : "Ship within the US",
                  totalPrice * 100 >= US_SHIPPING.freeOverCents
                    ? showPEN ? "Gratis (pedido de $50+)" : "Free (order $50+)"
                    : showPEN
                      ? `+$${(US_SHIPPING.amountCents / 100).toFixed(2)} · gratis desde $${US_SHIPPING.freeOverCents / 100}`
                      : `+$${(US_SHIPPING.amountCents / 100).toFixed(2)} · free on orders $${US_SHIPPING.freeOverCents / 100}+`,
                ],
              ] as const).map(([value, label, note]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={fulfillment === value}
                  onClick={() => setFulfillment(value)}
                  className="rounded-lg px-3 py-2 text-left transition-colors"
                  style={{
                    border: `1.5px solid ${fulfillment === value ? "#f5c200" : "rgba(247,242,228,0.25)"}`,
                    color: "#F7F2E4",
                  }}
                >
                  <span className="block font-display font-bold text-sm">{label}</span>
                  <span className="block text-xs opacity-60">{note}</span>
                </button>
              ))}
            </div>
            <Button
              size="lg"
              className="w-full font-display font-bold text-base rounded-full"
              style={{ backgroundColor: "#f5c200", color: "#0d3320" }}
              onClick={handleCardCheckout}
              disabled={cardLoading || cardProblems.length > 0}
            >
              <CreditCard className="w-4 h-4 mr-2" />
              {cardLoading ? (showPEN ? "Redirigiendo…" : "Redirecting…") : showPEN ? "Pagar con tarjeta" : "Pay by card"}
            </Button>
            <p className="text-xs mt-2 opacity-50 font-display" style={{ color: "#F7F2E4" }}>
              {showPEN
                ? `Se cobra en dólares (total $${totalPrice.toFixed(2)}${fulfillment === "ship" ? " + envío" : ""}).`
                : `Charged in USD${fulfillment === "ship" ? " plus shipping and any sales tax" : ""}.`}
            </p>
            {cardProblems.length > 0 && (
              <p className="text-xs mt-2 font-display" style={{ color: "#f5a58a" }}>
                {showPEN
                  ? `Ajusta o quita: ${cardProblems.map((i) => i.name).join(", ")}`
                  : `Adjust or remove: ${cardProblems.map((i) => i.name).join(", ")}`}
              </p>
            )}
            {cardError && (
              <p className="text-xs mt-2 font-display" style={{ color: "#f5a58a" }}>{cardError}</p>
            )}
          </div>

          {/* Order now, pay later via WhatsApp */}
          <div className="mt-4 rounded-xl p-4" style={{ backgroundColor: "rgba(247,242,228,0.08)" }}>
            <p className="font-display font-bold text-sm mb-1" style={{ color: "#F7F2E4" }}>
              {showPEN ? "O pide por WhatsApp" : "Or order on WhatsApp"}
            </p>
            <div className="grid grid-cols-2 gap-2 my-3" role="radiogroup">
              {([
                ["pickup", showPEN ? "Recojo en Huaraz" : "Pickup in Huaraz", showPEN ? "Paga al recoger o con Yape" : "Pay in person or with Yape"],
                ["peru", showPEN ? "Envío dentro del Perú" : "Ship within Peru", showPEN ? "Paga con Yape · envío se cotiza por WhatsApp" : "Pay with Yape · shipping quoted on WhatsApp"],
              ] as const).map(([value, label, note]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={waOption === value}
                  onClick={() => setWaOption(value)}
                  className="rounded-lg px-3 py-2 text-left transition-colors"
                  style={{
                    border: `1.5px solid ${waOption === value ? "#f5c200" : "rgba(247,242,228,0.25)"}`,
                    color: "#F7F2E4",
                  }}
                >
                  <span className="block font-display font-bold text-sm">{label}</span>
                  <span className="block text-xs opacity-60">{note}</span>
                </button>
              ))}
            </div>
            <Button
              size="lg"
              variant="outline"
              className="w-full font-display font-bold text-base rounded-full bg-transparent"
              style={{ borderColor: "#f5c200", color: "#f5c200" }}
              onClick={handleWhatsAppCheckout}
              disabled={peruProblems.length > 0}
            >
              <MessageCircle className="w-4 h-4 mr-2" />
              {showPEN ? "Pedir por WhatsApp" : "Order via WhatsApp"}
            </Button>
          </div>

          <button
            onClick={clearCart}
            className="w-full mt-4 text-center text-xs font-display opacity-40 hover:opacity-70 transition-opacity"
            style={{ color: "#F7F2E4" }}
          >
            Clear cart
          </button>
        </div>

      </div>
    </div>
  )
}
