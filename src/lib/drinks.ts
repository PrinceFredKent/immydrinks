import type { QueryClient } from '@tanstack/react-query'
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
export type DrinkFlavor = { id: string; name: string; image_path: string | null; image_file: File | null }
export type DrinkPackagingOption = { name: string; price_ugx: number; image_path?: string | null; image_file?: File | null }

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
  flavors: string[]
  flavor_images: Record<string, string>
  size_images?: Partial<Record<DrinkSize, string>>
  packaging_options: DrinkPackagingOption[]
  is_available: boolean
  show_on_homepage: boolean
  sort_order: number
  created_at: string
  color: string
}

export type DrinkInput = Omit<Drink, 'id' | 'created_at' | 'image_path' | 'banner_image_path' | 'color' | 'flavors' | 'flavor_images' | 'size_images'> & {
  flavors: DrinkFlavor[]
  size_images?: Partial<Record<DrinkSize, string | null>>
  size_image_files?: Partial<Record<DrinkSize, File | null>>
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

async function optimizeDrinkImage(file: File, suffix: string) {
  if (!file.type.startsWith('image/')) return file

  const maxDimension = suffix.includes('flavor') ? 1000 : 1440
  let bitmap: ImageBitmap | undefined
  try {
    bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return file
    context.drawImage(bitmap, 0, 0, width, height)

    const optimized = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82))
    if (!optimized || optimized.type !== 'image/webp' || optimized.size >= file.size) return file

    const baseName = file.name.replace(/\.[^.]+$/, '')
    return new File([optimized], `${baseName}.webp`, { type: optimized.type, lastModified: file.lastModified })
  } catch {
    // Keep uploads working on browsers that cannot decode or encode this image.
    return file
  } finally {
    bitmap?.close()
  }
}

async function uploadDrinkImage(file: File, suffix: string) {
  const client = getClient()
  const optimizedFile = await optimizeDrinkImage(file, suffix)
  const extension = optimizedFile.name.split('.').pop()?.toLowerCase() || 'jpg'
  const path = `${crypto.randomUUID()}${suffix}.${extension}`
  try {
    const { error } = await client.storage.from('drink-images').upload(path, optimizedFile, {
      upsert: false,
      contentType: optimizedFile.type,
    })
    if (error) throw error
    return path
  } catch (error) {
    if (error instanceof TypeError && error.message.toLowerCase().includes('fetch')) {
      throw new Error(`Could not reach Supabase Storage while uploading “${file.name}”. Check the device connection and try again.`, { cause: error })
    }
    const message = error instanceof Error ? error.message : 'Unknown upload error'
    throw new Error(`Could not upload “${file.name}”: ${message}`, { cause: error })
  }
}

export async function fetchDrinks(includeUnavailable = false): Promise<Drink[]> {
  const client = getClient()
  let request = client.from('drinks').select('*').order('sort_order').order('name')
  if (!includeUnavailable) request = request.eq('is_available', true)
  const { data, error } = await request
  if (error) throw error
  return (data ?? []) as Drink[]
}

type ImageUrlRequest = { resolve: (url: string | null) => void; reject: (error: unknown) => void }
const pendingImageUrls = new Map<string, ImageUrlRequest[]>()
let imageBatchScheduled = false

export function getDrinkImageUrl(path: string): Promise<string | null> {
  if (!supabase) return Promise.resolve(null)
  return new Promise((resolve, reject) => {
    const requests = pendingImageUrls.get(path) ?? []
    requests.push({ resolve, reject })
    pendingImageUrls.set(path, requests)
    if (imageBatchScheduled) return
    imageBatchScheduled = true
    queueMicrotask(() => {
      const batch = new Map(pendingImageUrls)
      pendingImageUrls.clear()
      imageBatchScheduled = false
      const paths = [...batch.keys()]
      void supabase!.storage.from('drink-images').createSignedUrls(paths, 3600).then(({ data, error }) => {
        if (error) throw error
        const results = new Map((data ?? []).map((entry) => [entry.path, entry]))
        for (const [key, waiters] of batch) {
          const entry = results.get(key)
          for (const waiter of waiters) {
            if (entry?.signedUrl && !entry.error) waiter.resolve(entry.signedUrl)
            else waiter.reject(new Error(entry?.error ?? 'Could not load drink image.'))
          }
        }
      }).catch((error: unknown) => {
        for (const waiters of batch.values()) for (const waiter of waiters) waiter.reject(error)
      })
    })
  })
}

