import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getDrinkImageUrl } from '@/lib/drinks'

type DrinkImageProps = {
  path: string
  alt: string
  className?: string
  loading?: 'eager' | 'lazy'
  fetchPriority?: 'high' | 'low' | 'auto'
  placeholder?: 'shimmer' | 'transparent'
}

export default function DrinkImage({ path, alt, className = '', loading = 'lazy', fetchPriority = 'auto', placeholder = 'shimmer' }: DrinkImageProps) {
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const { data: url, isError } = useQuery({
    queryKey: ['drink-image-url', path],
    queryFn: () => getDrinkImageUrl(path),
    staleTime: 50 * 60 * 1000,
  })

  if (!url) return <span aria-hidden="true" className={`block h-full w-full ${placeholder === 'transparent' ? 'bg-transparent' : `bg-gradient-to-br from-[#eef3e8] via-[#f7f8f2] to-[#e5eddf] ${isError ? '' : 'animate-pulse'}`}`} />
  const isLoaded = loadedUrl === url
  const imageFailed = failedUrl === url

  return (
    <span className="pointer-events-none relative block h-full w-full overflow-hidden" aria-busy={!isLoaded && !imageFailed}>
      {!isLoaded && <span aria-hidden="true" className={`absolute inset-0 ${placeholder === 'transparent' ? 'bg-transparent' : `bg-gradient-to-br from-[#eef3e8] via-[#f7f8f2] to-[#e5eddf] ${imageFailed ? '' : 'animate-pulse'}`}`} />}
      <img
        src={url}
        alt={alt}
        loading={loading}
        decoding="async"
        fetchPriority={fetchPriority}
        onLoad={() => setLoadedUrl(url)}
        onError={() => setFailedUrl(url)}
        className={`${className} relative transition-opacity duration-300 ${isLoaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </span>
  )
}
