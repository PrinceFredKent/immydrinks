import { supabase } from '@/lib/supabase'

export const drinkCategories = [
  'Bongo',
  'Blended juices',
  'Smoothies',
  'Sodas',
  'Mineral water',
  'Energy drinks',
  'Desserts & cakes',
] as const

export type DrinkCategory = (typeof drinkCategories)[number]
export type DrinkSize = 'standard' | 'large'

export function supportsDrinkSizes(category: DrinkCategory) {
  return !['Sodas', 'Energy drinks', 'Desserts & cakes'].includes(category)
}

export type Drink = {
  id: number
  name: string
  description: string
  price_ugx: number
  has_sizes: boolean
  large_price_ugx: number | null
  category: DrinkCategory
  tag: string | null
  image_path: string | null
  banner_image_path: string | null
  is_available: boolean
  show_on_homepage: boolean
  sort_order: number
  created_at: string
  color: string
}

export type DrinkInput = Omit<Drink, 'id' | 'created_at' | 'image_path' | 'banner_image_path' | 'color'> & {
  image_path?: string | null
  banner_image_path?: string | null
  image_file?: File | null
  banner_image_file?: File | null
  color?: string
}

function getClient() {
  if (!supabase) throw new Error('Supabase is not configured. Add your project URL and publishable key to .env.local.')
  return supabase
}

export async function fetchDrinks(includeUnavailable = false): Promise<Drink[]> {
  const client = getClient()
  let request = client.from('drinks').select('*').order('sort_order').order('name')
  if (!includeUnavailable) request = request.eq('is_available', true)
  const { data, error } = await request
  if (error) throw error
  return (data ?? []) as Drink[]
}

export async function getDrinkImageUrl(path: string) {
  if (!supabase) return null
  const { data, error } = await supabase.storage.from('drink-images').createSignedUrl(path, 3600)
  if (error) throw error
  return data.signedUrl
}

export async function saveDrink(input: DrinkInput, id?: number) {
  const client = getClient()
  let imagePath = input.image_path ?? null
  let bannerImagePath = input.banner_image_path ?? null

  if (input.image_file) {
    const extension = input.image_file.name.split('.').pop()?.toLowerCase() || 'jpg'
    const nextPath = `${crypto.randomUUID()}.${extension}`
    const { error: uploadError } = await client.storage
      .from('drink-images')
      .upload(nextPath, input.image_file, { upsert: false, contentType: input.image_file.type })
    if (uploadError) throw uploadError
    imagePath = nextPath
  }

  if (input.banner_image_file) {
    const extension = input.banner_image_file.name.split('.').pop()?.toLowerCase() || 'png'
    const nextPath = `${crypto.randomUUID()}-banner.${extension}`
    const { error: uploadError } = await client.storage
      .from('drink-images')
      .upload(nextPath, input.banner_image_file, { upsert: false, contentType: input.banner_image_file.type })
    if (uploadError) throw uploadError
    bannerImagePath = nextPath
  }

  const values = {
    name: input.name,
    description: input.description,
    price_ugx: input.price_ugx,
    has_sizes: input.has_sizes && supportsDrinkSizes(input.category),
    large_price_ugx: input.has_sizes && supportsDrinkSizes(input.category) ? input.large_price_ugx : null,
    category: input.category,
    tag: input.tag,
    is_available: input.is_available,
    show_on_homepage: input.show_on_homepage && input.is_available,
    sort_order: input.sort_order,
    image_path: imagePath,
    banner_image_path: bannerImagePath,
    color: input.color ?? 'bg-[#e7f1e8]',
  }
  let savedId = id
  if (id) {
    const { error } = await client.from('drinks').update(values).eq('id', id)
    if (error) throw error
  } else {
    const { data, error } = await client.from('drinks').insert(values).select('id').single()
    if (error) throw error
    savedId = data.id
  }

  if (values.show_on_homepage && savedId) {
    const { error } = await client.from('drinks')
      .update({ show_on_homepage: false })
      .neq('id', savedId)
    if (error) throw error
  }

  if (input.banner_image_file && input.banner_image_path && input.banner_image_path !== bannerImagePath) {
    const { error } = await client.storage.from('drink-images').remove([input.banner_image_path])
    if (error) throw error
  }
}

export function getDrinkPrice(drink: Drink, size?: DrinkSize | null) {
  return drink.has_sizes && size === 'large' ? (drink.large_price_ugx ?? drink.price_ugx) : drink.price_ugx
}

export async function setDrinkAvailability(id: number, isAvailable: boolean) {
  const { error } = await getClient().from('drinks')
    .update({ is_available: isAvailable, ...(isAvailable ? {} : { show_on_homepage: false }) })
    .eq('id', id)
  if (error) throw error
}

export async function removeDrink(drink: Drink) {
  const client = getClient()
  const { error } = await client.from('drinks').delete().eq('id', drink.id)
  if (error) throw error
  const paths = [drink.image_path, drink.banner_image_path].filter((path): path is string => Boolean(path))
  if (paths.length) {
    const { error: imageError } = await client.storage.from('drink-images').remove(paths)
    if (imageError) throw imageError
  }
}
