import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, LayoutGroup, m, useReducedMotion } from 'motion/react'
import {
  ArrowDownUp,
  ArrowRight,
  Check,
  Citrus,
  CupSoda,
  Heart,
  IceCreamBowl,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react'
import { drinkCategories, fetchDrinks, getDrinkImagePath, getDrinkPrice, prefetchDrinkImageUrls, type Drink, type DrinkSize } from '@/lib/drinks'
import { useCartStore } from '@/lib/cart'
import { fetchStoreSettings, getNextStoreOpening } from '@/lib/storeSettings'
import { useStoreOpenNow } from '@/hooks/useStoreOpenNow'
import { useAdminNotifications } from '@/components/AdminNotificationsProvider'
import { hapticHeart, hapticSuccess, hapticTick } from '@/lib/haptics'
import type { Session } from '@supabase/supabase-js'
import FloatingNav from '@/components/FloatingNav'
import DrinkImage from '@/components/DrinkImage'
import { supabase } from '@/lib/supabase'

const categories = ['All drinks', 'Favorites', ...drinkCategories]
const formatPrice = (price: number) => `UGX ${price.toLocaleString('en-UG')}`

type OptionSwipeKind = 'flavor' | 'packaging' | 'size'

const cardImageVariants = {
  enter: (dir: number) => ({ x: dir > 0 ? '18%' : '-18%', opacity: 0.25 }),
  center: { x: 0, opacity: 1 },
  exit: (dir: number) => ({ x: dir > 0 ? '-18%' : '18%', opacity: 0 }),
}

const detailImageVariants = {
  enter: (dir: number) => ({ x: dir > 0 ? '24%' : '-24%', opacity: 0.35 }),
  center: { x: 0, opacity: 1 },
  exit: (dir: number) => ({ x: dir > 0 ? '-24%' : '24%', opacity: 0 }),
}

function getPrimarySwipeOptions(drink: Drink): { kind: OptionSwipeKind; values: string[] } | null {
  if (drink.flavors?.length > 1) return { kind: 'flavor', values: drink.flavors }
  if (drink.packaging_options?.length > 1) return { kind: 'packaging', values: drink.packaging_options.map((option) => option.name) }
  if (drink.has_sizes) return { kind: 'size', values: ['standard', 'large'] }
  return null
}

function getNextSwipeValue(values: string[], current: string, direction: 1 | -1) {
  if (!values.length) return current
  const index = values.indexOf(current)
  if (index === -1) return direction === 1 ? values[0] : values[values.length - 1]
  return values[(index + direction + values.length) % values.length]
}

function drinkShuffleHash(seed: string, drinkId: number) {
  let hash = 2166136261
  for (const character of `${seed}:${drinkId}`) {
    hash ^= character.charCodeAt(0)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

type FeaturedBannerProps = {
  featuredDrinks: Drink[]
  isStoreOpen: boolean
  sizeSelections: Record<number, DrinkSize>
  onOpenDetails: (drink: Drink) => void
  onQuickAdd: (drink: Drink) => void
}

function FeaturedBanner({ featuredDrinks, isStoreOpen, sizeSelections, onOpenDetails, onQuickAdd }: FeaturedBannerProps) {
  const shouldReduceMotion = useReducedMotion()
  const featuredSignature = featuredDrinks.map((drink) => drink.id).join(':')
  const bannerSlides = featuredDrinks.length ? featuredDrinks : [null]
  const [featuredIndex, setFeaturedIndex] = useState(0)
  const [previousFeaturedIndex, setPreviousFeaturedIndex] = useState<number | null>(null)
  const [slideDirection, setSlideDirection] = useState<1 | -1>(1)
  const [bannerImageDrink, setBannerImageDrink] = useState<Drink | null>(() => featuredDrinks[0] ?? null)
  const bannerTouch = useRef<{ x: number; y: number } | null>(null)
  const bannerSwipedAt = useRef(0)
  const activeBannerIndex = featuredIndex % bannerSlides.length
  const featuredDrink = featuredDrinks.length ? featuredDrinks[activeBannerIndex] : undefined
  const featuredImagePath = featuredDrink?.banner_image_path ?? featuredDrink?.image_path ?? null
  const bannerImagePath = bannerImageDrink?.banner_image_path ?? bannerImageDrink?.image_path ?? null

  useEffect(() => {
    const timer = window.setTimeout(() => setBannerImageDrink(featuredDrink ?? null), shouldReduceMotion ? 0 : 650)
    return () => window.clearTimeout(timer)
  }, [featuredDrink, featuredImagePath, shouldReduceMotion])

  useEffect(() => {
    if (featuredDrinks.length < 2) return
    const timer = window.setInterval(() => {
      if (bannerTouch.current || Date.now() - bannerSwipedAt.current < 5000) return
      setPreviousFeaturedIndex(activeBannerIndex)
      setSlideDirection(1)
      setFeaturedIndex((index) => (index + 1) % featuredDrinks.length)
    }, 5000)
    return () => window.clearInterval(timer)
  }, [featuredDrinks.length, featuredSignature, activeBannerIndex])

  useEffect(() => {
    if (previousFeaturedIndex === null) return
    const timer = window.setTimeout(() => setPreviousFeaturedIndex(null), 720)
    return () => window.clearTimeout(timer)
  }, [previousFeaturedIndex, featuredIndex])

  function showFeaturedDrink(index: number, direction: 1 | -1 = 1) {
    const nextIndex = (index + bannerSlides.length) % bannerSlides.length
    if (nextIndex === activeBannerIndex) return
    hapticTick()
    setPreviousFeaturedIndex(activeBannerIndex)
    setSlideDirection(direction)
    setFeaturedIndex(nextIndex)
  }

  return (
    <section
      data-ad-section="home-banner"
      className="relative isolate min-h-[280px] touch-pan-y overflow-hidden rounded-[28px] bg-[#eef3e8] px-5 py-7 sm:min-h-0 sm:overflow-visible sm:px-10 sm:py-10 lg:min-h-[340px] lg:px-14 lg:py-12"
      onTouchStart={(event) => {
        const touch = event.touches[0]
        if (featuredDrinks.length > 1 && event.touches.length === 1) bannerTouch.current = { x: touch.clientX, y: touch.clientY }
      }}
      onTouchEnd={(event) => {
        const start = bannerTouch.current
        bannerTouch.current = null
        if (!start) return
        const touch = event.changedTouches[0]
        const dx = touch.clientX - start.x
        const dy = touch.clientY - start.y
        if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.4) return
        bannerSwipedAt.current = Date.now()
        const direction = dx < 0 ? 1 : -1
        showFeaturedDrink(activeBannerIndex + direction, direction)
      }}
      onTouchCancel={() => { bannerTouch.current = null }}
      onClickCapture={(event) => {
        if (Date.now() - bannerSwipedAt.current < 350) {
          event.preventDefault()
          event.stopPropagation()
        }
      }}
    >
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[30px]">
        <div className="absolute -right-10 -top-28 size-72 rounded-full bg-[#d5e7d2] blur-2xl sm:right-12 sm:top-[-170px] sm:size-[430px]" />
        <div className="absolute -bottom-28 right-1/4 size-56 rounded-full bg-[#fde8c9] blur-3xl" />
      </div>
      <div className="relative z-10 grid w-full overflow-hidden">
        {bannerSlides.map((drink, index) => {
          const isActive = index === activeBannerIndex
          const isExiting = index === previousFeaturedIndex
          const offset = isActive ? 0 : isExiting ? -slideDirection * 100 : slideDirection * 100
          return <div key={drink?.id ?? 'home-banner'} aria-hidden={!isActive} inert={!isActive} className={`col-start-1 row-start-1 w-full min-w-0 ${previousFeaturedIndex === null ? 'transition-none' : 'transition-transform duration-700 ease-in-out motion-reduce:transition-none'}`} style={{ transform: `translateX(${offset}%)` }}>
            <div className="banner-glass max-w-[82%] rounded-[22px] border border-white/20 bg-gradient-to-br from-white/18 via-white/8 to-transparent p-4 shadow-[0_10px_34px_rgba(34,65,47,.04)] backdrop-blur-sm sm:max-w-xl sm:p-5">
              <h1 className="max-w-[580px] font-heading text-[2rem] font-semibold leading-[1.04] tracking-[-0.055em] text-[#214b31] min-[390px]:text-[2.25rem] sm:text-5xl lg:text-[3.7rem]">
                {drink ? <>Fresh pick: <span className="text-[#df7b16]">{drink.name}</span></> : <>A little sip of <span className="text-[#df7b16]">something good.</span></>}
              </h1>
              <p className="mt-3 max-w-sm text-xs leading-5 text-[#61776c] sm:mt-4 sm:text-base sm:leading-6">{drink?.description || 'Fresh pours, feel-good blends, and your everyday favourites — delivered to your door.'}</p>
              {drink ? <m.button whileTap={{ scale: 0.96 }} type="button" disabled={!isStoreOpen} title={!isStoreOpen ? 'Ordering is unavailable while the store is closed.' : undefined} onClick={() => (drink.flavors?.length || drink.packaging_options?.length) ? onOpenDetails(drink) : onQuickAdd(drink)} data-size={sizeSelections[drink.id] ?? 'standard'} className={`mt-4 inline-flex items-center gap-2 rounded-full py-2.5 pl-4 pr-2.5 text-xs font-medium shadow-[0_8px_20px_rgba(23,107,80,.18)] transition sm:mt-5 sm:gap-3 sm:py-3 sm:pl-5 sm:pr-3 sm:text-sm ${isStoreOpen ? 'bg-[#176b3a] text-white hover:-translate-y-0.5 hover:bg-[#12542e]' : 'cursor-not-allowed bg-[#dfe5df] text-[#78877b] shadow-none'}`}>{isStoreOpen ? (drink.flavors?.length && drink.packaging_options?.length) ? 'Choose options' : drink.flavors?.length ? 'Choose a flavor' : drink.packaging_options?.length ? 'Choose bottle' : 'Add to bag' : 'Store is closed'} <span className={`grid size-7 place-items-center rounded-full ${isStoreOpen ? 'bg-white/15' : 'bg-black/5'}`}><ArrowRight size={15} /></span></m.button>
                : <a href="#menu" className="mt-6 inline-flex items-center gap-3 rounded-full bg-[#176b3a] py-3 pl-5 pr-3 text-sm font-medium text-white shadow-[0_8px_20px_rgba(23,107,80,.18)] transition hover:-translate-y-0.5 hover:bg-[#12542e]">Explore the menu <span className="grid size-7 place-items-center rounded-full bg-white/15"><ArrowRight size={15} /></span></a>}
            </div>
          </div>
        })}
      </div>
      <div className="pointer-events-none absolute bottom-[-3%] right-0 z-[1] h-[86%] w-[80%] sm:bottom-auto sm:right-0 sm:top-[-22px] sm:h-[calc(100%+34px)] sm:w-[56%] lg:top-[-38px] lg:h-[calc(100%+52px)] lg:w-[56%]">
        <AnimatePresence mode="sync">
          <m.div
            key={`${bannerImageDrink?.id ?? 'empty'}:${bannerImagePath ?? 'fallback'}`}
            initial={shouldReduceMotion ? false : { x: '10%', opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { x: '-8%', opacity: 0 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.72, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0"
          >
            {bannerImagePath ? <DrinkImage path={bannerImagePath} alt={bannerImageDrink?.name ?? ''} loading="eager" fetchPriority={bannerImageDrink?.id === featuredDrinks[0]?.id ? 'high' : 'auto'} placeholder="transparent" className="h-full w-full origin-right scale-110 object-contain object-right drop-shadow-[0_22px_22px_rgba(44,74,53,.26)] sm:scale-125" /> : <div className="grid h-full w-full place-items-center text-[112px] drop-shadow-[0_18px_18px_rgba(60,86,61,.16)]" aria-hidden="true">🥤🍊</div>}
          </m.div>
        </AnimatePresence>
      </div>
      {featuredDrinks.length > 1 && <div aria-label="Featured drinks" className="absolute bottom-3 left-5 z-20 flex items-center gap-1.5 sm:bottom-4 sm:left-10">{featuredDrinks.map((drink, index) => <button key={drink.id} type="button" aria-label={`Show ${drink.name} in banner`} aria-pressed={index === activeBannerIndex} onClick={() => showFeaturedDrink(index)} className={`h-1.5 rounded-full transition-all duration-300 ${index === activeBannerIndex ? 'w-5 bg-[#176b3a]' : 'w-1.5 bg-[#8eaa96] hover:bg-[#176b3a]'}`} />)}</div>}
    </section>
  )
}

function App({ shuffleSeed }: { shuffleSeed: string }) {
  const queryClient = useQueryClient()
  const [activeCategory, setActiveCategory] = useState('All drinks')
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [sortByPrice, setSortByPrice] = useState(false)
  const [showCartPreview, setShowCartPreview] = useState(true)
  const [previewCountdown, setPreviewCountdown] = useState(0)
  const [sizeSelections, setSizeSelections] = useState<Record<number, DrinkSize>>({})
  const [selectedDrink, setSelectedDrink] = useState<Drink | null>(null)
  const [detailSize, setDetailSize] = useState<DrinkSize>('standard')
  const [flavorSelections, setFlavorSelections] = useState<Record<number, string>>({})
  const [detailFlavor, setDetailFlavor] = useState('')
  const [packagingSelections, setPackagingSelections] = useState<Record<number, string>>({})
  const [detailPackaging, setDetailPackaging] = useState('')
  const [detailQuantity, setDetailQuantity] = useState(1)
  const [detailAddState, setDetailAddState] = useState<'ready' | 'added' | 'view'>('ready')
  const [detailScrolled, setDetailScrolled] = useState(false)
  const [detailHeaderPinned, setDetailHeaderPinned] = useState(false)
  const [compactButtonWidth, setCompactButtonWidth] = useState(0)
  const [detailImageDirection, setDetailImageDirection] = useState<1 | -1>(1)
  const [detailDragY, setDetailDragY] = useState(0)
  const [cardImageDirections, setCardImageDirections] = useState<Record<number, 1 | -1>>({})
  const shouldReduceMotion = useReducedMotion()
  const pushedDetailHistoryRef = useRef(false)
  const detailAddLockedRef = useRef(false)
  const cardSwipeRef = useRef<{ drinkId: number; startX: number; startY: number; swiped: boolean } | null>(null)
  const cardSwipeSuppressedRef = useRef(false)
  const detailHeroSwipeRef = useRef<{ startX: number; startY: number; swiped: boolean } | null>(null)
  const detailDismissSwipeRef = useRef<{ startX: number; startY: number; startTime: number; startedAtTop: boolean; dragging: boolean; lastY: number } | null>(null)
  const detailsScrollRef = useRef<HTMLDivElement>(null)
  const detailsHeroRef = useRef<HTMLDivElement>(null)
  const addButtonContentRef = useRef<HTMLSpanElement>(null)
  const flavorOptionsRef = useRef<HTMLFieldSetElement>(null)
  const packagingOptionsRef = useRef<HTMLFieldSetElement>(null)
  const [favoriteIds, setFavoriteIds] = useState<number[]>([])
  const [favoriteUserId, setFavoriteUserId] = useState<string | null>(null)
  const [favoritesReady, setFavoritesReady] = useState(() => !supabase)
  const [savingFavoriteId, setSavingFavoriteId] = useState<number | null>(null)
  const [favoriteError, setFavoriteError] = useState('')
  const userMetadata = useRef<Record<string, unknown>>({})
  const cartLines = useCartStore((state) => state.lines)
  const addToCart = useCartStore((state) => state.add)
  const setCartQuantity = useCartStore((state) => state.setQuantity)
  const { isAdmin } = useAdminNotifications()
  const { data: drinks = [], isError: drinksError, isLoading } = useQuery({ queryKey: ['drinks'], queryFn: () => fetchDrinks(), refetchInterval: 60_000 })
  const { data: storeSettings } = useQuery({ queryKey: ['store-settings'], queryFn: fetchStoreSettings, refetchInterval: 60_000 })
  const isStoreOpen = useStoreOpenNow(storeSettings?.weekly_hours)
  const canOrder = isStoreOpen || isAdmin
  const nextStoreOpening = getNextStoreOpening(storeSettings?.weekly_hours)
  const needsFlavorSelection = Boolean(selectedDrink?.flavors?.length && !detailFlavor)
  const needsPackagingSelection = Boolean(selectedDrink?.packaging_options?.length && !detailPackaging)
  const shuffledDrinks = useMemo(() => [...drinks].sort((a, b) => drinkShuffleHash(shuffleSeed, a.id) - drinkShuffleHash(shuffleSeed, b.id)), [drinks, shuffleSeed])
  const drinkPosition = useMemo(() => new Map<number, number>(shuffledDrinks.map((drink, index): [number, number] => [drink.id, index])), [shuffledDrinks])
  const featuredDrinks = useMemo(() => shuffledDrinks.filter((drink) => drink.show_on_homepage), [shuffledDrinks])

  useEffect(() => {
    void prefetchDrinkImageUrls(drinks, queryClient)
  }, [drinks, queryClient])

  useEffect(() => {
    if (!supabase) return
    let active = true
    function loadFavorites(session: Session | null) {
      if (!active) return
      const metadata = { ...(session?.user.user_metadata ?? {}) }
      userMetadata.current = metadata
      const ids = metadata.favorite_drink_ids
      setFavoriteUserId(session?.user.id ?? null)
      setFavoriteIds(Array.isArray(ids) ? ids.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0) : [])
      setFavoriteError('')
      setFavoritesReady(true)
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => loadFavorites(session))
    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) throw error
      loadFavorites(data.session)
    }).catch(() => {
      if (active) {
        setFavoriteError('Could not load your favorites. Refresh the page and try again.')
        setFavoritesReady(true)
      }
    })
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const visibleDrinks = useMemo(() => {
    const query = deferredSearch.toLowerCase()
    const filtered = shuffledDrinks.filter((drink) => {
      const matchesCategory = activeCategory === 'All drinks'
        || (activeCategory === 'Favorites' ? favoriteIds.includes(drink.id) : drink.category === activeCategory)
      const matchesSearch = `${drink.name} ${drink.description}`.toLowerCase().includes(query)
      return matchesCategory && matchesSearch
    })
    return [...filtered].sort((a, b) => {
      const favoriteOrder = Number(favoriteIds.includes(b.id)) - Number(favoriteIds.includes(a.id))
      if (favoriteOrder) return favoriteOrder
      return sortByPrice ? a.price_ugx - b.price_ugx : (drinkPosition.get(a.id) ?? 0) - (drinkPosition.get(b.id) ?? 0)
    })
  }, [activeCategory, deferredSearch, drinkPosition, favoriteIds, shuffledDrinks, sortByPrice])

  async function toggleFavorite(drinkId: number) {
    if (!supabase || !favoriteUserId || savingFavoriteId !== null) {
      setFavoriteError('Sign in to save your favorite drinks.')
      return
    }
    hapticHeart()
    const previous = favoriteIds
    const next = previous.includes(drinkId) ? previous.filter((id) => id !== drinkId) : [...previous, drinkId]
    setFavoriteIds(next)
    setFavoriteError('')
    setSavingFavoriteId(drinkId)
    try {
      const { data, error } = await supabase.auth.updateUser({
        data: { ...userMetadata.current, favorite_drink_ids: next },
      })
      if (error) throw error
      userMetadata.current = { ...(data.user.user_metadata ?? {}), favorite_drink_ids: next }
    } catch (error) {
      setFavoriteIds(previous)
      setFavoriteError(error instanceof Error ? error.message : 'Could not save this favorite. Please try again.')
    } finally {
      setSavingFavoriteId(null)
    }
  }

  const cartCount = cartLines.reduce((total, line) => total + line.quantity, 0)
  const cartTotal = cartLines.reduce((total, line) => {
    const drink = drinks.find((item) => item.id === line.drinkId)
    return total + (drink ? getDrinkPrice(drink, line.size ?? (drink.has_sizes ? 'standard' : null), line.packaging ?? null) * line.quantity : 0)
  }, 0)
  const relatedDrinks = selectedDrink
    ? [...drinks.filter((drink) => drink.id !== selectedDrink.id && drink.category === selectedDrink.category), ...drinks.filter((drink) => drink.id !== selectedDrink.id && drink.category !== selectedDrink.category)].slice(0, 6)
    : []

  useLayoutEffect(() => {
    if (!detailScrolled) return
    const contentWidth = addButtonContentRef.current?.getBoundingClientRect().width ?? 0
    if (contentWidth) setCompactButtonWidth(Math.min(Math.ceil(contentWidth + 40), window.innerWidth - 140))
  }, [detailAddState, detailFlavor, detailPackaging, detailQuantity, detailScrolled, detailSize, selectedDrink?.id])

  useEffect(() => {
    if (detailAddState !== 'added') return
    const timer = window.setTimeout(() => setDetailAddState('view'), 650)
    return () => window.clearTimeout(timer)
  }, [detailAddState])

  useEffect(() => {
    if (!cartCount || !showCartPreview) return
    const timer = window.setTimeout(() => setShowCartPreview(false), 5000)
    return () => window.clearTimeout(timer)
  }, [cartCount, previewCountdown, showCartPreview])

  function restartCartPreviewCountdown() {
    setShowCartPreview(true)
    setPreviewCountdown((countdown) => countdown + 1)
  }

  function openDrinkDetails(drink: Drink) {
    if (detailsScrollRef.current) detailsScrollRef.current.scrollTop = 0
    hapticTick()
    if (!selectedDrink) {
      window.history.pushState({ ...(window.history.state ?? {}), drinkDetailId: drink.id }, '')
      pushedDetailHistoryRef.current = true
    } else {
      window.history.replaceState({ ...(window.history.state ?? {}), drinkDetailId: drink.id }, '')
    }
    setSelectedDrink(drink)
    setDetailScrolled(false)
    setDetailHeaderPinned(false)
    setDetailImageDirection(1)
    setDetailDragY(0)
    detailAddLockedRef.current = false
    setDetailAddState('ready')
    setDetailSize(sizeSelections[drink.id] ?? 'standard')
    setDetailFlavor(flavorSelections[drink.id] ?? '')
    setDetailPackaging(packagingSelections[drink.id] ?? '')
    setDetailQuantity(1)
  }

  function stepDrinkOption(drink: Drink, direction: 1 | -1, syncDetail = false) {
    const group = getPrimarySwipeOptions(drink)
    if (!group) return
    hapticTick()
    if (syncDetail) setDetailImageDirection(direction)
    else setCardImageDirections((current) => ({ ...current, [drink.id]: direction }))
    if (group.kind === 'flavor') {
      const currentValue = syncDetail ? detailFlavor : (flavorSelections[drink.id] ?? '')
      const next = getNextSwipeValue(group.values, currentValue, direction)
      setFlavorSelections((current) => ({ ...current, [drink.id]: next }))
      if (syncDetail) setDetailFlavor(next)
    } else if (group.kind === 'packaging') {
      const currentValue = syncDetail ? detailPackaging : (packagingSelections[drink.id] ?? '')
      const next = getNextSwipeValue(group.values, currentValue, direction)
      setPackagingSelections((current) => ({ ...current, [drink.id]: next }))
      if (syncDetail) setDetailPackaging(next)
    } else {
      const currentValue = syncDetail ? detailSize : (sizeSelections[drink.id] ?? 'standard')
      const next = getNextSwipeValue(group.values, currentValue, direction) as DrinkSize
      setSizeSelections((current) => ({ ...current, [drink.id]: next }))
      if (syncDetail) setDetailSize(next)
    }
  }

  function addDetailsToBag() {
    if (!selectedDrink || !canOrder || detailAddLockedRef.current || detailAddState !== 'ready') return
    if (selectedDrink.flavors?.length && !detailFlavor) {
      flavorOptionsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    if (selectedDrink.packaging_options?.length && !detailPackaging) {
      packagingOptionsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    detailAddLockedRef.current = true
    hapticSuccess()
    for (let index = 0; index < detailQuantity; index += 1) {
      addToCart(selectedDrink.id, selectedDrink.has_sizes ? detailSize : null, detailFlavor || null, detailPackaging || null)
    }
    restartCartPreviewCountdown()
    setDetailAddState('added')
  }

  function viewBagFromDetails() {
    window.history.pushState({}, '', '/cart')
    window.dispatchEvent(new PopStateEvent('popstate'))
  }

  function shopMoreFromDetails() {
    pushedDetailHistoryRef.current = false
    setSelectedDrink(null)
    window.history.pushState({}, '', '/#menu')
    window.dispatchEvent(new PopStateEvent('popstate'))
  }

  function closeDrinkDetails() {
    setDetailDragY(0)
    if (pushedDetailHistoryRef.current) {
      pushedDetailHistoryRef.current = false
      window.history.back()
      return
    }
    setSelectedDrink(null)
  }

  useEffect(() => {
    if (!selectedDrink) return
    const previousOverflow = document.body.style.overflow
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeDrinkDetails()
    }
    const onPopState = () => {
      pushedDetailHistoryRef.current = false
      setSelectedDrink(null)
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('popstate', onPopState)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('popstate', onPopState)
    }
  }, [selectedDrink])

  return (
    <LayoutGroup id="home-cart-preview">
    <div className="min-h-screen bg-[#fffbf4] text-[#26352a]">
      <div className="home-page-shell mx-auto min-h-screen max-w-[1440px] px-5 pb-32 sm:px-8 lg:px-12">
        <header data-ad-section="top-header" className="flex items-center justify-between gap-3 py-5 sm:py-7">
          <a className="flex items-center gap-2.5" href="#home" aria-label="Immy Drinks home">
            <img src="/immy-drinks-logo.png" alt="" className="size-11 shrink-0 object-contain" />
            <span className="grid gap-0.5">
              <span className="font-heading text-lg font-semibold tracking-tight text-[#2c4934]">Immy Drinks</span>
              <span className="text-[10px] font-medium tracking-[0.08em] text-[#71857a]">Drink with distinction</span>
            </span>
          </a>
          <span
            aria-label={isStoreOpen ? 'Store is open' : 'Store is closed'}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${isStoreOpen ? 'bg-[#edf5ec] text-[#4f7758]' : 'bg-[#fff1ed] text-[#9b5140]'}`}
          >
            {isStoreOpen ? 'We’re open' : 'We’re closed'}
          </span>
        </header>

        <main id="home">
          <FeaturedBanner
            featuredDrinks={featuredDrinks}
            isStoreOpen={canOrder}
            sizeSelections={sizeSelections}
            onOpenDetails={openDrinkDetails}
            onQuickAdd={(drink) => {
              hapticSuccess()
              addToCart(drink.id, drink.has_sizes ? sizeSelections[drink.id] ?? 'standard' : null)
              restartCartPreviewCountdown()
            }}
          />

          <section className="mt-9 sm:mt-11" aria-label="Drink categories">
            <div className="mb-4 flex items-end justify-between">
              <div><p className="text-xs font-medium uppercase tracking-[.16em] text-[#81a18e]">Find your favourite</p><h2 className="mt-1 font-heading text-xl font-semibold tracking-tight text-[#2c4934] sm:text-2xl">What are you in the mood for?</h2></div>
              <span className="hidden text-xs text-[#85958c] sm:block">Made fresh, every day</span>
            </div>
          </section>

          <div data-ad-section="category-sorter" className="home-category-bar sticky top-0 z-30 -mx-5 border-b border-[#e9ece5] bg-[#fffbf4]/95 px-5 py-2 backdrop-blur-xl sm:-mx-8 sm:px-8 lg:-mx-12 lg:px-12">
            <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {categories.map((category, index) => {
                const Icon = [CupSoda, Heart, Citrus, Citrus, IceCreamBowl, CupSoda, CupSoda, CupSoda, IceCreamBowl][index] ?? CupSoda
                const active = activeCategory === category
                return (
                  <m.button
                    key={category}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => {
                      hapticTick()
                      setActiveCategory(category)
                    }}
                    className={`relative isolate inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-xs font-medium transition-colors sm:text-sm ${active ? 'text-white' : 'border border-[#e8e9e2] bg-white text-[#62766b] hover:border-[#b7d0bf] hover:bg-[#f1f6f1]'}`}
                  >
                    {active && <m.span layoutId="category-pill" transition={{ type: 'spring', stiffness: 420, damping: 32 }} className="absolute inset-0 z-0 rounded-full bg-[#176b3a] shadow-sm" />}
                    <Icon size={15} className="relative z-10" />
                    <span className="relative z-10">{category}</span>
                  </m.button>
                )
              })}
            </div>
          </div>

          <section id="menu" className="mt-7 scroll-mt-6 sm:mt-9">
            <div data-ad-section="search-section" className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="font-heading text-xl font-semibold tracking-tight text-[#2c4934] sm:text-2xl">Made for your day</h2><p className="mt-1 text-xs text-[#819188]">A few good things we’re pouring today</p></div>
              <div className="flex items-center gap-2">
                <label className="snow-cap flex h-10 w-[min(45vw,230px)] items-center gap-2 rounded-full border border-[#e6e8df] bg-white px-3 text-[#819188] focus-within:border-[#8eb69b] sm:w-56">
                  <Search size={16} className="shrink-0" />
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search drinks" className="min-w-0 flex-1 bg-transparent text-xs text-[#314c35] outline-none placeholder:text-[#a3aea7]" />
                  {search && (
                    <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="grid size-5 shrink-0 place-items-center rounded-full text-[#819188] transition hover:bg-[#edf3ee] hover:text-[#314c35]">
                      <X size={13} />
                    </button>
                  )}
                </label>
                <button type="button" onClick={() => setSortByPrice((current) => !current)} className={`grid size-10 place-items-center rounded-full border transition ${sortByPrice ? 'border-[#176b3a] bg-[#176b3a] text-white' : 'border-[#e6e8df] bg-white text-[#62766b] hover:bg-[#edf3ee]'}`} aria-label="Sort by price" aria-pressed={sortByPrice} title={sortByPrice ? 'Sorted by price; click to restore the usual order' : 'Sort by price'}><ArrowDownUp size={16} /></button>
              </div>
            </div>
            {drinksError && <p role="status" className="mb-3 rounded-2xl bg-[#fff3e9] px-4 py-3 text-xs text-[#8b5c35]">We couldn’t load the live menu. Please try again in a moment.</p>}
            {favoriteError && <p role="status" className="mb-3 rounded-2xl bg-[#fff3e9] px-4 py-3 text-xs text-[#8b5c35]">{favoriteError}</p>}
            {!isStoreOpen && <p role="status" className="mb-3 rounded-2xl border border-[#f0ddd5] bg-[#fff3ee] px-4 py-3 text-xs font-medium leading-5 text-[#925642]">{nextStoreOpening ? `Sorry, we’re closed right now. We’ll be open ${nextStoreOpening.when} at ${nextStoreOpening.time}.` : 'Sorry, we’re closed right now. Please check back later for our next opening.'} {isAdmin ? 'Admin preview: ordering is enabled for you while closed.' : 'Add to bag and checkout are unavailable.'}</p>}
            <div className="drink-menu-grid grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
              {visibleDrinks.map((drink, index) => {
                const selectedSize = sizeSelections[drink.id] ?? 'standard'
                const selectedFlavor = flavorSelections[drink.id] ?? ''
                const selectedPackaging = packagingSelections[drink.id] ?? ''
                const hasPackaging = Boolean(drink.packaging_options?.length)
                const needsOptionsModal = Boolean(drink.flavors?.length || hasPackaging)
                const imagePath = getDrinkImagePath(drink, selectedFlavor, drink.has_sizes ? selectedSize : null, selectedPackaging || null)
                const count = cartLines.filter((line) => line.drinkId === drink.id).reduce((sum, line) => sum + line.quantity, 0)
                const selectedCount = cartLines.find((line) => line.drinkId === drink.id && (line.size ?? (drink.has_sizes ? 'standard' : null)) === (drink.has_sizes ? selectedSize : null) && (line.flavor ?? '') === selectedFlavor && (line.packaging ?? '') === selectedPackaging)?.quantity ?? 0
                const swipeOptions = getPrimarySwipeOptions(drink)
                const currentSwipeValue = swipeOptions?.kind === 'flavor'
                  ? selectedFlavor
                  : swipeOptions?.kind === 'packaging'
                    ? selectedPackaging
                    : selectedSize
                const activeSwipeIndex = swipeOptions ? swipeOptions.values.indexOf(currentSwipeValue) : -1
                return <m.article
                  key={drink.id}
                  layout="position"
                  initial={{ opacity: 0, y: 18, scale: 0.98 }}
                  whileInView={{ opacity: 1, y: 0, scale: 1 }}
                  viewport={{ once: true, amount: 0.1 }}
                  transition={{ duration: 0.28, delay: Math.min((index % 4) * 0.035, 0.105), ease: [0.22, 1, 0.36, 1], layout: { type: 'spring', stiffness: 360, damping: 32 } }}
                  className="drink-menu-card group flex h-full min-w-0 flex-col overflow-hidden rounded-[22px] border border-[#eeeee8] bg-white p-2.5 shadow-[0_4px_18px_rgba(45,71,55,.035)] transition-[box-shadow,transform] hover:-translate-y-1 hover:shadow-[0_12px_30px_rgba(45,71,55,.09)] sm:rounded-[26px] sm:p-3"
                >
                  <div
                    className={`drink-card-media relative aspect-square touch-pan-y overflow-hidden rounded-[17px] ${drink.color}`}
                    onTouchStart={(event) => {
                      const touch = event.touches[0]
                      if (!touch || !getPrimarySwipeOptions(drink)) return
                      cardSwipeRef.current = { drinkId: drink.id, startX: touch.clientX, startY: touch.clientY, swiped: false }
                    }}
                    onTouchMove={(event) => {
                      const gesture = cardSwipeRef.current
                      const touch = event.touches[0]
                      if (!gesture || gesture.drinkId !== drink.id || gesture.swiped || !touch) return
                      const dx = touch.clientX - gesture.startX
                      const dy = touch.clientY - gesture.startY
                      if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.3) {
                        gesture.swiped = true
                        cardSwipeSuppressedRef.current = true
                        stepDrinkOption(drink, dx < 0 ? 1 : -1)
                      }
                    }}
                    onTouchEnd={() => {
                      cardSwipeRef.current = null
                      if (cardSwipeSuppressedRef.current) {
                        window.setTimeout(() => { cardSwipeSuppressedRef.current = false }, 120)
                      }
                    }}
                    onTouchCancel={() => {
                      cardSwipeRef.current = null
                      cardSwipeSuppressedRef.current = false
                    }}
                  >
                    <AnimatePresence initial={false} mode="popLayout" custom={cardImageDirections[drink.id] ?? 1}>
                      {imagePath && (
                        <m.div
                          key={imagePath}
                          custom={cardImageDirections[drink.id] ?? 1}
                          variants={cardImageVariants}
                          initial={shouldReduceMotion ? false : 'enter'}
                          animate="center"
                          exit={shouldReduceMotion ? { opacity: 0 } : 'exit'}
                          transition={{ duration: shouldReduceMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
                          className="absolute inset-0"
                        >
                          <DrinkImage path={imagePath} alt={selectedFlavor ? `${drink.name}, ${selectedFlavor} flavor` : drink.name} loading={index < 2 ? 'eager' : 'lazy'} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                        </m.div>
                      )}
                    </AnimatePresence>
                    <button type="button" onClick={() => { if (cardSwipeSuppressedRef.current) return; openDrinkDetails(drink) }} className="absolute inset-0 z-0" aria-label={`View ${drink.name} details`} />
                    {drink.tag && <span title={drink.tag} className="drink-card-tag liquid-glass-badge pointer-events-none absolute z-[1] rounded-full font-semibold">{drink.tag}</span>}
                    <m.button whileTap={{ scale: 0.85 }} type="button" disabled={!favoritesReady || savingFavoriteId !== null} onClick={() => void toggleFavorite(drink.id)} aria-label={favoriteIds.includes(drink.id) ? `Remove ${drink.name} from favorites` : `Add ${drink.name} to favorites`} aria-pressed={favoriteIds.includes(drink.id)} title={favoriteIds.includes(drink.id) ? 'Remove from favorites' : 'Add to favorites'} className={`drink-card-control drink-card-favorite absolute z-10 grid place-items-center rounded-full transition disabled:cursor-wait disabled:opacity-70 ${favoriteIds.includes(drink.id) ? 'liquid-glass-badge-fav' : 'liquid-glass-badge hover:text-[#ff9aa0]'}`}><Heart size={17} fill={favoriteIds.includes(drink.id) ? 'currentColor' : 'none'} /></m.button>
                    {swipeOptions && swipeOptions.values.length > 1 && (
                      <div aria-hidden="true" className="drink-card-dots liquid-glass-badge pointer-events-none absolute z-[1] flex items-center gap-1 rounded-full px-2 py-1.5">
                        {swipeOptions.values.map((option, optionIndex) => (
                          <span
                            key={option}
                            className={`h-1.5 rounded-full transition-all duration-200 ${optionIndex === activeSwipeIndex ? 'w-3 bg-white' : 'w-1.5 bg-white/45'}`}
                          />
                        ))}
                      </div>
                    )}
                    {!needsOptionsModal && selectedCount > 0 ? (
                      <m.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="absolute bottom-2.5 right-2.5 z-10 inline-flex h-9 items-center gap-1 rounded-full bg-[#176b3a] px-1 text-white shadow-md">
                        <m.button
                          whileTap={{ scale: 0.88 }}
                          type="button"
                          onClick={() => {
                            hapticTick()
                            setCartQuantity(drink.id, selectedCount - 1, drink.has_sizes ? selectedSize : null)
                            restartCartPreviewCountdown()
                          }}
                          aria-label={`Remove one ${selectedSize} ${drink.name} from bag`}
                          className="grid size-7 place-items-center rounded-full transition hover:bg-white/15"
                        >
                          <Minus size={14} />
                        </m.button>
                        <span className="min-w-[16px] text-center text-xs font-semibold tabular-nums">{selectedCount}</span>
                        <m.button
                          whileTap={{ scale: 0.88 }}
                          type="button"
                          disabled={!canOrder}
                          title={!canOrder ? 'Ordering is unavailable while the store is closed.' : undefined}
                          onClick={() => {
                            hapticSuccess()
                            addToCart(drink.id, drink.has_sizes ? selectedSize : null)
                            restartCartPreviewCountdown()
                          }}
                          aria-label={`Add one more ${selectedSize} ${drink.name} to bag`}
                          className="grid size-7 place-items-center rounded-full transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Plus size={14} />
                        </m.button>
                      </m.div>
                    ) : (
                      <m.button whileTap={{ scale: 0.88 }} type="button" disabled={!canOrder} title={!canOrder ? 'Ordering is unavailable while the store is closed.' : undefined} onClick={() => {
                        if (needsOptionsModal) openDrinkDetails(drink)
                        else {
                          hapticSuccess()
                          addToCart(drink.id, drink.has_sizes ? selectedSize : null)
                          restartCartPreviewCountdown()
                        }
                      }} className={`drink-card-control drink-card-add absolute z-10 grid place-items-center rounded-full transition disabled:cursor-not-allowed disabled:bg-[#e1e6e1]/75 disabled:text-[#5c6b5f] disabled:shadow-none ${canOrder ? 'liquid-glass-badge hover:bg-[#176b3a]/80 hover:text-white' : ''}`} aria-label={canOrder ? drink.flavors?.length ? `Choose a flavor of ${drink.name}` : hasPackaging ? `Choose bottle option for ${drink.name}` : `Add ${selectedSize} ${drink.name} to bag` : 'Ordering unavailable while the store is closed'}><Plus size={18} /></m.button>
                    )}
                  </div>
                  <div className="drink-card-info flex min-w-0 flex-1 flex-col px-1 pb-1 pt-3">
                    <div className="flex items-start justify-between gap-2"><button type="button" onClick={() => openDrinkDetails(drink)} className="drink-card-name min-w-0 text-left font-heading text-sm font-semibold leading-5 text-[#2c4934] hover:text-[#176b3a] sm:text-base">{drink.name}</button>{count > 0 && <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#e7f2e9] text-[10px] font-semibold text-[#34765a]">{count}</span>}</div>
                    <p className="drink-card-description mt-1 line-clamp-1 text-[10px] text-[#87968e] sm:text-xs">{drink.description}</p>
                    {drink.flavors?.length > 0 && <div className="mt-2 flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label={`${drink.name} flavors`}>{drink.flavors.map((flavor) => <button key={flavor} type="button" onClick={() => { hapticTick(); setFlavorSelections((current) => ({ ...current, [drink.id]: flavor })) }} aria-pressed={selectedFlavor === flavor} className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-medium transition ${selectedFlavor === flavor ? 'bg-[#e8f2e8] text-[#236742]' : 'bg-[#f6f7f3] text-[#819188] hover:bg-[#edf3ee]'}`}>{flavor}</button>)}</div>}
                    {hasPackaging && <div className="mt-1.5 flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label={`${drink.name} bottle options`}>{drink.packaging_options.map((option) => <button key={option.name} type="button" onClick={() => { hapticTick(); setPackagingSelections((current) => ({ ...current, [drink.id]: option.name })) }} aria-pressed={selectedPackaging === option.name} className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-medium transition ${selectedPackaging === option.name ? 'bg-[#e8f2e8] text-[#236742]' : 'bg-[#f6f7f3] text-[#819188] hover:bg-[#edf3ee]'}`}>{option.name}</button>)}</div>}
                    {drink.has_sizes && <div className="mt-2 flex gap-1.5" aria-label={`${drink.name} size`}>
                      {(['standard', 'large'] as const).map((size) => <button key={size} type="button" onClick={() => { hapticTick(); setSizeSelections((current) => ({ ...current, [drink.id]: size })) }} aria-pressed={selectedSize === size} className={`rounded-full px-2.5 py-1 text-[10px] font-medium capitalize transition ${selectedSize === size ? 'bg-[#e8f2e8] text-[#236742]' : 'bg-[#f6f7f3] text-[#819188] hover:bg-[#edf3ee]'}`}>{size}</button>)}
                    </div>}
                    <div className="mt-auto flex items-center justify-between pt-3"><span className="text-xs font-semibold text-[#314c35] sm:text-sm">{formatPrice(getDrinkPrice(drink, drink.has_sizes ? selectedSize : null, selectedPackaging || null))}</span><span className="hidden text-[10px] text-[#a2ada6] sm:inline">{drink.category}{count > 0 ? ` · ${count} in bag` : ''}</span></div>
                  </div>
                </m.article>
              })}
            </div>
            {isLoading && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4" aria-label="Loading menu">
                {Array.from({ length: 8 }).map((_, index) => (
                  <div key={index} className="animate-pulse overflow-hidden rounded-[22px] border border-[#eeeee8] bg-white p-2.5 sm:rounded-[26px] sm:p-3">
                    <div className="aspect-square rounded-[17px] bg-[#eef3e8]" />
                    <div className="space-y-2 px-1 pb-1 pt-3">
                      <div className="h-4 w-3/4 rounded-full bg-[#eef3e8]" />
                      <div className="h-3 w-1/2 rounded-full bg-[#f4f8f1]" />
                      <div className="mt-3 h-4 w-1/3 rounded-full bg-[#eef3e8]" />
                    </div>
                  </div>
                ))}
              </div>
            )}
            {!isLoading && visibleDrinks.length === 0 && (
              <div className="rounded-3xl border border-dashed border-[#d9e3da] px-5 py-12 text-center text-sm text-[#829188]">
                <p>
                  {activeCategory === 'Favorites' && !search
                    ? 'You haven’t saved any favorite drinks yet.'
                    : search || activeCategory !== 'All drinks'
                      ? 'No drinks match this search. Try another category.'
                      : 'Our menu is being prepared. Please check back soon.'}
                </p>
                {(search || activeCategory !== 'All drinks') && (
                  <button
                    type="button"
                    onClick={() => { setSearch(''); setActiveCategory('All drinks') }}
                    className="mt-3 inline-flex rounded-full bg-[#e7f1e8] px-4 py-2 text-xs font-semibold text-[#176b3a] transition hover:bg-[#dcebdd]"
                  >
                    Show all drinks
                  </button>
                )}
              </div>
            )}
          </section>

        </main>

        <FloatingNav active="home" />

        <AnimatePresence>
          {selectedDrink && (
            <div className="fixed inset-0 z-[60] flex items-end justify-center md:items-stretch md:justify-end">
              <m.button
                type="button"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="absolute inset-0 cursor-default bg-[#15251b]/45 backdrop-blur-[2px]"
                aria-label="Close drink details"
                onClick={closeDrinkDetails}
              />
              <m.section
                data-ad-section="drink-details"
                role="dialog"
                aria-modal="true"
                aria-labelledby="drink-detail-title"
                initial={{ opacity: 0.75, y: 40 }}
                animate={{ opacity: 1, y: detailDragY }}
                exit={{ opacity: 0, y: 120 }}
                transition={detailDragY > 0 ? { duration: 0 } : { type: 'spring', stiffness: 360, damping: 32 }}
                className="relative z-[1] flex h-[94dvh] max-h-[94dvh] w-full max-w-[680px] flex-col overflow-hidden rounded-t-[22px] bg-[#fffbf4] shadow-2xl md:h-full md:max-h-full md:max-w-[480px] md:rounded-none md:rounded-l-[24px]"
              >
            <div
              ref={detailsScrollRef}
              onScroll={(event) => {
                const scrollTop = event.currentTarget.scrollTop
                const pinned = scrollTop >= (detailsHeroRef.current?.offsetHeight ?? 300) - 72
                const hasScrolled = scrollTop > 32
                setDetailScrolled((current) => current === hasScrolled ? current : hasScrolled)
                setDetailHeaderPinned((current) => current === pinned ? current : pinned)
              }}
              onTouchStart={(event) => {
                const touch = event.touches[0]
                if (!touch) return
                const atTop = (detailsScrollRef.current?.scrollTop ?? 0) <= 2
                detailDismissSwipeRef.current = {
                  startX: touch.clientX,
                  startY: touch.clientY,
                  startTime: Date.now(),
                  startedAtTop: atTop,
                  dragging: false,
                  lastY: touch.clientY,
                }
              }}
              onTouchMove={(event) => {
                const gesture = detailDismissSwipeRef.current
                const touch = event.touches[0]
                if (!gesture || !touch || !gesture.startedAtTop) return
                const dy = touch.clientY - gesture.startY
                const dx = touch.clientX - gesture.startX
                const atTop = (detailsScrollRef.current?.scrollTop ?? 0) <= 2
                if (!gesture.dragging) {
                  if (atTop && dy > 10 && dy > Math.abs(dx) * 1.25) {
                    gesture.dragging = true
                  } else if (Math.abs(dx) > 12 || dy < -6) {
                    gesture.startedAtTop = false
                    return
                  }
                }
                if (gesture.dragging) {
                  gesture.lastY = touch.clientY
                  setDetailDragY(Math.max(0, dy))
                }
              }}
              onTouchEnd={() => {
                const gesture = detailDismissSwipeRef.current
                detailDismissSwipeRef.current = null
                if (!gesture || !gesture.dragging) return
                const dy = gesture.lastY - gesture.startY
                const elapsed = Math.max(1, Date.now() - gesture.startTime)
                const velocity = dy / elapsed
                if (dy > 90 || (dy > 45 && velocity > 0.45)) {
                  hapticTick()
                  closeDrinkDetails()
                } else {
                  setDetailDragY(0)
                }
              }}
              onTouchCancel={() => {
                detailDismissSwipeRef.current = null
                setDetailDragY(0)
              }}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom)+104px)]"
            >
              <div
                ref={detailsHeroRef}
                className="relative h-[64dvh] min-h-[280px] max-h-[600px] w-full shrink-0 touch-pan-y overflow-hidden bg-[#203a2b] sm:h-[52dvh] sm:max-h-[520px] md:h-[310px] md:min-h-0"
                onTouchStart={(event) => {
                  const touch = event.touches[0]
                  if (!touch || !getPrimarySwipeOptions(selectedDrink)) return
                  detailHeroSwipeRef.current = { startX: touch.clientX, startY: touch.clientY, swiped: false }
                }}
                onTouchMove={(event) => {
                  const gesture = detailHeroSwipeRef.current
                  const touch = event.touches[0]
                  if (!gesture || gesture.swiped || !touch) return
                  const dx = touch.clientX - gesture.startX
                  const dy = touch.clientY - gesture.startY
                  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.35) {
                    gesture.swiped = true
                    stepDrinkOption(selectedDrink, dx < 0 ? 1 : -1, true)
                  }
                }}
                onTouchEnd={() => { detailHeroSwipeRef.current = null }}
                onTouchCancel={() => { detailHeroSwipeRef.current = null }}
              >
                <AnimatePresence initial={false} mode="popLayout" custom={detailImageDirection}>
                  {(() => {
                    const detailImagePath = getDrinkImagePath(selectedDrink, detailFlavor, selectedDrink.has_sizes ? detailSize : null, detailPackaging || null)
                    return detailImagePath ? (
                      <m.div
                        key={detailImagePath}
                        custom={detailImageDirection}
                        variants={detailImageVariants}
                        initial={shouldReduceMotion ? false : 'enter'}
                        animate="center"
                        exit={shouldReduceMotion ? { opacity: 0 } : 'exit'}
                        transition={{ duration: shouldReduceMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute inset-0"
                      >
                        <DrinkImage path={detailImagePath} alt={detailFlavor ? `${selectedDrink.name}, ${detailFlavor} flavor` : selectedDrink.name} loading="eager" fetchPriority="high" className="h-full w-full object-cover" />
                      </m.div>
                    ) : (
                      <m.div key="fallback-emoji" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="grid h-full place-items-center text-7xl">🥤</m.div>
                    )
                  })()}
                </AnimatePresence>
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/5 to-black/10" />
                <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-2.5 z-10 h-1 w-10 -translate-x-1/2 rounded-full bg-white/60 backdrop-blur-sm md:hidden" />
                <button type="button" onClick={closeDrinkDetails} aria-label="Close details" className="liquid-glass-badge absolute right-4 top-4 z-10 grid size-10 place-items-center rounded-full transition-transform hover:rotate-90"><X size={18} /></button>
                {selectedDrink.tag && <span className="liquid-glass-badge absolute bottom-[76px] left-4 z-10 rounded-full px-3 py-1.5 text-[11px] font-semibold">{selectedDrink.tag}</span>}
                {(() => {
                  const detailSwipeOptions = getPrimarySwipeOptions(selectedDrink)
                  if (!detailSwipeOptions || detailSwipeOptions.values.length < 2) return null
                  const detailCurrent = detailSwipeOptions.kind === 'flavor'
                    ? detailFlavor
                    : detailSwipeOptions.kind === 'packaging'
                      ? detailPackaging
                      : detailSize
                  const detailActiveIndex = detailSwipeOptions.values.indexOf(detailCurrent)
                  return (
                    <div aria-hidden="true" className="liquid-glass-badge pointer-events-none absolute bottom-5 right-4 z-10 flex items-center gap-1 rounded-full px-2.5 py-1.5">
                      {detailSwipeOptions.values.map((option, optionIndex) => (
                        <span
                          key={option}
                          className={`h-1.5 rounded-full transition-all duration-200 ${optionIndex === detailActiveIndex ? 'w-3.5 bg-white' : 'w-1.5 bg-white/45'}`}
                        />
                      ))}
                    </div>
                  )
                })()}
                <div className="absolute inset-x-4 bottom-4 z-10 flex flex-col">
                  <p className="truncate text-[10px] font-semibold uppercase tracking-[.16em] text-white/85">{selectedDrink.category}</p>
                  <h2 id="drink-detail-title" className="mt-1 truncate font-heading text-2xl font-semibold tracking-[-.04em] text-white sm:text-3xl">{selectedDrink.name}</h2>
                </div>
              </div>
              <div className={`sticky top-0 z-20 -mt-[72px] flex h-[72px] shrink-0 items-center gap-3 bg-[#203a2b] pl-3 pr-16 transition-opacity duration-200 ${detailHeaderPinned ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
                {getDrinkImagePath(selectedDrink, detailFlavor, selectedDrink.has_sizes ? detailSize : null, detailPackaging || null) ? <DrinkImage path={getDrinkImagePath(selectedDrink, detailFlavor, selectedDrink.has_sizes ? detailSize : null, detailPackaging || null)!} alt="" className="size-[60px] shrink-0 rounded-xl object-cover" /> : <span className="grid size-[60px] shrink-0 place-items-center rounded-xl bg-[#294737] text-3xl">🥤</span>}
                <div className="min-w-0"><p className="truncate text-[9px] font-semibold uppercase tracking-[.14em] text-white/70">{selectedDrink.category}</p><p className="truncate font-heading text-sm font-semibold text-white">{selectedDrink.name}</p></div>
                <button type="button" onClick={closeDrinkDetails} aria-label="Close details" className="absolute right-3 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-[#152a1e] text-white shadow-sm"><X size={18} /></button>
              </div>
              <div className="px-5 pb-4 pt-4 sm:px-7 md:px-7">
              {selectedDrink.description?.trim() && <p className="mt-2 text-sm leading-6 text-[#71857a]">{selectedDrink.description}</p>}

              {selectedDrink.has_sizes && <fieldset className="mt-4"><legend className="mb-2 text-xs font-semibold text-[#40574a]">Choose a size</legend><div className="grid grid-cols-2 items-center gap-2.5">{(['standard', 'large'] as const).map((size) => <button key={size} type="button" onClick={() => { hapticTick(); setDetailImageDirection(size === 'large' ? 1 : -1); setDetailSize(size); setSizeSelections((current) => ({ ...current, [selectedDrink.id]: size })) }} aria-pressed={detailSize === size} className={`flex items-center justify-between rounded-2xl border px-4 text-left transition ${detailSize === size ? 'min-h-[68px] border-2 border-[#438666] bg-[#e6f2e7] text-[#205b39] shadow-[0_5px_16px_rgba(36,99,59,.14)] ring-2 ring-[#80aa89]/20' : 'min-h-[54px] border-[#e5e9e2] bg-white text-[#718078] hover:bg-[#f7faf6]'}`}><span><span className={`block capitalize ${detailSize === size ? 'text-sm font-bold' : 'text-xs font-medium'}`}>{size}</span>{detailSize === size && <span className="mt-0.5 block text-[10px] font-semibold text-[#438666]">Selected</span>}</span><span className={`font-semibold ${detailSize === size ? 'text-sm' : 'text-xs'}`}>{formatPrice(getDrinkPrice(selectedDrink, size))}</span></button>)}</div></fieldset>}

              {selectedDrink.flavors?.length > 0 && <fieldset ref={flavorOptionsRef} aria-describedby={!detailFlavor ? 'flavor-selection-hint' : undefined} className="mt-4 scroll-mt-24"><legend className="mb-2 text-xs font-semibold text-[#40574a]">Choose a flavor</legend><div className="flex flex-wrap gap-2">{selectedDrink.flavors.map((flavor, flavorIndex) => <button key={flavor} type="button" onClick={() => { hapticTick(); const currentIndex = selectedDrink.flavors.indexOf(detailFlavor); setDetailImageDirection(currentIndex !== -1 && flavorIndex < currentIndex ? -1 : 1); setDetailFlavor(flavor); setFlavorSelections((current) => ({ ...current, [selectedDrink.id]: flavor })) }} aria-pressed={detailFlavor === flavor} className={`rounded-full border px-3.5 py-2 text-xs font-medium transition ${detailFlavor === flavor ? 'border-[#438666] bg-[#e6f2e7] font-semibold text-[#205b39] shadow-sm' : 'border-[#e5e9e2] bg-white text-[#62766b] hover:bg-[#f7faf6]'}`}>{flavor}</button>)}</div>{!detailFlavor && <p id="flavor-selection-hint" className="mt-2 text-[11px] font-medium text-[#71857a]">Select one flavor before adding this drink to your bag.</p>}</fieldset>}

              {selectedDrink.packaging_options?.length > 0 && <fieldset ref={packagingOptionsRef} aria-describedby={!detailPackaging ? 'packaging-selection-hint' : undefined} className="mt-4 scroll-mt-24"><legend className="mb-2 text-xs font-semibold text-[#40574a]">{selectedDrink.category === 'Mineral water' ? 'Choose litre / volume' : 'Choose bottle / packaging'}</legend><div className="grid grid-cols-2 items-center gap-2.5">{selectedDrink.packaging_options.map((option, optionIndex) => <button key={option.name} type="button" onClick={() => { hapticTick(); const currentIndex = selectedDrink.packaging_options.findIndex((item) => item.name === detailPackaging); setDetailImageDirection(currentIndex !== -1 && optionIndex < currentIndex ? -1 : 1); setDetailPackaging(option.name); setPackagingSelections((current) => ({ ...current, [selectedDrink.id]: option.name })) }} aria-pressed={detailPackaging === option.name} className={`flex items-center justify-between gap-2 rounded-2xl border px-4 text-left transition ${detailPackaging === option.name ? 'min-h-[68px] border-2 border-[#438666] bg-[#e6f2e7] text-[#205b39] shadow-[0_5px_16px_rgba(36,99,59,.14)] ring-2 ring-[#80aa89]/20' : 'min-h-[54px] border-[#e5e9e2] bg-white text-[#718078] hover:bg-[#f7faf6]'}`}><span><span className={`block ${detailPackaging === option.name ? 'text-sm font-bold' : 'text-xs font-medium'}`}>{option.name}</span>{detailPackaging === option.name && <span className="mt-0.5 block text-[10px] font-semibold text-[#438666]">Selected</span>}</span><span className={`shrink-0 font-semibold ${detailPackaging === option.name ? 'text-sm' : 'text-xs'}`}>{formatPrice(option.price_ugx)}</span></button>)}</div>{!detailPackaging && <p id="packaging-selection-hint" className="mt-2 text-[11px] font-medium text-[#71857a]">{selectedDrink.category === 'Mineral water' ? 'Select a litre option before adding this water to your bag.' : 'Select a bottle option before adding this drink to your bag.'}</p>}</fieldset>}

              <div className="mt-4 flex items-center justify-between"><span className="text-xs font-semibold text-[#40574a]">Quantity</span><div className="flex items-center gap-3 rounded-full border border-[#dce6dc] bg-white p-1"><m.button whileTap={{ scale: 0.88 }} type="button" aria-label="Decrease quantity" disabled={detailQuantity <= 1} onClick={() => { hapticTick(); setDetailQuantity((quantity) => Math.max(1, quantity - 1)) }} className="grid size-9 place-items-center rounded-full bg-[#f2f6f1] text-[#42634f] disabled:cursor-not-allowed disabled:opacity-40"><Minus size={15} /></m.button><output aria-live="polite" className="min-w-5 text-center text-sm font-semibold text-[#26352a]">{detailQuantity}</output><m.button whileTap={{ scale: 0.88 }} type="button" aria-label="Increase quantity" onClick={() => { hapticTick(); setDetailQuantity((quantity) => quantity + 1) }} className="grid size-9 place-items-center rounded-full bg-[#e7f1e8] text-[#176b3a]"><Plus size={15} /></m.button></div></div>

              {relatedDrinks.length > 0 && <section className="mt-6 border-t border-[#e7ebe3] pt-4"><div className="mb-3 flex items-end justify-between gap-2"><div><p className="text-[10px] font-semibold uppercase tracking-[.14em] text-[#83a18d]">You may also like</p><h3 className="mt-1 font-heading text-base font-semibold text-[#314c35]">Related drinks</h3></div><span className="text-[10px] text-[#9aa69e]">Tap to view</span></div><div className="grid grid-cols-2 gap-3">{relatedDrinks.map((drink) => <button key={drink.id} type="button" onClick={() => openDrinkDetails(drink)} className="min-w-0 text-left"><span className={`block aspect-[1.45] overflow-hidden rounded-xl ${drink.color}`}>{drink.image_path && <DrinkImage path={drink.image_path} alt="" className="h-full w-full object-cover" />}</span><span className="mt-1.5 block truncate text-xs font-semibold text-[#314c35]">{drink.name}</span><span className="mt-0.5 block text-[10px] text-[#71857a]">From {formatPrice(drink.price_ugx)}</span></button>)}</div></section>}
              </div>
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex items-center gap-2 px-5 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3">
              <m.button type="button" onClick={shopMoreFromDetails} className="pointer-events-auto flex h-12 shrink-0 items-center justify-center rounded-full border border-[#dce7dd] bg-[#fffefa]/95 px-4 text-xs font-semibold text-[#28734b] shadow-sm backdrop-blur transition hover:bg-white">Shop more</m.button>
              <m.button whileTap={{ scale: 0.97 }} type="button" disabled={detailAddState === 'added' || (detailAddState === 'ready' && (!canOrder || needsFlavorSelection || needsPackagingSelection))} aria-label={detailAddState === 'view' ? 'View bag' : detailAddState === 'added' ? `${selectedDrink.name} added to bag` : !canOrder ? 'Ordering unavailable while the store is closed' : needsFlavorSelection ? `Choose a flavor for ${selectedDrink.name} above before adding it to your bag` : needsPackagingSelection ? `Choose a bottle option for ${selectedDrink.name} above before adding it to your bag` : `Add ${detailQuantity} ${selectedDrink.name} to bag for ${formatPrice(getDrinkPrice(selectedDrink, selectedDrink.has_sizes ? detailSize : null, detailPackaging || null) * detailQuantity)}`} title={detailAddState === 'view' ? 'View your bag' : detailAddState === 'ready' && !canOrder ? 'Ordering is unavailable while the store is closed.' : detailAddState === 'ready' && needsFlavorSelection ? 'Select a flavor above, then add this drink to your bag.' : detailAddState === 'ready' && needsPackagingSelection ? 'Select a bottle option above, then add this drink to your bag.' : undefined} onClick={detailAddState === 'view' ? viewBagFromDetails : addDetailsToBag} style={detailScrolled && compactButtonWidth ? { width: `${compactButtonWidth}px` } : undefined} className={`pointer-events-auto flex h-12 items-center justify-center gap-2 overflow-hidden whitespace-nowrap rounded-full px-5 text-sm font-semibold shadow-[0_10px_28px_rgba(20,70,42,.32)] transition-[width,padding,transform] duration-300 ease-out disabled:cursor-not-allowed disabled:bg-[#a8b9aa] disabled:text-[#536454] disabled:shadow-none ${detailAddState === 'view' || canOrder ? 'bg-[#176b3a] text-white hover:bg-[#12542e]' : 'bg-[#a8b9aa] text-[#536454]'} ${detailScrolled && compactButtonWidth ? '' : 'flex-1'}`}>
                <span ref={addButtonContentRef} aria-live="polite" className="inline-flex w-max items-center gap-2">
                  <AnimatePresence mode="wait" initial={false}>
                    {detailAddState === 'added' ? <m.span key="added" initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.7 }}><Check size={19} strokeWidth={3} /></m.span>
                      : detailAddState === 'view' ? <m.span key="view" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="inline-flex items-center gap-2"><ShoppingBag size={17} />View bag</m.span>
                        : <m.span key="add" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="inline-flex items-center gap-2"><ShoppingBag size={17} />{!canOrder ? 'Store is closed' : needsFlavorSelection ? 'Choose a flavor above' : needsPackagingSelection ? 'Choose bottle above' : `Add ${detailQuantity} · ${formatPrice(getDrinkPrice(selectedDrink, selectedDrink.has_sizes ? detailSize : null, detailPackaging || null) * detailQuantity)}`}</m.span>}
                  </AnimatePresence>
                </span>
              </m.button>
            </div>
              </m.section>
            </div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {cartCount > 0 && showCartPreview && (
            <m.a
              layoutId="cart-preview-bag"
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              whileTap={{ scale: 0.98 }}
              href="/cart"
              className="fixed bottom-[88px] left-1/2 z-40 flex w-[min(92vw,440px)] -translate-x-1/2 items-center justify-between rounded-2xl bg-[#214b31] px-4 py-3 text-white shadow-xl sm:bottom-24"
            >
              <div><p className="text-xs font-medium">{cartCount} {cartCount === 1 ? 'drink' : 'drinks'} in your bag</p><p className="mt-0.5 text-[11px] text-white/65">{formatPrice(cartTotal)}</p></div>
              <span className="relative flex items-center gap-2 overflow-hidden rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#214b31]">
                <span className="relative z-0 inline-flex items-center gap-2">View bag <ArrowRight size={14} /></span>
                <m.span
                  key={previewCountdown}
                  aria-hidden="true"
                  initial={{ clipPath: 'inset(0% 0% 0% 0%)' }}
                  animate={{ clipPath: 'inset(0% 100% 0% 0%)' }}
                  transition={{ duration: shouldReduceMotion ? 0 : 5, ease: 'linear' }}
                  className="absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-full bg-[#176b3a] text-white"
                >
                  View bag <ArrowRight size={14} />
                </m.span>
              </span>
            </m.a>
          )}
        </AnimatePresence>
      </div>
    </div>
    </LayoutGroup>
  )
}

export default App
