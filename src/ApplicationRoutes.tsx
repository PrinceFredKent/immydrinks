import { lazy, Suspense, useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import JuiceLoader from './components/JuiceLoader'

const App = lazy(() => import('./App.tsx'))
const AdminPage = lazy(() => import('./AdminPage.tsx'))
const AdminSettingsPage = lazy(() => import('./AdminSettingsPage.tsx'))
const CartPage = lazy(() => import('./CartPage.tsx'))
const CheckoutPage = lazy(() => import('./CheckoutPage.tsx'))
const SignUpPage = lazy(() => import('./SignUpPage.tsx'))
const OrderConfirmationPage = lazy(() => import('./OrderConfirmationPage.tsx'))
const AdminOrdersPage = lazy(() => import('./AdminOrdersPage.tsx'))
const AdminOrderDetailsPage = lazy(() => import('./AdminOrderDetailsPage.tsx'))
const AdminNotificationsPage = lazy(() => import('./AdminNotificationsPage.tsx'))
const ProfilePage = lazy(() => import('./ProfilePage.tsx'))
const MyOrdersPage = lazy(() => import('./MyOrdersPage.tsx'))

const readPath = () => window.location.pathname.replace(/\/$/, '') || '/'

function fallbackPath(path: string) {
  if (path.startsWith('/admin/orders/')) return '/admin/orders'
  if (path === '/checkout') return '/cart'
  if (path === '/order-confirmation') return '/orders'
  return '/'
}

export default function ApplicationRoutes() {
  const [currentPath, setCurrentPath] = useState(readPath)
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
                  : <App />

  if (!isAuthPage && !authorized) return <JuiceLoader message="Checking your account" />

  return <Suspense fallback={<JuiceLoader />}>
    <div key={currentPath} className="page-transition">{page}</div>
  </Suspense>
}
