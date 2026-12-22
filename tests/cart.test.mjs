import test from 'node:test'
import assert from 'node:assert/strict'
import { useCartStore } from '../src/lib/cart.ts'

test('bulk reorder merges matching variants and preserves different variants', () => {
  const cart = useCartStore.getState()
  cart.clear()
  cart.add(1, 'standard', 'Mango')
  cart.addMany([
    { drinkId: 1, size: 'standard', flavor: 'Mango', quantity: 3 },
    { drinkId: 1, size: 'large', flavor: 'Mango', quantity: 2 },
    { drinkId: 2, quantity: 0 },
  ])
  assert.deepEqual(useCartStore.getState().lines.map(({ quantity }) => quantity), [4, 2])
  cart.clear()
})

test('setting quantity to zero removes only the selected variant', () => {
  const cart = useCartStore.getState()
  cart.clear()
  cart.add(1, 'standard')
  cart.add(1, 'large')
  cart.setQuantity(1, 0, 'standard')
  assert.equal(useCartStore.getState().lines[0].size, 'large')
  assert.equal(useCartStore.getState().lines.length, 1)
  cart.clear()
})
