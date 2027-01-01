import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { supabase } from './lib/supabase'
import JuiceLoader from './components/JuiceLoader'
import PullToRefresh from './components/PullToRefresh'
import ThemeOnboardingSheet from './components/ThemeOnboardingSheet'

const loadApp = () => import('./App.tsx')
const loadAdminPage = () => import('./AdminPage.tsx')
const loadAdminSettingsPage = () => import('./AdminSettingsPage.tsx')
const loadCartPage = () => import('./CartPage.tsx')
const loadCheckoutPage = () => import('./CheckoutPage.tsx')
const loadSignUpPage = () => import('./SignUpPage.tsx')
const loadOrderConfirmationPage = () => import('./OrderConfirmationPage.tsx')
const loadAdminOrdersPage = () => import('./AdminOrdersPage.tsx')
const loadAdminOrderDetailsPage = () => import('./AdminOrderDetailsPage.tsx')
const loadAdminNotificationsPage = () => import('./AdminNotificationsPage.tsx')
const loadProfilePage = () => import('./ProfilePage.tsx')
const loadMyOrdersPage = () => import('./MyOrdersPage.tsx')

const App = lazy(loadApp)
const AdminPage = lazy(loadAdminPage)
const AdminSettingsPage = lazy(loadAdminSettingsPage)
const CartPage = lazy(loadCartPage)
const CheckoutPage = lazy(loadCheckoutPage)
const SignUpPage = lazy(loadSignUpPage)
const OrderConfirmationPage = lazy(loadOrderConfirmationPage)
const AdminOrdersPage = lazy(loadAdminOrdersPage)
const AdminOrderDetailsPage = lazy(loadAdminOrderDetailsPage)
const AdminNotificationsPage = lazy(loadAdminNotificationsPage)
const ProfilePage = lazy(loadProfilePage)
const MyOrdersPage = lazy(loadMyOrdersPage)

class RouteErrorBoundary extends Component<{ children: ReactNode; routeKey: string }, { failed: boolean }> {
  state = { failed: false }

