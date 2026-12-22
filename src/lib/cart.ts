import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { DrinkSize } from '@/lib/drinks'

export type CartLine = { drinkId: number; quantity: number; size?: DrinkSize | null; flavor?: string | null; packaging?: string | null }

export type CartState = {
  lines: CartLine[]
  ownerId: string | null
  add: (drinkId: number, size?: DrinkSize | null, flavor?: string | null, packaging?: string | null) => void
  addMany: (lines: CartLine[]) => void
  setQuantity: (drinkId: number, quantity: number, size?: DrinkSize | null, flavor?: string | null, packaging?: string | null) => void
  remove: (drinkId: number, size?: DrinkSize | null, flavor?: string | null, packaging?: string | null) => void
  clear: () => void
  replaceFromCloud: (lines: CartLine[], ownerId: string) => void
  resetAfterSignOut: () => void
}

const sameVariant = (line: CartLine, size: DrinkSize | null | undefined, flavor?: string | null, packaging?: string | null) => {
  const sameSize = size === 'standard' ? (line.size ?? 'standard') === 'standard' : (line.size ?? null) === (size ?? null)
  return sameSize && (line.flavor ?? null) === (flavor ?? null) && (line.packaging ?? null) === (packaging ?? null)
}

export const useCartStore = create<CartState>()(persist((set) => ({
  lines: [],
  ownerId: null,
  addMany: (incoming) => set((state) => {
    const lines = state.lines.map((line) => ({ ...line }))
    for (const line of incoming) {
      if (!Number.isSafeInteger(line.quantity) || line.quantity <= 0) continue
      const existing = lines.find((item) => item.drinkId === line.drinkId && sameVariant(item, line.size, line.flavor, line.packaging))
      if (existing) existing.quantity += line.quantity
      else lines.push({ ...line })
    }
    return { lines }
  }),
  add: (drinkId, size = null, flavor = null, packaging = null) => set((state) => {
    const existing = state.lines.find((line) => line.drinkId === drinkId && sameVariant(line, size, flavor, packaging))
    return {
      lines: existing
        ? state.lines.map((line) => line.drinkId === drinkId && sameVariant(line, size, flavor, packaging) ? { ...line, quantity: line.quantity + 1 } : line)
        : [...state.lines, { drinkId, size, flavor, packaging, quantity: 1 }],
    }
  }),
  setQuantity: (drinkId, quantity, size = null, flavor = null, packaging = null) => set((state) => ({
    lines: quantity <= 0
      ? state.lines.filter((line) => line.drinkId !== drinkId || !sameVariant(line, size, flavor, packaging))
      : state.lines.map((line) => line.drinkId === drinkId && sameVariant(line, size, flavor, packaging) ? { ...line, quantity } : line),
  })),
  remove: (drinkId, size = null, flavor = null, packaging = null) => set((state) => ({ lines: state.lines.filter((line) => line.drinkId !== drinkId || !sameVariant(line, size, flavor, packaging)) })),
  clear: () => set({ lines: [] }),
  replaceFromCloud: (lines, ownerId) => set({ lines, ownerId }),
  resetAfterSignOut: () => set({ lines: [], ownerId: null }),
}), { name: 'immy-drinks-cart' }))
