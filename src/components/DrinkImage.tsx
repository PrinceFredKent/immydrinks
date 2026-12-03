import { useQuery } from '@tanstack/react-query'
import { getDrinkImageUrl } from '@/lib/drinks'

type DrinkImageProps = {
  path: string
  alt: string
  className?: string
  loading?: 'eager' | 'lazy'
}

export default function DrinkImage({ path, alt, className, loading = 'lazy' }: DrinkImageProps) {
  const { data: url } = useQuery({
    queryKey: ['drink-image-url', path],
    queryFn: () => getDrinkImageUrl(path),
    staleTime: 50 * 60 * 1000,
  })

  if (!url) return null
  return <img src={url} alt={alt} className={className} loading={loading} />
}
