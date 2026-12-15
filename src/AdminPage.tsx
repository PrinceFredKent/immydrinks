import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  CirclePlus,
  Image as ImageIcon,
  LoaderCircle,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  drinkCategories,
  fetchDrinks,
  removeDrink,
  saveDrink,
  setDrinkAvailability,
  supportsDrinkSizes,
  type Drink,
  type DrinkCategory,
  type DrinkFlavor,
  type DrinkPackagingOption,
} from '@/lib/drinks'
import { supabase } from '@/lib/supabase'
import FloatingNav from '@/components/FloatingNav'
import AdminNavLinks from '@/components/AdminNavLinks'
import DrinkImage from '@/components/DrinkImage'
import ConfirmDialog from '@/components/ConfirmDialog'
import ResponsiveSelect from '@/components/ResponsiveSelect'

type FormState = {
  name: string
  description: string
  price_ugx: string
  has_sizes: boolean
  large_price_ugx: string
  category: DrinkCategory
  tag: string
  flavors: DrinkFlavor[]
  size_images: { standard: string | null; large: string | null }
  size_image_files: { standard: File | null; large: File | null }
  packaging_options: { id: string; name: string; price_ugx: string; image_path: string | null; image_file: File | null }[]
  copyMode: 'auto' | 'manual'
  is_available: boolean
  show_on_homepage: boolean
  image_file: File | null
  image_path: string | null
  banner_image_file: File | null
  banner_image_path: string | null
}

const blankForm: FormState = {
  name: '',
  description: '',
  price_ugx: '',
  has_sizes: false,
  large_price_ugx: '',
  category: drinkCategories[0],
  tag: '',
  flavors: [],
  size_images: { standard: null, large: null },
  size_image_files: { standard: null, large: null },
  packaging_options: [],
  copyMode: 'auto',
  is_available: true,
  show_on_homepage: false,
  image_file: null,
  image_path: null,
  banner_image_file: null,
  banner_image_path: null,
}

const currency = (amount: number) => `UGX ${amount.toLocaleString('en-UG')}`
const emptyDrinks: Drink[] = []
const getSaveErrorMessage = (error: Error) => error instanceof TypeError && error.message.toLowerCase().includes('fetch')
  ? 'Could not reach Supabase while saving. Check your connection and try again. Your changes have not been saved.'
  : error.message

function generatedDrinkCopy(name: string, category: DrinkCategory) {
  const labelByCategory: Record<DrinkCategory, string> = {
    'Bongo': 'Signature drink',
    'Blended juices': 'Freshly blended',
    'Smoothies': 'Smooth & satisfying',
    'Sodas': 'Sparkling refreshment',
    'Mineral water': 'Pure refreshment',
    'Energy drinks': 'Energy boost',
    'Desserts & cakes': 'Sweet treat',
  }
  const cleanName = name.trim()
  const categoryPhrase: Record<DrinkCategory, string> = {
    'Bongo': 'A refreshing drink with a distinctive taste.',
    'Blended juices': 'Blended for a bright, refreshing sip.',
    'Smoothies': 'A smooth, satisfying drink for any time of day.',
    'Sodas': 'A crisp, sparkling drink served chilled.',
    'Mineral water': 'Clean, refreshing hydration for your day.',
    'Energy drinks': 'A bold, energizing drink when you need a lift.',
    'Desserts & cakes': 'A sweet treat, ready to enjoy.',
  }
  const description = categoryPhrase[category]
  return { tag: labelByCategory[category], description: cleanName ? `${cleanName}. ${description}` : description }
}

