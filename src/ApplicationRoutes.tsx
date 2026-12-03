import { useEffect, useState } from 'react'
import App from './App.tsx'
import AdminPage from './AdminPage.tsx'
import CartPage from './CartPage.tsx'
import CheckoutPage from './CheckoutPage.tsx'
import SignUpPage from './SignUpPage.tsx'
import OrderConfirmationPage from './OrderConfirmationPage.tsx'
import AdminOrdersPage from './AdminOrdersPage.tsx'
import ProfilePage from './ProfilePage.tsx'
import MyOrdersPage from './MyOrdersPage.tsx'
import { supabase } from './lib/supabase'

const currentPath = window.location.pathname.replace(/\/$/, '')

export default function ApplicationRoutes() {
  const isAuthPage = currentPath === '/signup'
  const [authorized, setAuthorized] = useState(isAuthPage)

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

  if (isAuthPage) return <SignUpPage />
  if (!authorized) return <div className="grid min-h-dvh place-items-center bg-[#fffbf4] text-sm text-[#71857a]">Checking your account…</div>

  return currentPath === '/admin/orders' ? <AdminOrdersPage />
    : currentPath === '/admin' ? <AdminPage />
      : currentPath === '/orders' ? <MyOrdersPage />
        : currentPath === '/profile' ? <ProfilePage />
          : currentPath === '/cart' ? <CartPage />
            : currentPath === '/checkout' ? <CheckoutPage />
              : currentPath === '/order-confirmation' ? <OrderConfirmationPage />
                : <App />
}