  private recoveryKey(routeKey: string) {
    return `immy-route-recovery:${routeKey}`
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidUpdate(previousProps: Readonly<{ children: ReactNode; routeKey: string }>) {
    if (previousProps.routeKey !== this.props.routeKey) {
      try { window.sessionStorage.removeItem(this.recoveryKey(previousProps.routeKey)) } catch { /* storage may be unavailable */ }
      if (this.state.failed) this.setState({ failed: false })
    }
  }

  componentDidMount() {
    if (!this.state.failed) {
      try { window.sessionStorage.removeItem(this.recoveryKey(this.props.routeKey)) } catch { /* storage may be unavailable */ }
    }
  }

  componentDidCatch(error: Error) {
    console.error('Immy Drinks route failed to render:', error)
    const key = this.recoveryKey(this.props.routeKey)
    try {
      if (window.sessionStorage.getItem(key) !== 'retried') {
        window.sessionStorage.setItem(key, 'retried')
        window.location.reload()
      }
    } catch { /* show the recovery screen when storage is unavailable */ }
  }

  render() {
    if (this.state.failed) {
      return <main role="alert" className="grid min-h-dvh place-content-center gap-3 bg-[#fffbf4] px-6 pb-28 text-center text-[#314c35]">
        <h1 className="font-heading text-xl font-semibold">We couldn’t open this page</h1>
        <p className="text-sm text-[#71857a]">We tried reopening it automatically. Check your connection and try again.</p>
        <button type="button" onClick={() => {
          try { window.sessionStorage.removeItem(this.recoveryKey(this.props.routeKey)) } catch { /* storage may be unavailable */ }
          window.location.reload()
        }} className="mx-auto mt-2 rounded-full bg-[#176b3a] px-5 py-3 text-sm font-semibold text-white">Try again</button>
      </main>
    }
    return this.props.children
  }
}

const prefetchedPaths = new Set<string>()
function prefetchRoute(pathname: string) {
  const normalized = pathname.replace(/\/$/, '') || '/'
  if (prefetchedPaths.has(normalized)) return
  prefetchedPaths.add(normalized)
  if (normalized === '/') void loadApp()
  else if (normalized === '/cart') void loadCartPage()
  else if (normalized === '/checkout') void loadCheckoutPage()
  else if (normalized === '/orders') void loadMyOrdersPage()
  else if (normalized === '/profile') void loadProfilePage()
  else if (normalized === '/admin') void loadAdminPage()
  else if (normalized === '/admin/orders') void loadAdminOrdersPage()
  else if (normalized === '/admin/notifications') void loadAdminNotificationsPage()
}

const readPath = () => window.location.pathname.replace(/\/$/, '') || '/'

function fallbackPath(path: string) {
  if (path.startsWith('/admin/orders/')) return '/admin/orders'
  if (path === '/checkout') return '/cart'
  if (path === '/order-confirmation') return '/orders'
  return '/'
}

export default function ApplicationRoutes() {
  const [currentPath, setCurrentPath] = useState(readPath)
  const [drinkShuffleSeed, setDrinkShuffleSeed] = useState(() => Math.random().toString(36).slice(2))
  const isAuthPage = currentPath === '/signup'
  const [authorized, setAuthorized] = useState(false)

  useEffect(() => {
    const initialPath = readPath()
    if (!window.history.state?.immyDrinksRoute) {
      const initialUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`
      if (initialPath !== '/' && initialPath !== '/signup') {
        window.history.replaceState({ immyDrinksRoute: true, fallback: true }, '', fallbackPath(initialPath))
        window.history.pushState({ immyDrinksRoute: true }, '', initialUrl)
      } else {
        window.history.replaceState({ immyDrinksRoute: true }, '', initialUrl)
      }
    }
    const handlePopState = () => setCurrentPath(readPath())
    const handleClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const target = event.target
      if (!(target instanceof Element)) return
      const link = target.closest<HTMLAnchorElement>('a[href]')
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return
      const destination = new URL(link.href, window.location.href)
      if (destination.origin !== window.location.origin) return
      if (destination.pathname === window.location.pathname && destination.hash) return
      // Admin settings is a dedicated route and should also work when opened
      // directly from a deep link on static hosts such as Cloudflare Pages.
      if (destination.pathname.replace(/\/$/, '') === '/admin/settings' || destination.pathname.startsWith('/admin/orders/')) return
      event.preventDefault()
      window.history.pushState({ immyDrinksRoute: true }, '', destination)
      setCurrentPath(readPath())
      if (destination.hash && destination.pathname === window.location.pathname) {
        requestAnimationFrame(() => document.querySelector(destination.hash)?.scrollIntoView({ behavior: 'smooth' }))
      } else {
        window.scrollTo({ top: 0, behavior: 'auto' })
      }
    }

    const handlePrefetch = (event: Event) => {
      const target = event.target
      if (!(target instanceof Element)) return
      const link = target.closest<HTMLAnchorElement>('a[href]')
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return
      const destination = new URL(link.href, window.location.href)
      if (destination.origin !== window.location.origin) return
      prefetchRoute(destination.pathname)
    }

    window.addEventListener('popstate', handlePopState)
    document.addEventListener('click', handleClick)
    document.addEventListener('mouseover', handlePrefetch, { passive: true })
    document.addEventListener('touchstart', handlePrefetch, { passive: true })
    return () => {
      window.removeEventListener('popstate', handlePopState)
      document.removeEventListener('click', handleClick)
      document.removeEventListener('mouseover', handlePrefetch)
      document.removeEventListener('touchstart', handlePrefetch)
    }
  }, [])

  useEffect(() => {
    if (isAuthPage) return
    let active = true
    let redirecting = false
    const goToAuth = (preserveDestination = true) => {
      if (redirecting) return
      redirecting = true
      const next = `${window.location.pathname}${window.location.search}${window.location.hash}`
      window.location.replace(preserveDestination ? `/signup?next=${encodeURIComponent(next)}` : '/signup')
    }

    if (!supabase) {
      goToAuth()
      return () => { active = false }
    }

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return
      if (session) setAuthorized(true)
      else if (event === 'SIGNED_OUT') goToAuth(false)
    })
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return
      if (error || !data.session) goToAuth()
      else setAuthorized(true)
    }).catch(goToAuth)

    return () => {
      active = false
      authListener.subscription.unsubscribe()
    }
  }, [isAuthPage])

  const page = isAuthPage ? <SignUpPage />
    : currentPath.startsWith('/admin/orders/') ? <AdminOrderDetailsPage />
      : currentPath === '/admin/orders' ? <AdminOrdersPage />
      : currentPath === '/admin/notifications' ? <AdminNotificationsPage />
      : currentPath === '/admin/settings' ? <AdminSettingsPage />
      : currentPath === '/admin' ? <AdminPage />
        : currentPath === '/orders' ? <MyOrdersPage />
          : currentPath === '/profile' ? <ProfilePage />
            : currentPath === '/cart' ? <CartPage />
              : currentPath === '/checkout' ? <CheckoutPage />
                : currentPath === '/order-confirmation' ? <OrderConfirmationPage />
                : currentPath === '/' ? <App shuffleSeed={drinkShuffleSeed} />
                  : <main className="grid min-h-screen place-content-center gap-4 bg-[#fffbf4] px-6 text-center text-[#314c35]">
                    <h1 className="font-heading text-2xl font-semibold">Page not found</h1>
                    <p className="text-sm">This page could not be found.</p>
                    <a href="/" className="rounded-full bg-[#176b3a] px-5 py-3 text-sm font-semibold text-white">Return home</a>
                  </main>

  if (!isAuthPage && !authorized) return <JuiceLoader message="Checking your account" />

  return <PullToRefresh onRefreshComplete={() => setDrinkShuffleSeed(Math.random().toString(36).slice(2))}>
    <Suspense fallback={<JuiceLoader />}>
      <RouteErrorBoundary routeKey={currentPath}>
        <AnimatePresence mode="popLayout" initial={false}>
          <m.div
            key={currentPath}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            {page}
          </m.div>
        </AnimatePresence>
      </RouteErrorBoundary>
    </Suspense>
    {!isAuthPage && authorized && <ThemeOnboardingSheet />}
  </PullToRefresh>
}
