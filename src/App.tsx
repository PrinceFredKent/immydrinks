import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowDownUp,
  ArrowRight,
  Check,
  Citrus,
  Clock3,
  CupSoda,
  IceCreamBowl,
  Plus,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react'
import { drinkCategories, fetchDrinks, getDrinkImagePath, getDrinkPrice, type Drink, type DrinkSize } from '@/lib/drinks'
import { useCartStore } from '@/lib/cart'
import FloatingNav from '@/components/FloatingNav'
import DrinkImage from '@/components/DrinkImage'

const categories = ['All drinks', ...drinkCategories]
const formatPrice = (price: number) => `UGX ${price.toLocaleString('en-UG')}`

function App() {
  const [activeCategory, setActiveCategory] = useState('All drinks')
  const [search, setSearch] = useState('')
  const [sortByPrice, setSortByPrice] = useState(false)
  const [sizeSelections, setSizeSelections] = useState<Record<number, DrinkSize>>({})
  const [selectedDrink, setSelectedDrink] = useState<Drink | null>(null)
  const [closingDetails, setClosingDetails] = useState(false)
  const [detailSize, setDetailSize] = useState<DrinkSize>('standard')
  const [flavorSelections, setFlavorSelections] = useState<Record<number, string>>({})
  const [detailFlavor, setDetailFlavor] = useState('')
  const [addedFromDetail, setAddedFromDetail] = useState(false)
  const cartLines = useCartStore((state) => state.lines)
  const addToCart = useCartStore((state) => state.add)
  const { data: drinks = [], isError: drinksError, isLoading } = useQuery({ queryKey: ['drinks'], queryFn: () => fetchDrinks(), refetchInterval: 60_000 })
  const featuredDrinks = drinks.filter((drink) => drink.show_on_homepage)
  const featuredSignature = featuredDrinks.map((drink) => drink.id).join(':')
  const bannerSlides = featuredDrinks.length ? featuredDrinks : [null]
  const [featuredIndex, setFeaturedIndex] = useState(0)
  const [previousFeaturedIndex, setPreviousFeaturedIndex] = useState<number | null>(null)
  const [slideDirection, setSlideDirection] = useState<1 | -1>(1)
  const featuredDrink = featuredDrinks.length ? featuredDrinks[featuredIndex % featuredDrinks.length] : undefined
  const activeBannerIndex = featuredIndex % bannerSlides.length
  const featuredImagePath = featuredDrink?.banner_image_path ?? featuredDrink?.image_path ?? null

  useEffect(() => {
    if (featuredDrinks.length < 2) return
    const timer = window.setInterval(() => {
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

  function showFeaturedDrink(index: number) {
    const nextIndex = index % bannerSlides.length
    if (nextIndex === activeBannerIndex) return
    setPreviousFeaturedIndex(activeBannerIndex)
    setSlideDirection(1)
    setFeaturedIndex(nextIndex)
  }

  const visibleDrinks = useMemo(() => {
    const filtered = drinks.filter((drink) => {
      const matchesCategory = activeCategory === 'All drinks' || drink.category === activeCategory
      const matchesSearch = `${drink.name} ${drink.description}`.toLowerCase().includes(search.toLowerCase())
      return matchesCategory && matchesSearch
    })
    return sortByPrice ? [...filtered].sort((a, b) => a.price_ugx - b.price_ugx) : filtered
  }, [activeCategory, drinks, search, sortByPrice])

  const cartCount = cartLines.reduce((total, line) => total + line.quantity, 0)
  const cartTotal = cartLines.reduce((total, line) => {
    const drink = drinks.find((item) => item.id === line.drinkId)
    return total + (drink ? getDrinkPrice(drink, line.size ?? (drink.has_sizes ? 'standard' : null)) * line.quantity : 0)
  }, 0)
  const relatedDrinks = selectedDrink
    ? [...drinks.filter((drink) => drink.id !== selectedDrink.id && drink.category === selectedDrink.category), ...drinks.filter((drink) => drink.id !== selectedDrink.id && drink.category !== selectedDrink.category)].slice(0, 5)
    : []

  function openDrinkDetails(drink: Drink) {
    setSelectedDrink(drink)
    setClosingDetails(false)
    setDetailSize(sizeSelections[drink.id] ?? 'standard')
    setDetailFlavor(flavorSelections[drink.id] ?? '')
    setAddedFromDetail(false)
  }

  function closeDrinkDetails() {
    if (closingDetails) return
    setClosingDetails(true)
  }

  useEffect(() => {
    if (!closingDetails) return
    const timeout = window.setTimeout(() => {
      setSelectedDrink(null)
      setClosingDetails(false)
    }, 220)
    return () => window.clearTimeout(timeout)
  }, [closingDetails])

  useEffect(() => {
    if (!selectedDrink) return
    const previousOverflow = document.body.style.overflow
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setClosingDetails(true)
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [selectedDrink])

  return (
    <div className="min-h-screen bg-[#fffbf4] text-[#26352a]">
      <div className="mx-auto min-h-screen max-w-[1440px] px-5 pb-32 sm:px-8 lg:px-12">
        <header className="flex items-center py-5 sm:py-7">
          <a className="flex items-center gap-2.5" href="#home" aria-label="Immy Drinks home">
            <img src="/immy-drinks-logo.png" alt="" className="size-11 shrink-0 object-contain" />
            <span className="grid gap-0.5">
              <span className="font-heading text-lg font-semibold tracking-tight text-[#2c4934]">Immy Drinks</span>
              <span className="text-[10px] font-medium tracking-[0.08em] text-[#71857a]">Drink with distinction</span>
            </span>
          </a>
        </header>

        <main id="home">
          <section className="relative isolate min-h-[280px] overflow-hidden rounded-[28px] bg-[#eef3e8] px-5 py-7 sm:min-h-0 sm:overflow-visible sm:px-10 sm:py-10 lg:min-h-[340px] lg:px-14 lg:py-12">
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
                      {drink ? <>Today’s featured drink: <span className="text-[#df7b16]">{drink.name}</span></> : <>A little sip of <span className="text-[#df7b16]">something good.</span></>}
                    </h1>
                    <p className="mt-3 max-w-sm text-xs leading-5 text-[#61776c] sm:mt-4 sm:text-base sm:leading-6">{drink?.description || 'Fresh pours, feel-good blends, and your everyday favourites — delivered to your door.'}</p>
                    {drink ? <button onClick={() => drink.flavors?.length ? openDrinkDetails(drink) : addToCart(drink.id, drink.has_sizes ? sizeSelections[drink.id] ?? 'standard' : null)} className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#176b3a] py-2.5 pl-4 pr-2.5 text-xs font-medium text-white shadow-[0_8px_20px_rgba(23,107,80,.18)] transition hover:-translate-y-0.5 hover:bg-[#12542e] sm:mt-5 sm:gap-3 sm:py-3 sm:pl-5 sm:pr-3 sm:text-sm">{drink.flavors?.length ? 'Choose a flavor' : 'Add to bag'} <span className="grid size-7 place-items-center rounded-full bg-white/15"><ArrowRight size={15} /></span></button>
                      : <a href="#menu" className="mt-6 inline-flex items-center gap-3 rounded-full bg-[#176b3a] py-3 pl-5 pr-3 text-sm font-medium text-white shadow-[0_8px_20px_rgba(23,107,80,.18)] transition hover:-translate-y-0.5 hover:bg-[#12542e]">Explore the menu <span className="grid size-7 place-items-center rounded-full bg-white/15"><ArrowRight size={15} /></span></a>}
                  </div>
                </div>})}
            </div>
            <div className="pointer-events-none absolute bottom-[-3%] right-0 z-[1] h-[86%] w-[80%] sm:bottom-auto sm:right-0 sm:top-[-22px] sm:h-[calc(100%+34px)] sm:w-[56%] lg:top-[-38px] lg:h-[calc(100%+52px)] lg:w-[56%]">
              {featuredImagePath ? <DrinkImage path={featuredImagePath} alt={featuredDrink?.name ?? ''} loading="eager" className="h-full w-full origin-right scale-110 object-contain object-right drop-shadow-[0_22px_22px_rgba(44,74,53,.26)] sm:scale-125" /> : <div className="grid h-full w-full place-items-center text-[112px] drop-shadow-[0_18px_18px_rgba(60,86,61,.16)]" aria-hidden="true">🥤🍊</div>}
            </div>
            {featuredDrinks.length > 1 && <div aria-label="Featured drinks" className="absolute bottom-3 left-5 z-20 flex items-center gap-1.5 sm:bottom-4 sm:left-10">{featuredDrinks.map((drink, index) => <button key={drink.id} type="button" aria-label={`Show ${drink.name} in banner`} aria-pressed={index === activeBannerIndex} onClick={() => showFeaturedDrink(index)} className={`h-1.5 rounded-full transition-all duration-300 ${index === activeBannerIndex ? 'w-5 bg-[#176b3a]' : 'w-1.5 bg-[#8eaa96] hover:bg-[#176b3a]'}`} />)}<span aria-live="polite" className="ml-1 rounded-full bg-white/65 px-2 py-0.5 text-[9px] font-medium text-[#4e6e5e] backdrop-blur">{activeBannerIndex + 1} / {featuredDrinks.length}</span></div>}
            <div className="absolute bottom-5 right-5 hidden items-center gap-2 rounded-full border border-white/70 bg-white/75 px-3 py-2 text-xs text-[#4e6e5e] shadow-sm backdrop-blur sm:flex lg:right-10">
              <Clock3 size={14} className="text-[#438666]" /> At your door in 30–45 min
            </div>
          </section>

          <section className="mt-9 sm:mt-11" aria-label="Drink categories">
            <div className="mb-4 flex items-end justify-between">
              <div><p className="text-xs font-medium uppercase tracking-[.16em] text-[#81a18e]">Find your favourite</p><h2 className="mt-1 font-heading text-xl font-semibold tracking-tight text-[#2c4934] sm:text-2xl">What are you in the mood for?</h2></div>
              <span className="hidden text-xs text-[#85958c] sm:block">Made fresh, every day</span>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {categories.map((category, index) => {
                const Icon = [CupSoda, Citrus, Citrus, IceCreamBowl, CupSoda, CupSoda, CupSoda, IceCreamBowl][index]
                const active = activeCategory === category
                return <button key={category} onClick={() => setActiveCategory(category)} className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-xs font-medium transition sm:text-sm ${active ? 'bg-[#176b3a] text-white shadow-sm' : 'border border-[#e8e9e2] bg-white text-[#62766b] hover:border-[#b7d0bf] hover:bg-[#f1f6f1]'}`}><Icon size={15} />{category}</button>
              })}
            </div>
          </section>

          <section id="menu" className="mt-7 scroll-mt-6 sm:mt-9">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="font-heading text-xl font-semibold tracking-tight text-[#2c4934] sm:text-2xl">Made for your day</h2><p className="mt-1 text-xs text-[#819188]">A few good things we’re pouring today</p></div>
              <div className="flex items-center gap-2">
                <label className="flex h-10 w-[min(45vw,230px)] items-center gap-2 rounded-full border border-[#e6e8df] bg-white px-3 text-[#819188] focus-within:border-[#8eb69b] sm:w-56"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search drinks" className="min-w-0 flex-1 bg-transparent text-xs text-[#314c35] outline-none placeholder:text-[#a3aea7]" /></label>
                <button onClick={() => setSortByPrice((current) => !current)} className={`grid size-10 place-items-center rounded-full border transition ${sortByPrice ? 'border-[#176b3a] bg-[#176b3a] text-white' : 'border-[#e6e8df] bg-white text-[#62766b] hover:bg-[#edf3ee]'}`} aria-label="Sort by price" title="Sort by price"><ArrowDownUp size={16} /></button>
              </div>
            </div>
            {drinksError && <p role="status" className="mb-3 rounded-2xl bg-[#fff3e9] px-4 py-3 text-xs text-[#8b5c35]">We couldn’t load the live menu. Please try again in a moment.</p>}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
              {visibleDrinks.map((drink) => {
                const selectedSize = sizeSelections[drink.id] ?? 'standard'
                const selectedFlavor = flavorSelections[drink.id] ?? ''
                const imagePath = getDrinkImagePath(drink, selectedFlavor)
                const count = cartLines.filter((line) => line.drinkId === drink.id).reduce((sum, line) => sum + line.quantity, 0)
                const selectedCount = cartLines.find((line) => line.drinkId === drink.id && (line.size ?? (drink.has_sizes ? 'standard' : null)) === (drink.has_sizes ? selectedSize : null) && (line.flavor ?? '') === selectedFlavor)?.quantity ?? 0
                return <article key={drink.id} className="group overflow-hidden rounded-[22px] border border-[#eeeee8] bg-white p-2.5 shadow-[0_4px_18px_rgba(45,71,55,.035)] transition hover:-translate-y-1 hover:shadow-[0_12px_30px_rgba(45,71,55,.09)] sm:rounded-[26px] sm:p-3">
                  <div className={`relative aspect-[1.22] overflow-hidden rounded-[17px] ${drink.color}`}>
                    {imagePath && <DrinkImage path={imagePath} alt={selectedFlavor ? `${drink.name}, ${selectedFlavor} flavor` : drink.name} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />}
                    <button type="button" onClick={() => openDrinkDetails(drink)} className="absolute inset-0 z-0" aria-label={`View ${drink.name} details`} />
                    {drink.tag && <span className="pointer-events-none absolute left-2.5 top-2.5 z-[1] rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-semibold text-[#397956] shadow-sm backdrop-blur">{drink.tag}</span>}
                    <button onClick={() => drink.flavors?.length ? openDrinkDetails(drink) : addToCart(drink.id, drink.has_sizes ? selectedSize : null)} className={`absolute bottom-2.5 right-2.5 z-10 grid size-9 place-items-center rounded-full shadow-md transition ${selectedCount ? 'bg-[#176b3a] text-white' : 'bg-white text-[#176b3a] hover:bg-[#176b3a] hover:text-white'}`} aria-label={drink.flavors?.length ? `Choose a flavor of ${drink.name}` : `Add ${selectedSize} ${drink.name} to bag`}>{drink.flavors?.length ? <Plus size={18} /> : selectedCount ? <Check size={17} /> : <Plus size={18} />}</button>
                  </div>
                  <div className="px-1 pb-1 pt-3">
                    <div className="flex items-start justify-between gap-2"><button type="button" onClick={() => openDrinkDetails(drink)} className="text-left font-heading text-sm font-semibold leading-5 text-[#2c4934] hover:text-[#176b3a] sm:text-base">{drink.name}</button>{count > 0 && <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#e7f2e9] text-[10px] font-semibold text-[#34765a]">{count}</span>}</div>
                    <p className="mt-1 line-clamp-1 text-[10px] text-[#87968e] sm:text-xs">{drink.description}</p>
                    {drink.flavors?.length > 0 && <div className="mt-2 flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label={`${drink.name} flavors`}>{drink.flavors.map((flavor) => <button key={flavor} type="button" onClick={() => setFlavorSelections((current) => ({ ...current, [drink.id]: flavor }))} aria-pressed={selectedFlavor === flavor} className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-medium transition ${selectedFlavor === flavor ? 'bg-[#e8f2e8] text-[#236742]' : 'bg-[#f6f7f3] text-[#819188] hover:bg-[#edf3ee]'}`}>{flavor}</button>)}</div>}
                    {drink.has_sizes && <div className="mt-2 flex gap-1.5" aria-label={`${drink.name} size`}>
                      {(['standard', 'large'] as const).map((size) => <button key={size} type="button" onClick={() => setSizeSelections((current) => ({ ...current, [drink.id]: size }))} aria-pressed={selectedSize === size} className={`rounded-full px-2.5 py-1 text-[10px] font-medium capitalize transition ${selectedSize === size ? 'bg-[#e8f2e8] text-[#236742]' : 'bg-[#f6f7f3] text-[#819188] hover:bg-[#edf3ee]'}`}>{size}</button>)}
                    </div>}
                    <div className="mt-3 flex items-center justify-between"><span className="text-xs font-semibold text-[#314c35] sm:text-sm">{formatPrice(getDrinkPrice(drink, drink.has_sizes ? selectedSize : null))}</span><span className="hidden text-[10px] text-[#a2ada6] sm:inline">{drink.category}{count > 0 ? ` · ${count} in bag` : ''}</span></div>
                  </div>
                </article>
              })}
            </div>
            {isLoading && <div className="rounded-3xl border border-dashed border-[#d9e3da] py-12 text-center text-sm text-[#829188]">Loading the menu…</div>}
            {!isLoading && visibleDrinks.length === 0 && <div className="rounded-3xl border border-dashed border-[#d9e3da] py-12 text-center text-sm text-[#829188]">{search || activeCategory !== 'All drinks' ? 'No drinks match this search. Try another category.' : 'Our menu is being prepared. Please check back soon.'}</div>}
          </section>

        </main>

        <FloatingNav active="home" />

        {selectedDrink && <div className="fixed inset-0 z-[60] flex items-end justify-center md:items-stretch md:justify-end">
          <button type="button" className={`absolute inset-0 cursor-default bg-[#15251b]/45 backdrop-blur-[2px] ${closingDetails ? 'animate-[fade-out_.22s_ease-in_forwards]' : 'animate-[fade-in_.22s_ease-out]'}`} aria-label="Close drink details" onClick={closeDrinkDetails} />
          <section role="dialog" aria-modal="true" aria-labelledby="drink-detail-title" className={`relative z-[1] max-h-[94dvh] w-full max-w-[680px] overflow-y-auto rounded-t-[22px] bg-[#fffbf4] shadow-2xl md:h-full md:max-h-full md:max-w-[480px] md:rounded-none md:rounded-l-[24px] ${closingDetails ? 'animate-[slide-down_.22s_ease-in_forwards] md:animate-[slide-out-right_.22s_ease-in_forwards]' : 'animate-[slide-up_.24s_ease-out] md:animate-[slide-in-right_.32s_cubic-bezier(.2,.8,.2,1)]'}`}>
            <div className="relative h-[38dvh] min-h-[250px] max-h-[420px] overflow-hidden bg-[#e7f1e8] md:h-[290px] md:min-h-0">
              <span aria-hidden="true" className="absolute left-1/2 top-3 z-10 h-1 w-10 -translate-x-1/2 rounded-full bg-white/80 shadow-sm md:hidden" />
              {getDrinkImagePath(selectedDrink, detailFlavor) ? <DrinkImage path={getDrinkImagePath(selectedDrink, detailFlavor)!} alt={detailFlavor ? `${selectedDrink.name}, ${detailFlavor} flavor` : selectedDrink.name} className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-7xl">🥤</div>}
              <button type="button" onClick={closeDrinkDetails} aria-label="Close details" className="absolute right-4 top-4 grid size-10 place-items-center rounded-full bg-white/90 text-[#40574a] shadow-sm transition-transform hover:rotate-90"><X size={18} /></button>
              {selectedDrink.tag && <span className="absolute bottom-4 left-4 rounded-full bg-white/90 px-3 py-1.5 text-[11px] font-semibold text-[#397956] shadow-sm">{selectedDrink.tag}</span>}
            </div>
            <div className="px-5 pb-7 pt-5 sm:px-7 md:px-7 md:pb-8">
              <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-[#83a18d]">{selectedDrink.category}</p>
              <div className="mt-1 flex items-start justify-between gap-3"><h2 id="drink-detail-title" className="font-heading text-2xl font-semibold tracking-[-.04em] text-[#214b31]">{selectedDrink.name}</h2><span className="shrink-0 rounded-full bg-[#eaf3e9] px-3 py-1.5 text-xs font-semibold text-[#4d805d]">{formatPrice(getDrinkPrice(selectedDrink, selectedDrink.has_sizes ? detailSize : null))}</span></div>
              <p className="mt-3 text-sm leading-6 text-[#71857a]">{selectedDrink.description || 'No description has been added for this drink yet.'}</p>

              {selectedDrink.has_sizes && <fieldset className="mt-6"><legend className="mb-2.5 text-xs font-semibold text-[#40574a]">Choose a size</legend><div className="grid grid-cols-2 gap-2.5">{(['standard', 'large'] as const).map((size) => <button key={size} type="button" onClick={() => { setDetailSize(size); setSizeSelections((current) => ({ ...current, [selectedDrink.id]: size })) }} aria-pressed={detailSize === size} className={`flex min-h-14 items-center justify-between rounded-2xl border px-4 text-left transition ${detailSize === size ? 'border-[#80aa89] bg-[#edf5ec] text-[#286849] ring-2 ring-[#80aa89]/15' : 'border-[#e5e9e2] bg-white text-[#62766b] hover:bg-[#f7faf6]'}`}><span className="text-sm font-semibold capitalize">{size}</span><span className="text-xs font-medium">{formatPrice(getDrinkPrice(selectedDrink, size))}</span></button>)}</div></fieldset>}

              {selectedDrink.flavors?.length > 0 && <fieldset className="mt-5"><legend className="mb-2.5 text-xs font-semibold text-[#40574a]">Choose a flavor</legend><div className="flex flex-wrap gap-2">{selectedDrink.flavors.map((flavor) => <button key={flavor} type="button" onClick={() => { setDetailFlavor(flavor); setFlavorSelections((current) => ({ ...current, [selectedDrink.id]: flavor })) }} aria-pressed={detailFlavor === flavor} className={`rounded-full border px-3.5 py-2 text-xs font-medium transition ${detailFlavor === flavor ? 'border-[#80aa89] bg-[#edf5ec] text-[#286849]' : 'border-[#e5e9e2] bg-white text-[#62766b] hover:bg-[#f7faf6]'}`}>{flavor}</button>)}</div></fieldset>}

              <button type="button" disabled={Boolean(selectedDrink.flavors?.length && !detailFlavor)} onClick={() => { addToCart(selectedDrink.id, selectedDrink.has_sizes ? detailSize : null, detailFlavor || null); setAddedFromDetail(true) }} className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#176b3a] text-sm font-semibold text-white shadow-[0_8px_20px_rgba(23,107,80,.16)] transition hover:bg-[#12542e] disabled:cursor-not-allowed disabled:bg-[#a8b9aa]">{addedFromDetail ? <><Check size={17} />Added to bag</> : <><ShoppingBag size={17} />Add to bag · {formatPrice(getDrinkPrice(selectedDrink, selectedDrink.has_sizes ? detailSize : null))}</>}</button>

              {relatedDrinks.length > 0 && <section className="mt-7 border-t border-[#e7ebe3] pt-5"><div className="mb-3 flex items-end justify-between gap-2"><div><p className="text-[10px] font-semibold uppercase tracking-[.14em] text-[#83a18d]">You may also like</p><h3 className="mt-1 font-heading text-base font-semibold text-[#314c35]">Related drinks</h3></div><span className="text-[10px] text-[#9aa69e]">Tap to view</span></div><div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{relatedDrinks.map((drink) => <button key={drink.id} type="button" onClick={() => openDrinkDetails(drink)} className="w-28 shrink-0 text-left"><span className={`block aspect-square overflow-hidden rounded-2xl ${drink.color}`}>{drink.image_path && <DrinkImage path={drink.image_path} alt="" />}</span><span className="mt-2 block truncate text-xs font-semibold text-[#314c35]">{drink.name}</span><span className="mt-0.5 block text-[10px] text-[#71857a]">From {formatPrice(drink.price_ugx)}</span></button>)}</div></section>}
            </div>
          </section>
        </div>}

        {cartCount > 0 && <a href="/cart" className="fixed bottom-[88px] left-1/2 z-40 flex w-[min(92vw,440px)] -translate-x-1/2 items-center justify-between rounded-2xl bg-[#214b31] px-4 py-3 text-white shadow-xl sm:bottom-24"><div><p className="text-xs font-medium">{cartCount} {cartCount === 1 ? 'drink' : 'drinks'} in your bag</p><p className="mt-0.5 text-[11px] text-white/65">{formatPrice(cartTotal)}</p></div><span className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#214b31]">View bag <ArrowRight size={14} /></span></a>}
      </div>
    </div>
  )
}

export default App
