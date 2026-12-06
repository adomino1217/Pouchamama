"use client"

import { useEffect } from "react"
import { useCart } from "@/lib/cart-context"

// Empties the cart once a payment is confirmed.
export function ClearCartOnMount() {
  const { clearCart } = useCart()
  useEffect(() => {
    clearCart()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}
