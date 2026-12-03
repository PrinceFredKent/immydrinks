import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { DrinkSize } from '@/lib/drinks'

export type CartLine = { drinkId: number; quantity: number; size?: DrinkSize | null }

export type CartState = {
  lines: CartLine[]
  ownerId: string | null
  add: (drinkId: number, size?: DrinkSize | null) => void
  setQuantity: (drinkId: number, quantity: number, size?: DrinkSize | null) => void
  remove: (drinkId: number, size?: DrinkSize | null) => void
  clear: () => void
  replaceFromCloud: (lines: CartLine[], ownerId: string) => void
  resetAfterSignOut: () => void
}

const sameVariant = (line: CartLine, size: DrinkSize | null | undefined) => size === 'standard'
  ? (line.size ?? 'standard') === 'standard'
  : (line.size ?? null) === (size ?? null)

export const useCartStore = create<CartState>()(persist((set) => ({
  lines: [],
  ownerId: null,
  add: (drinkId, size = null) => set((state) => {
    const existing = state.lines.find((line) => line.drinkId === drinkId && sameVariant(line, size))
    return {
      lines: existing
        ? state.lines.map((line) => line.drinkId === drinkId && sameVariant(line, size) ? { ...line, quantity: line.quantity + 1 } : line)
        : [...state.lines, { drinkId, size, quantity: 1 }],
    }
  }),
  setQuantity: (drinkId, quantity, size = null) => set((state) => ({
    lines: quantity <= 0
      ? state.lines.filter((line) => line.drinkId !== drinkId || !sameVariant(line, size))
      : state.lines.map((line) => line.drinkId === drinkId && sameVariant(line, size) ? { ...line, quantity } : line),
  })),
  remove: (drinkId, size = null) => set((state) => ({ lines: state.lines.filter((line) => line.drinkId !== drinkId || !sameVariant(line, size)) })),
  clear: () => set({ lines: [] }),
  replaceFromCloud: (lines, ownerId) => set({ lines, ownerId }),
  resetAfterSignOut: () => set({ lines: [], ownerId: null }),
}), { name: 'immy-drinks-cart' }))