export async function prefetchDrinkImageUrls(drinks: Drink[], queryClient: QueryClient) {
  if (!supabase || drinks.length === 0) return
  const paths = new Set<string>()
  for (const drink of drinks) {
    if (drink.image_path) paths.add(drink.image_path)
    if (drink.banner_image_path) paths.add(drink.banner_image_path)
    if (drink.flavor_images) {
      for (const path of Object.values(drink.flavor_images)) {
        if (path) paths.add(path)
      }
    }
    if (drink.size_images) {
      for (const path of Object.values(drink.size_images)) {
        if (path) paths.add(path)
      }
    }
    if (drink.packaging_options) {
      for (const option of drink.packaging_options) {
        if (option.image_path) paths.add(option.image_path)
      }
    }
  }
  const missing = [...paths].filter((path) => !queryClient.getQueryData(['drink-image-url', path]))
  if (missing.length === 0) return

  const { data, error } = await supabase.storage.from('drink-images').createSignedUrls(missing, 3600)
  if (error || !data) return

  for (const entry of data) {
    if (entry.path && entry.signedUrl && !entry.error) {
      queryClient.setQueryData(['drink-image-url', entry.path], entry.signedUrl)
    }
  }
}

export async function saveDrink(input: DrinkInput, id?: number) {
  const client = getClient()
  let imagePath = input.image_path ?? null
  let bannerImagePath = input.banner_image_path ?? null

  if (input.image_file) {
    imagePath = await uploadDrinkImage(input.image_file, '')
  }

  if (input.banner_image_file) {
    bannerImagePath = await uploadDrinkImage(input.banner_image_file, '-banner')
  }

  const flavorImages: Record<string, string> = {}
  for (const flavor of input.flavors) {
    let path = flavor.image_path
    if (flavor.image_file) {
      path = await uploadDrinkImage(flavor.image_file, '-flavor')
    }
    if (path) flavorImages[flavor.name.trim()] = path
  }

  const sizeImages: Partial<Record<DrinkSize, string>> = {}
  if (input.has_sizes && supportsDrinkSizes(input.category)) {
    for (const size of ['standard', 'large'] as const) {
      let path = input.size_images?.[size] ?? null
      const file = input.size_image_files?.[size]
      if (file) {
        path = await uploadDrinkImage(file, `-${size}`)
      }
      if (path) sizeImages[size] = path
    }
  }

  const packagingOptions: { name: string; price_ugx: number; image_path: string | null }[] = []
  for (const option of input.packaging_options ?? []) {
    const name = option.name.trim()
    if (!name) continue
    let path = option.image_path ?? null
    if (option.image_file) {
      path = await uploadDrinkImage(option.image_file, '-packaging')
    }
    packagingOptions.push({ name, price_ugx: Math.round(option.price_ugx), image_path: path })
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
    flavors: [...new Set(input.flavors.map((flavor) => flavor.name.trim()).filter(Boolean))],
    flavor_images: flavorImages,
    size_images: sizeImages,
    packaging_options: packagingOptions,
    color: input.color ?? 'bg-[#e7f1e8]',
  }
  if (id) {
    const { data: previous, error: previousError } = await client.from('drinks').select('flavor_images').eq('id', id).maybeSingle()
    if (previousError) throw previousError
    const { error } = await client.from('drinks').update(values).eq('id', id)
    if (error) throw error
    const oldPaths = Object.values((previous?.flavor_images ?? {}) as Record<string, string>)
    const removedPaths = oldPaths.filter((path) => !Object.values(flavorImages).includes(path))
    if (removedPaths.length) {
      const { error: cleanupError } = await client.storage.from('drink-images').remove(removedPaths)
      if (cleanupError) console.warn('Drink saved, but an old flavor image could not be removed.', cleanupError.message)
    }
  } else {
    const { error } = await client.from('drinks').insert(values)
    if (error) throw error
  }

  if (input.banner_image_file && input.banner_image_path && input.banner_image_path !== bannerImagePath) {
    const { error } = await client.storage.from('drink-images').remove([input.banner_image_path])
    if (error) throw error
  }
}

export function getDrinkPrice(drink: Drink, size?: DrinkSize | null, packaging?: string | null) {
  const packagingPrice = packaging ? drink.packaging_options?.find((option) => option.name === packaging)?.price_ugx : undefined
  if (packagingPrice != null) return packagingPrice
  return drink.has_sizes && size === 'large' ? (drink.large_price_ugx ?? drink.price_ugx) : drink.price_ugx
}

export function getDrinkImagePath(
  drink: Drink,
  flavor?: string | null,
  size?: DrinkSize | null,
  packaging?: string | null,
) {
  const packagingImage = packaging ? drink.packaging_options?.find((option) => option.name === packaging)?.image_path : null
  const flavorImage = flavor ? drink.flavor_images?.[flavor] : null
  const sizeImage = drink.has_sizes && size ? drink.size_images?.[size] : null
  return packagingImage || flavorImage || sizeImage || drink.image_path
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
  const paths = [
    drink.image_path,
    drink.banner_image_path,
    ...Object.values(drink.flavor_images ?? {}),
    ...Object.values(drink.size_images ?? {}),
    ...(drink.packaging_options ?? []).map((option) => option.image_path),
  ].filter((path): path is string => Boolean(path))
  if (paths.length) {
    const { error: imageError } = await client.storage.from('drink-images').remove(paths)
    if (imageError) throw imageError
  }
}
