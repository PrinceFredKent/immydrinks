import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { DrinkSize } from '@/lib/drinks'

export type CartLine = { drinkId: number; quantity: number; size?: DrinkSize | null; flavor?: string | null }

export type CartState = {
  lines: CartLine[]
  ownerId: string | null
  add: (drinkId: number, size?: DrinkSize | null, flavor?: string | null) => void
  setQuantity: (drinkId: number, quantity: number, size?: DrinkSize | null, flavor?: string | null) => void
  remove: (drinkId: number, size?: DrinkSize | null, flavor?: string | null) => void
  clear: () => void
  replaceFromCloud: (lines: CartLine[], ownerId: string) => void
  resetAfterSignOut: () => void
}

const sameVariant = (line: CartLine, size: DrinkSize | null | undefined, flavor?: string | null) => {
  const sameSize = size === 'standard' ? (line.size ?? 'standard') === 'standard' : (line.size ?? null) === (size ?? null)
  return sameSize && (line.flavor ?? null) === (flavor ?? null)
}

export const useCartStore = create<CartState>()(persist((set) => ({
  lines: [],
  ownerId: null,
  add: (drinkId, size = null, flavor = null) => set((state) => {
    const existing = state.lines.find((line) => line.drinkId === drinkId && sameVariant(line, size, flavor))
    return {
      lines: existing
        ? state.lines.map((line) => line.drinkId === drinkId && sameVariant(line, size, flavor) ? { ...line, quantity: line.quantity + 1 } : line)
        : [...state.lines, { drinkId, size, flavor, quantity: 1 }],
    }
  }),
  setQuantity: (drinkId, quantity, size = null, flavor = null) => set((state) => ({
    lines: quantity <= 0
      ? state.lines.filter((line) => line.drinkId !== drinkId || !sameVariant(line, size, flavor))
      : state.lines.map((line) => line.drinkId === drinkId && sameVariant(line, size, flavor) ? { ...line, quantity } : line),
  })),
  remove: (drinkId, size = null, flavor = null) => set((state) => ({ lines: state.lines.filter((line) => line.drinkId !== drinkId || !sameVariant(line, size, flavor)) })),
  clear: () => set({ lines: [] }),
  replaceFromCloud: (lines, ownerId) => set({ lines, ownerId }),
  resetAfterSignOut: () => set({ lines: [], ownerId: null }),
}), { name: 'immy-drinks-cart' }))
