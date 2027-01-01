import { lazy, Suspense, useEffect, useState } from 'react'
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

const readPath = () => window.location.pathname.replace(/\/$/, '') || '/'

export default function ApplicationRoutes() {
  const [currentPath, setCurrentPath] = useState(readPath)
  const [drinkShuffleSeed, setDrinkShuffleSeed] = useState(() => Math.random().toString(36).slice(2))
  const isAuthPage = currentPath === '/signup'
  const [authorized, setAuthorized] = useState(false)

  useEffect(() => {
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

      event.preventDefault()
      window.history.pushState({ ...(window.history.state ?? {}), immyDrinksRoute: true }, '', destination)
      setCurrentPath(readPath())
      if (destination.hash) {
        requestAnimationFrame(() => document.querySelector(destination.hash)?.scrollIntoView({ behavior: 'smooth' }))
      } else {
        window.scrollTo({ top: 0, behavior: 'auto' })
      }
    }

    window.addEventListener('popstate', handlePopState)
    document.addEventListener('click', handleClick)
    return () => {
      window.removeEventListener('popstate', handlePopState)
      document.removeEventListener('click', handleClick)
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
      {page}
    </Suspense>
    {!isAuthPage && authorized && <ThemeOnboardingSheet />}
  </PullToRefresh>
}