function AdminCatalogPageContent() {
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All categories')
  const [form, setForm] = useState<FormState>(blankForm)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [drinkToDelete, setDrinkToDelete] = useState<Drink | null>(null)
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null)
  const imagePreviewUrlRef = useRef<string | null>(null)
  const formRef = useRef<HTMLElement | null>(null)

  useEffect(() => () => {
    if (imagePreviewUrlRef.current) URL.revokeObjectURL(imagePreviewUrlRef.current)
  }, [])

  useEffect(() => {
    if (!formOpen) return
    const frame = window.requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    return () => window.cancelAnimationFrame(frame)
  }, [editingId, formOpen])

  function clearImagePreview() {
    if (imagePreviewUrlRef.current) URL.revokeObjectURL(imagePreviewUrlRef.current)
    imagePreviewUrlRef.current = null
    setImagePreviewUrl(null)
  }

  function selectProductPhoto(file: File | null) {
    clearImagePreview()
    const previewUrl = file ? URL.createObjectURL(file) : null
    imagePreviewUrlRef.current = previewUrl
    setImagePreviewUrl(previewUrl)
    setForm((current) => ({ ...current, image_file: file }))
  }

  const drinksQuery = useQuery({ queryKey: ['drinks', 'admin'], queryFn: () => fetchDrinks(true) })
  const drinks = drinksQuery.data ?? emptyDrinks
  const filteredDrinks = useMemo(() => drinks.filter((drink) => {
    const matchesText = `${drink.name} ${drink.description}`.toLowerCase().includes(query.toLowerCase())
    return matchesText && (categoryFilter === 'All categories' || drink.category === categoryFilter)
  }), [categoryFilter, drinks, query])

  const refreshDrinks = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['drinks', 'admin'] }),
      queryClient.invalidateQueries({ queryKey: ['drinks'] }),
    ])
  }

  const saveMutation = useMutation({
    mutationFn: () => saveDrink({
      name: form.name.trim(),
      price_ugx: Number(form.price_ugx),
      has_sizes: form.has_sizes,
      large_price_ugx: form.has_sizes ? Number(form.large_price_ugx) : null,
      category: form.category,
      tag: (form.copyMode === 'auto' ? generatedDrinkCopy(form.name, form.category).tag : form.tag.trim()) || null,
      flavors: form.flavors.map((flavor) => ({ ...flavor, name: flavor.name.trim() })).filter((flavor) => flavor.name),
      size_images: form.size_images,
      size_image_files: form.size_image_files,
      packaging_options: form.packaging_options.map((option) => ({ name: option.name.trim(), price_ugx: Number(option.price_ugx), image_path: option.image_path, image_file: option.image_file })) as DrinkPackagingOption[],
      description: (form.copyMode === 'auto' ? generatedDrinkCopy(form.name, form.category).description : form.description.trim()),
      is_available: form.is_available,
      show_on_homepage: form.show_on_homepage,
      sort_order: editingId ? drinks.find((drink) => drink.id === editingId)?.sort_order ?? 0 : drinks.length + 1,
      image_file: form.image_file,
      image_path: form.image_path,
      banner_image_file: form.banner_image_file,
      banner_image_path: form.banner_image_path,
    }, editingId ?? undefined),
    onSuccess: async () => {
      await refreshDrinks()
      clearImagePreview()
      setForm(blankForm)
      setEditingId(null)
      setFormOpen(false)
      setNotice(editingId ? 'Drink updated.' : 'Drink added to your menu.')
    },
  })

  const availabilityMutation = useMutation({
    mutationFn: ({ id, available }: { id: number; available: boolean }) => setDrinkAvailability(id, available),
    onSuccess: refreshDrinks,
  })

  const deleteMutation = useMutation({
    mutationFn: removeDrink,
    onSuccess: async () => {
      await refreshDrinks()
      setNotice('Drink removed.')
    },
  })

  function startNewDrink() {
    clearImagePreview()
    setForm(blankForm)
    setEditingId(null)
    setNotice('')
    setFormOpen(true)
  }

  function startEdit(drink: Drink) {
    clearImagePreview()
    setForm({
      name: drink.name,
      description: drink.description,
      price_ugx: String(drink.price_ugx),
      has_sizes: drink.has_sizes ?? false,
      large_price_ugx: drink.large_price_ugx == null ? '' : String(drink.large_price_ugx),
      category: drink.category,
      tag: drink.tag ?? '',
      flavors: (drink.flavors ?? []).map((name) => ({ id: crypto.randomUUID(), name, image_path: drink.flavor_images?.[name] ?? null, image_file: null })),
      size_images: { standard: drink.size_images?.standard ?? null, large: drink.size_images?.large ?? null },
      size_image_files: { standard: null, large: null },
      packaging_options: (drink.packaging_options ?? []).map((option) => ({ id: crypto.randomUUID(), name: option.name, price_ugx: String(option.price_ugx), image_path: option.image_path ?? null, image_file: null })),
      copyMode: 'manual',
      is_available: drink.is_available,
      show_on_homepage: drink.show_on_homepage,
      image_file: null,
      image_path: drink.image_path,
      banner_image_file: null,
      banner_image_path: drink.banner_image_path,
    })
    setEditingId(drink.id)
    setNotice('')
    setFormOpen(true)
  }

  function submitDrink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    saveMutation.mutate()
  }

  return (
    <div className="min-h-screen bg-[#fffbf4] text-[#263d32]">
      <header className="border-b border-[#e8ebe4] bg-white/90">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between px-5 py-4 sm:px-8 lg:px-12">
          <a href="/" className="flex items-center gap-3 text-sm font-semibold tracking-tight text-[#2c4934]"><img src="/immy-drinks-logo.png" alt="" className="size-11 shrink-0 object-contain" /><span>Immy Drinks</span><span className="ml-1 hidden rounded-full bg-[#eef4ee] px-2.5 py-1 text-[10px] font-medium text-[#4a7459] sm:inline">ADMIN</span></a>
        </div>
      </header>

      <main className="mx-auto w-full min-w-0 max-w-[1180px] overflow-x-clip px-5 pb-32 pt-8 sm:px-8 sm:pt-12">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-medium uppercase tracking-[.16em] text-[#83a18d]">Menu inventory</p>
            <h1 className="mt-2 font-heading text-3xl font-semibold tracking-[-.04em] text-[#214b31] sm:text-4xl">Manage your drinks</h1>
            <p className="mt-2 text-sm text-[#7e8e84]">Add, update, and choose what appears on your storefront.</p>
          </div>
          <div className="flex flex-wrap gap-2"><AdminNavLinks active="drinks" /><button onClick={startNewDrink} className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#176b3a] px-5 text-sm font-medium text-white shadow-[0_8px_20px_rgba(23,107,80,.14)] transition hover:bg-[#12542e]"><CirclePlus size={17} />Add a drink</button></div>
        </div>

        <div className="mt-7 grid grid-cols-3 gap-2 sm:gap-3">
          <div className="min-w-0 rounded-2xl border border-[#e9ece5] bg-white p-2.5 sm:p-4"><p className="text-[10px] leading-4 text-[#87958c] sm:text-xs">Total drinks</p><p className="mt-1 text-xl font-semibold text-[#2c4934] sm:text-2xl">{drinks.length}</p></div>
          <div className="min-w-0 rounded-2xl border border-[#e9ece5] bg-white p-2.5 sm:p-4"><p className="text-[10px] leading-4 text-[#87958c] sm:text-xs">Available on storefront</p><p className="mt-1 text-xl font-semibold text-[#2c4934] sm:text-2xl">{drinks.filter((drink) => drink.is_available).length}</p></div>
          <div className="min-w-0 rounded-2xl border border-[#e9ece5] bg-white p-2.5 sm:p-4"><p className="text-[10px] leading-4 text-[#87958c] sm:text-xs">Categories</p><p className="mt-1 text-xl font-semibold text-[#2c4934] sm:text-2xl">{drinkCategories.length}</p></div>
        </div>

        {formOpen && <section ref={formRef} tabIndex={-1} aria-labelledby="drink-form-title" className="mt-6 min-w-0 scroll-mt-5 rounded-[26px] border border-[#dce8dd] bg-white p-5 shadow-[0_12px_36px_rgba(41,75,60,.07)] focus:outline-none sm:p-7">
          <div className="mb-5 flex items-start justify-between gap-3">
            <div><p className="text-xs font-medium uppercase tracking-[.14em] text-[#80a08b]">{editingId ? 'Edit item' : 'New item'}</p><h2 id="drink-form-title" className="mt-1 font-heading text-xl font-semibold text-[#2c4934]">{editingId ? 'Update drink details' : 'Add to the menu'}</h2></div>
            <button type="button" onClick={() => { clearImagePreview(); setFormOpen(false); setNotice('') }} className="grid size-9 place-items-center rounded-full bg-[#f2f5f0] text-[#71857a] hover:bg-[#e8eee7]" aria-label="Close form"><X size={17} /></button>
          </div>
          <form onSubmit={submitDrink} className="grid min-w-0 gap-5 sm:grid-cols-2">
            <div className="grid min-w-0 gap-4 rounded-2xl border border-[#e8ece5] bg-[#fbfcfa] p-4 sm:col-span-2 sm:grid-cols-2">
              <div className="sm:col-span-2"><p className="text-xs font-semibold uppercase tracking-[.12em] text-[#83a18d]">Drink details</p><p className="mt-1 text-[11px] text-[#89978e]">Start with a clear name and category. We can draft storefront copy for you.</p></div>
              <label className="grid gap-1.5 text-xs font-medium text-[#5d7165]">Drink name<input required maxLength={100} value={form.name} onChange={(event) => { const name = event.target.value; setForm((current) => ({ ...current, name, ...(current.copyMode === 'auto' ? generatedDrinkCopy(name, current.category) : {}) })) }} placeholder="e.g. Mango smoothie" className="h-11 rounded-xl border border-[#e2e8e0] bg-white px-3 text-sm text-[#2c4934] outline-none focus:border-[#81ae8d]" /></label>
              <label className="grid gap-1.5 text-xs font-medium text-[#5d7165]">Category<ResponsiveSelect value={form.category} ariaLabel="Drink category" onChange={(value) => { const category = value as DrinkCategory; setForm((current) => ({ ...current, category, has_sizes: supportsDrinkSizes(category) && current.has_sizes, ...(current.copyMode === 'auto' ? generatedDrinkCopy(current.name, category) : {}) })) }} className="h-11 rounded-xl border border-[#e2e8e0] bg-white px-3 text-sm text-[#2c4934] outline-none focus:border-[#81ae8d]" options={drinkCategories.map((category) => ({ value: category, label: category }))} /></label>
            </div>
            {!form.has_sizes && <label className="grid gap-1.5 text-xs font-medium text-[#5d7165]">Price (UGX)<input required type="number" min="0" step="100" value={form.price_ugx} onChange={(event) => setForm({ ...form, price_ugx: event.target.value })} placeholder="8500" className="h-11 rounded-xl border border-[#e2e8e0] bg-[#fcfdfb] px-3 text-sm text-[#2c4934] outline-none focus:border-[#81ae8d]" /></label>}
            {supportsDrinkSizes(form.category) && !(form.category === 'Mineral water' && form.packaging_options.length > 0) && <div className="grid gap-3 rounded-2xl border border-[#e8ece5] bg-[#fbfcfa] p-4 sm:col-span-2">
              <label className="flex items-center gap-3 text-sm font-medium text-[#50685a]"><input type="checkbox" checked={form.has_sizes} onChange={(event) => setForm({ ...form, has_sizes: event.target.checked })} className="size-4 accent-[#176b3a]" />Offer Standard and Large sizes</label>
              {form.has_sizes && <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1.5 text-xs font-medium text-[#5d7165]">Standard price (UGX)<input required type="number" min="0" step="100" value={form.price_ugx} onChange={(event) => setForm({ ...form, price_ugx: event.target.value })} placeholder="5000" className="h-11 rounded-xl border border-[#e2e8e0] bg-white px-3 text-sm text-[#2c4934] outline-none focus:border-[#81ae8d]" /></label>
                <label className="grid gap-1.5 text-xs font-medium text-[#5d7165]">Large price (UGX)<input required type="number" min="0" step="100" value={form.large_price_ugx} onChange={(event) => setForm({ ...form, large_price_ugx: event.target.value })} placeholder="7000" className="h-11 rounded-xl border border-[#e2e8e0] bg-white px-3 text-sm text-[#2c4934] outline-none focus:border-[#81ae8d]" /></label>
                {(['standard', 'large'] as const).map((size) => (
                  <div key={size} className="grid min-w-0 gap-1.5 text-xs font-medium text-[#5d7165]">
                    <span className="capitalize">{size} photo <span className="font-normal text-[#89978e]">(optional)</span></span>
                    <label htmlFor={`size-image-${size}`} className="flex h-10 w-full min-w-0 cursor-pointer items-center gap-2 overflow-hidden rounded-lg border border-dashed border-[#cbd9cc] bg-[#f9fbf8] px-2.5 transition hover:border-[#8cb198]">
                      {form.size_images[size] && <span className="size-7 shrink-0 overflow-hidden rounded-md bg-[#e7f1e8]"><DrinkImage path={form.size_images[size]!} alt="" className="h-full w-full object-cover" /></span>}
                      <Upload size={14} className="shrink-0 text-[#4c8865]" />
                      <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-[#42634f]">{form.size_image_files[size]?.name ?? (form.size_images[size] ? `Current ${size} image` : `Choose ${size} image`)}</span>
                    </label>
                    <input id={`size-image-${size}`} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => setForm((current) => ({ ...current, size_image_files: { ...current.size_image_files, [size]: event.target.files?.[0] ?? null } }))} />
                  </div>
                ))}
              </div>}
            </div>}
            <section className="grid min-w-0 gap-3 rounded-2xl border border-[#e8ece5] bg-white p-4 sm:col-span-2 sm:grid-cols-2" aria-label="Storefront copy">
              <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2"><div><p className="text-xs font-semibold uppercase tracking-[.12em] text-[#83a18d]">Storefront copy</p><p className="mt-1 text-[11px] text-[#89978e]">Generated copy uses only the name and category. It won’t claim specific ingredients.</p></div><button type="button" onClick={() => setForm((current) => ({ ...current, ...generatedDrinkCopy(current.name, current.category), copyMode: 'auto' }))} className="rounded-full border border-[#dfe8df] px-3 py-2 text-[11px] font-semibold text-[#4b7057] transition hover:bg-[#f2f6f0]">Generate copy</button></div>
              <label className="grid gap-1.5 text-xs font-medium text-[#5d7165]">Small label<input maxLength={30} value={form.tag} onChange={(event) => setForm({ ...form, tag: event.target.value, copyMode: 'manual' })} placeholder="Popular, fresh blend…" className="h-11 rounded-xl border border-[#e2e8e0] bg-[#fcfdfb] px-3 text-sm text-[#2c4934] outline-none focus:border-[#81ae8d]" /></label>
              <label className="grid gap-1.5 text-xs font-medium text-[#5d7165]">Description<textarea rows={2} maxLength={240} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value, copyMode: 'manual' })} placeholder="Short description for customers" className="resize-y rounded-xl border border-[#e2e8e0] bg-[#fcfdfb] px-3 py-2.5 text-sm text-[#2c4934] outline-none focus:border-[#81ae8d]" /></label>
              <p className="text-[10px] text-[#89978e] sm:col-span-2">{form.copyMode === 'auto' ? 'Auto copy updates when the name or category changes.' : 'Custom copy is saved as entered.'}</p>
            </section>
            <section className="grid min-w-0 gap-4 rounded-2xl border border-[#e8ece5] bg-white p-4 sm:col-span-2" aria-label="Drink flavors">
              <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs font-semibold uppercase tracking-[.12em] text-[#83a18d]">Flavor options</p><p className="mt-1 text-[11px] text-[#89978e]">Add a name and an optional photo for each flavor. The product photo remains the group image and fallback.</p></div><span className="rounded-full bg-[#f2f6ef] px-2.5 py-1 text-[10px] text-[#6d8b73]">{form.flavors.length}/30</span></div>
              {form.flavors.map((flavor, index) => <div key={flavor.id} className="grid min-w-0 gap-3 rounded-xl border border-[#edf0ea] bg-[#fbfcfa] p-3 sm:grid-cols-[minmax(0,1fr)_minmax(220px,.9fr)_auto] sm:items-end">
                <label className="grid min-w-0 gap-1.5 text-xs font-medium text-[#5d7165]">Flavor name<input required maxLength={80} value={flavor.name} onChange={(event) => setForm((current) => ({ ...current, flavors: current.flavors.map((item) => item.id === flavor.id ? { ...item, name: event.target.value } : item) }))} placeholder={`e.g. Flavor ${index + 1}`} className="h-10 rounded-lg border border-[#e2e8e0] bg-[#fcfdfb] px-3 text-sm text-[#2c4934] outline-none focus:border-[#81ae8d]" /></label>
                <div className="grid min-w-0 gap-1.5 text-xs font-medium text-[#5d7165]">Flavor image <label htmlFor={`flavor-image-${flavor.id}`} className="flex h-10 w-full min-w-0 cursor-pointer items-center gap-2 overflow-hidden rounded-lg border border-dashed border-[#cbd9cc] bg-[#f9fbf8] px-2.5 transition hover:border-[#8cb198]">{flavor.image_path && <span className="size-7 shrink-0 overflow-hidden rounded-md bg-[#e7f1e8]"><DrinkImage path={flavor.image_path} alt="" className="h-full w-full object-cover" /></span>}<Upload size={14} className="shrink-0 text-[#4c8865]" /><span className="min-w-0 flex-1 truncate text-[11px] font-medium text-[#42634f]">{flavor.image_file?.name ?? (flavor.image_path ? 'Current flavor image' : 'Choose an image')}</span></label><input id={`flavor-image-${flavor.id}`} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => setForm((current) => ({ ...current, flavors: current.flavors.map((item) => item.id === flavor.id ? { ...item, image_file: event.target.files?.[0] ?? null } : item) }))} /></div>
                <button type="button" onClick={() => setForm((current) => ({ ...current, flavors: current.flavors.filter((item) => item.id !== flavor.id) }))} aria-label={`Remove flavor ${flavor.name || index + 1}`} className="grid size-10 place-items-center justify-self-end rounded-full text-[#a18a83] transition hover:bg-[#fff0ec] hover:text-[#a44f3b]"><Trash2 size={15} /></button>
              </div>)}
              <button type="button" disabled={form.flavors.length >= 30} onClick={() => setForm((current) => ({ ...current, flavors: [...current.flavors, { id: crypto.randomUUID(), name: '', image_path: null, image_file: null }] }))} className="inline-flex h-10 w-fit items-center justify-center gap-2 rounded-full border border-[#dfe8df] px-4 text-xs font-semibold text-[#4b7057] transition hover:bg-[#f2f6f0] disabled:cursor-not-allowed disabled:opacity-50"><CirclePlus size={15} />{form.flavors.length ? 'Add another flavor' : 'Add a flavor'}</button>
            </section>
            {(() => {
              const isWater = form.category === 'Mineral water'
              const isSoda = form.category === 'Sodas'
              const sectionTitle = isWater ? 'Litre options' : isSoda ? 'Bottle options' : 'Packaging / container options'
              const sectionDesc = isWater
                ? 'Optional · set separate prices and photos for each bottle volume (e.g. 500ml, 1 Litre, 1.5 Litres).'
                : isSoda
                  ? 'Optional · set separate prices and photos for Plastic Bottle, Glass Bottle, Can, etc. Overrides the base price when added.'
                  : 'Optional · set separate prices and photos for different containers or packs. Overrides the base price when added.'
              const nameLabel = isWater ? 'Litre / volume' : isSoda ? 'Bottle type' : 'Option name'
              const addLabel = isWater
                ? (form.packaging_options.length ? 'Add another litre option' : 'Add a litre option')
                : isSoda
                  ? (form.packaging_options.length ? 'Add another bottle option' : 'Add a bottle option')
                  : (form.packaging_options.length ? 'Add another option' : 'Add an option')
              return (
                <section className="grid min-w-0 gap-4 rounded-2xl border border-[#e8ece5] bg-white p-4 sm:col-span-2" aria-label={sectionTitle}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[.12em] text-[#83a18d]">{sectionTitle}</p>
                      <p className="mt-1 text-[11px] text-[#89978e]">{sectionDesc}</p>
                    </div>
                    <span className="rounded-full bg-[#f2f6ef] px-2.5 py-1 text-[10px] text-[#6d8b73]">{form.packaging_options.length}/10</span>
                  </div>
                  {form.packaging_options.map((option, index) => (
                    <div key={option.id} className="grid min-w-0 gap-3 rounded-xl border border-[#edf0ea] bg-[#fbfcfa] p-3 sm:grid-cols-[minmax(0,1fr)_minmax(130px,.55fr)_minmax(190px,.85fr)_auto] sm:items-end">
                      <label className="grid min-w-0 gap-1.5 text-xs font-medium text-[#5d7165]">
                        {nameLabel}
                        <input
                          required
                          maxLength={80}
                          value={option.name}
                          onChange={(event) => setForm((current) => ({ ...current, packaging_options: current.packaging_options.map((item) => item.id === option.id ? { ...item, name: event.target.value } : item) }))}
                          placeholder={isWater ? (index === 0 ? 'e.g. 500ml' : 'e.g. 1.5 Litres') : (index === 0 ? 'e.g. Plastic Bottle' : 'e.g. Glass Bottle')}
                          className="h-10 rounded-lg border border-[#e2e8e0] bg-[#fcfdfb] px-3 text-sm text-[#2c4934] outline-none focus:border-[#81ae8d]"
                        />
                      </label>
                      <label className="grid min-w-0 gap-1.5 text-xs font-medium text-[#5d7165]">
                        Price (UGX)
                        <input
                          required
                          type="number"
                          min="0"
                          step="100"
                          value={option.price_ugx}
                          onChange={(event) => setForm((current) => ({ ...current, packaging_options: current.packaging_options.map((item) => item.id === option.id ? { ...item, price_ugx: event.target.value } : item) }))}
                          placeholder="2000"
                          className="h-10 rounded-lg border border-[#e2e8e0] bg-[#fcfdfb] px-3 text-sm text-[#2c4934] outline-none focus:border-[#81ae8d]"
                        />
                      </label>
                      <div className="grid min-w-0 gap-1.5 text-xs font-medium text-[#5d7165]">
                        Option photo
                        <label htmlFor={`packaging-image-${option.id}`} className="flex h-10 w-full min-w-0 cursor-pointer items-center gap-2 overflow-hidden rounded-lg border border-dashed border-[#cbd9cc] bg-[#f9fbf8] px-2.5 transition hover:border-[#8cb198]">
                          {option.image_path && <span className="size-7 shrink-0 overflow-hidden rounded-md bg-[#e7f1e8]"><DrinkImage path={option.image_path} alt="" className="h-full w-full object-cover" /></span>}
                          <Upload size={14} className="shrink-0 text-[#4c8865]" />
                          <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-[#42634f]">{option.image_file?.name ?? (option.image_path ? 'Current photo' : 'Choose an image')}</span>
                        </label>
                        <input id={`packaging-image-${option.id}`} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => setForm((current) => ({ ...current, packaging_options: current.packaging_options.map((item) => item.id === option.id ? { ...item, image_file: event.target.files?.[0] ?? null } : item) }))} />
                      </div>
                      <button type="button" onClick={() => setForm((current) => ({ ...current, packaging_options: current.packaging_options.filter((item) => item.id !== option.id) }))} aria-label={`Remove option ${option.name || index + 1}`} className="grid size-10 place-items-center justify-self-end rounded-full text-[#a18a83] transition hover:bg-[#fff0ec] hover:text-[#a44f3b]"><Trash2 size={15} /></button>
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={form.packaging_options.length >= 10} onClick={() => setForm((current) => ({ ...current, packaging_options: [...current.packaging_options, { id: crypto.randomUUID(), name: '', price_ugx: current.price_ugx || '', image_path: null, image_file: null }] }))} className="inline-flex h-10 w-fit items-center justify-center gap-2 rounded-full border border-[#dfe8df] px-4 text-xs font-semibold text-[#4b7057] transition hover:bg-[#f2f6f0] disabled:cursor-not-allowed disabled:opacity-50"><CirclePlus size={15} />{addLabel}</button>
                    {form.packaging_options.length === 0 && (isSoda || isWater) && (
                      <button
                        type="button"
                        onClick={() => setForm((current) => ({
                          ...current,
                          has_sizes: isWater ? false : current.has_sizes,
                          packaging_options: isWater
                            ? [
                              { id: crypto.randomUUID(), name: '500ml', price_ugx: current.price_ugx || '', image_path: null, image_file: null },
                              { id: crypto.randomUUID(), name: '1.5 Litres', price_ugx: current.price_ugx ? String(Number(current.price_ugx) + 1000) : '', image_path: null, image_file: null },
                            ]
                            : [
                              { id: crypto.randomUUID(), name: 'Plastic Bottle', price_ugx: current.price_ugx || '', image_path: null, image_file: null },
                              { id: crypto.randomUUID(), name: 'Glass Bottle', price_ugx: current.price_ugx ? String(Number(current.price_ugx) + 500) : '', image_path: null, image_file: null },
                            ],
                        }))}
                        className="inline-flex h-10 w-fit items-center justify-center rounded-full border border-[#dfe8df] bg-[#f7faf6] px-4 text-xs font-medium text-[#4b7057] transition hover:bg-[#edf3ee]"
                      >
                        {isWater ? 'Quick fill: 500ml & 1.5L' : 'Quick fill: Plastic & Glass'}
                      </button>
                    )}
                  </div>
                </section>
              )
            })()}
            <section className="grid min-w-0 gap-3 rounded-2xl border border-[#e8ece5] bg-white p-4 sm:col-span-2" aria-label="Product image">
            <div className="grid gap-1.5 text-xs font-medium text-[#5d7165]">Product photo <span className="font-normal text-[#89978e]">Shared group image and fallback for any flavor without its own photo</span>
              <label className="flex min-h-20 w-full min-w-0 cursor-pointer items-center gap-3 overflow-hidden rounded-xl border border-dashed border-[#cbd9cc] bg-[#f9fbf8] px-4 py-3 transition hover:border-[#8cb198]">
                <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#eaf2e9] text-[#4c8865]">{imagePreviewUrl ? <img src={imagePreviewUrl} alt="Selected product photo preview" className="h-full w-full object-cover" /> : form.image_path ? <DrinkImage path={form.image_path} alt="Current product photo" className="h-full w-full object-cover" /> : form.image_file ? <Check size={18} /> : <Upload size={18} />}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-[#42634f]">{form.image_file?.name ?? (form.image_path ? 'Current photo saved' : 'Choose an image')}</span><span className="mt-0.5 block text-[11px] font-normal text-[#93a097]">JPG, PNG or WebP</span></span>
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => selectProductPhoto(event.target.files?.[0] ?? null)} />
              </label>
            </div>
            </section>
            <div className="grid min-w-0 gap-1.5 text-xs font-medium text-[#5d7165] sm:col-span-2">Homepage banner cut-out <span className="font-normal text-[#899990]">Optional · transparent PNG or WebP</span>
              <label className="flex min-h-20 w-full min-w-0 cursor-pointer items-center gap-3 overflow-hidden rounded-xl border border-dashed border-[#cbd9cc] bg-[#f9fbf8] px-4 py-3 transition hover:border-[#8cb198]">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#eaf2e9] text-[#4c8865]">{form.banner_image_file ? <Check size={18} /> : <Upload size={18} />}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-[#42634f]">{form.banner_image_file?.name ?? (form.banner_image_path ? 'Current banner cut-out saved' : 'Choose a transparent cut-out')}</span><span className="mt-0.5 block text-[11px] font-normal text-[#93a097]">Used only in the homepage banner; the product photo stays unchanged.</span></span>
                <input type="file" accept="image/png,image/webp" className="sr-only" onChange={(event) => setForm({ ...form, banner_image_file: event.target.files?.[0] ?? null })} />
              </label>
            </div>
            <label className="flex items-center gap-3 text-sm text-[#50685a] sm:col-span-2"><input type="checkbox" checked={form.is_available} onChange={(event) => setForm({ ...form, is_available: event.target.checked })} className="size-4 accent-[#176b3a]" />Show this drink on the storefront</label>
            <label className="flex min-w-0 flex-wrap items-center gap-3 text-sm text-[#50685a] sm:col-span-2"><input type="checkbox" checked={form.show_on_homepage} disabled={!form.is_available} onChange={(event) => setForm({ ...form, show_on_homepage: event.target.checked })} className="size-4 shrink-0 accent-[#176b3a]" />Include this drink in the homepage banner <span className="text-xs text-[#94a098]">(banner rotates through selected drinks)</span></label>
            {saveMutation.isError && <p role="alert" className="min-w-0 break-words rounded-xl bg-[#fff1ed] px-3 py-2 text-xs text-[#9b5140] sm:col-span-2">{getSaveErrorMessage(saveMutation.error)}</p>}
            <div className="flex justify-end gap-2 pt-1 sm:col-span-2"><button type="button" onClick={() => { clearImagePreview(); setFormOpen(false) }} className="rounded-full px-4 py-2.5 text-xs font-medium text-[#71857a] hover:bg-[#f2f5f0]">Cancel</button><button type="submit" disabled={saveMutation.isPending} className="inline-flex min-w-32 items-center justify-center gap-2 rounded-full bg-[#176b3a] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#12542e] disabled:opacity-60">{saveMutation.isPending && <LoaderCircle size={15} className="animate-spin" />}{editingId ? 'Save changes' : 'Add drink'}</button></div>
          </form>
        </section>}

        <section className="mt-7 overflow-hidden rounded-[26px] border border-[#e9ece5] bg-white">
          <div className="flex flex-col justify-between gap-3 border-b border-[#edf0ea] p-4 sm:flex-row sm:items-center sm:px-5">
            <div><h2 className="font-heading text-base font-semibold text-[#2c4934]">Your drinks</h2><p className="mt-0.5 text-[11px] text-[#8b9a91]">{filteredDrinks.length} {filteredDrinks.length === 1 ? 'item' : 'items'}</p></div>
            <div className="flex gap-2">
              <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full border border-[#e7ebe5] px-3 text-[#93a097] sm:w-56"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search drinks" className="min-w-0 flex-1 bg-transparent text-xs text-[#2c4934] outline-none placeholder:text-[#a4afa8]" /></label>
              <ResponsiveSelect ariaLabel="Filter drinks by category" value={categoryFilter} onChange={setCategoryFilter} className="h-10 max-w-40 rounded-full border border-[#e7ebe5] bg-white px-3 text-xs text-[#5e7367] outline-none" options={[{ value: 'All categories', label: 'All categories' }, ...drinkCategories.map((category) => ({ value: category, label: category }))]} />
            </div>
          </div>

          {drinksQuery.isError && <p role="alert" className="m-4 rounded-xl bg-[#fff1ed] px-4 py-3 text-xs text-[#9b5140]">Couldn’t load drinks: {drinksQuery.error.message}</p>}
          {drinksQuery.isLoading ? <div className="grid min-h-44 place-items-center text-sm text-[#85958b]"><span className="inline-flex items-center gap-2"><LoaderCircle size={16} className="animate-spin" />Loading drinks…</span></div>
            : filteredDrinks.length === 0 ? <div className="grid min-h-64 place-items-center px-6 py-10 text-center"><div><span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#edf4ed] text-[#5b9270]"><ImageIcon size={20} /></span><h3 className="mt-3 text-sm font-semibold text-[#42634f]">{query || categoryFilter !== 'All categories' ? 'No matching drinks' : 'Your menu is empty'}</h3><p className="mt-1 max-w-xs text-xs leading-5 text-[#899990]">{query || categoryFilter !== 'All categories' ? 'Try a different search or category.' : 'Add your first real drink to start building the storefront menu.'}</p>{!query && categoryFilter === 'All categories' && <button onClick={startNewDrink} className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#176b3a] px-4 py-2.5 text-xs font-medium text-white"><CirclePlus size={15} />Add a drink</button>}</div></div>
            : <div className="grid gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3">
              {filteredDrinks.map((drink) => <article key={drink.id} className="flex min-w-0 flex-col rounded-2xl border border-[#edf0ea] bg-[#fffefa] p-3.5 transition hover:border-[#d9e5da] hover:shadow-[0_8px_24px_rgba(41,75,60,.06)]">
                <div className="flex items-start gap-3">
                  <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-2xl bg-[#edf3eb] text-[#75a081]">{drink.image_path ? <DrinkImage path={drink.image_path} alt="" className="h-full w-full object-cover" /> : <ImageIcon size={19} />}</div>
                  <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="truncate text-sm font-semibold text-[#314c35]">{drink.name}</h3><span className={`rounded-full px-2 py-0.5 text-[9px] font-medium ${drink.is_available ? 'bg-[#eaf4eb] text-[#4d805d]' : 'bg-[#f2f2ef] text-[#869087]'}`}>{drink.is_available ? 'Available' : 'Hidden'}</span>{drink.show_on_homepage && <span className="rounded-full bg-[#f8f0da] px-2 py-0.5 text-[9px] font-medium text-[#92733c]">Homepage</span>}</div><p className="mt-1 line-clamp-2 text-[11px] text-[#89978e]">{drink.category}{drink.description ? ` · ${drink.description}` : ''}</p></div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#edf0ea] pt-3"><p className="text-xs font-semibold text-[#506c59]">{drink.packaging_options?.length ? drink.packaging_options.map((option) => `${option.name} ${currency(option.price_ugx)}`).join(' · ') : drink.has_sizes && drink.large_price_ugx != null ? `Standard ${currency(drink.price_ugx)} · Large ${currency(drink.large_price_ugx)}` : currency(drink.price_ugx)}</p><div className="flex shrink-0 items-center gap-1"><button type="button" onClick={() => availabilityMutation.mutate({ id: drink.id, available: !drink.is_available })} title={drink.is_available ? 'Hide from storefront' : 'Show from storefront'} aria-label={drink.is_available ? 'Hide drink' : 'Show drink'} className="grid size-10 place-items-center rounded-full text-[#788b7e] transition hover:bg-[#eff4ee] hover:text-[#176b3a]">{drink.is_available ? <Check size={15} /> : <X size={15} />}</button><button type="button" onClick={() => startEdit(drink)} title={`Edit ${drink.name}`} aria-label={`Edit ${drink.name}`} className="grid size-10 place-items-center rounded-full text-[#788b7e] transition hover:bg-[#eff4ee] hover:text-[#176b3a]"><Pencil size={16} /></button><button type="button" onClick={() => setDrinkToDelete(drink)} title={`Remove ${drink.name}`} aria-label={`Remove ${drink.name}`} className="grid size-10 place-items-center rounded-full text-[#a18a83] transition hover:bg-[#fff0ec] hover:text-[#a44f3b]"><Trash2 size={15} /></button></div></div>
              </article>)}
            </div>}
        </section>

        {(notice || availabilityMutation.isError || deleteMutation.isError) && <p role="status" className="mt-4 rounded-xl bg-[#edf5ed] px-4 py-3 text-xs text-[#4f7758]">{notice || availabilityMutation.error?.message || deleteMutation.error?.message}</p>}
        <p className="mt-5 text-center text-[11px] text-[#a0aaa3]">Drink details and photos are saved in your Supabase project.</p>
      </main>
      <ConfirmDialog open={Boolean(drinkToDelete)} eyebrow="Menu inventory" title="Remove this drink?" description={drinkToDelete ? `${drinkToDelete.name} will be removed from your menu and storefront.` : ''} confirmLabel="Remove drink" cancelLabel="Keep drink" onConfirm={() => { if (drinkToDelete) deleteMutation.mutate(drinkToDelete); setDrinkToDelete(null) }} onClose={() => setDrinkToDelete(null)} />
      <FloatingNav active="home" />
    </div>
  )
}

async function fetchCatalogAdminAccess() {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  const user = data.session?.user
  return { signedIn: Boolean(user), isAdmin: user?.app_metadata?.role === 'admin' }
}

export default function AdminPage() {
  const accessQuery = useQuery({ queryKey: ['catalog-admin-access'], queryFn: fetchCatalogAdminAccess, retry: false })

  if (accessQuery.isLoading) return <div className="grid min-h-screen place-items-center bg-[#fffbf4] px-5 pb-28 text-sm text-[#899990]">Checking administrator access…<FloatingNav active="home" /></div>

  if (accessQuery.isError || !accessQuery.data?.isAdmin) {
    const signedIn = accessQuery.data?.signedIn ?? false
    return <div className="min-h-screen bg-[#fffbf4] px-5 pb-32 text-[#263d32] sm:px-8"><main className="mx-auto max-w-[720px] pt-20 sm:pt-28"><section className="rounded-[26px] border border-[#e9ece5] bg-white p-7 sm:p-10"><p className="text-xs font-medium uppercase tracking-[.15em] text-[#83a18d]">Store management</p><h1 className="mt-2 font-heading text-2xl font-semibold text-[#214b31]">Administrator access required</h1><p className="mt-2 text-sm leading-6 text-[#89978e]">{accessQuery.isError ? accessQuery.error.message : signedIn ? 'This account does not have the store administrator role.' : 'Sign in with the administrator account to manage drinks and store settings.'}</p><div className="mt-5 flex flex-wrap gap-2"><a href={signedIn ? '/profile' : '/signup'} className="inline-flex rounded-full bg-[#176b3a] px-5 py-3 text-xs font-semibold text-white">{signedIn ? 'Back to profile' : 'Sign in'}</a><a href="/" className="inline-flex rounded-full border border-[#e4e9e2] bg-white px-5 py-3 text-xs font-medium text-[#587064]">Back to menu</a></div></section></main><FloatingNav active="home" /></div>
  }

  return <AdminCatalogPageContent />
}
