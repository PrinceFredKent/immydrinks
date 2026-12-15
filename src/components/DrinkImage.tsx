import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getDrinkImageUrl } from '@/lib/drinks'

type DrinkImageProps = {
  path: string
  alt: string
  className?: string
  loading?: 'eager' | 'lazy'
  fetchPriority?: 'high' | 'low' | 'auto'
}

export default function DrinkImage({ path, alt, className = '', loading = 'lazy', fetchPriority = 'auto' }: DrinkImageProps) {
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null)
  const { data: url } = useQuery({
    queryKey: ['drink-image-url', path],
    queryFn: () => getDrinkImageUrl(path),
    staleTime: 50 * 60 * 1000,
  })

  if (!url) return null
  const isLoaded = loadedUrl === url

  return (
    <img
      src={url}
      alt={alt}
      loading={loading}
      decoding="async"
      fetchPriority={fetchPriority}
      onLoad={() => setLoadedUrl(url)}
      className={`${className} transition-opacity duration-300 ${isLoaded ? 'opacity-100' : 'opacity-0'}`}
    />
  )
}
