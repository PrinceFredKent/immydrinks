import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react'
import './index.css'
import CartCloudSync from './components/CartCloudSync.tsx'
import ApplicationRoutes from './ApplicationRoutes.tsx'
import AdminNotificationsProvider from './components/AdminNotificationsProvider.tsx'
import AppInstallBanner from './components/AppInstallBanner.tsx'
import Snowfall from './components/Snowfall.tsx'
import { ThemeProvider } from './lib/theme.tsx'

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js')
  })
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <LazyMotion features={domAnimation}>
        <MotionConfig reducedMotion="user">
          <ThemeProvider>
            <AdminNotificationsProvider>
              <CartCloudSync />
              <AppInstallBanner />
              <ApplicationRoutes />
              <Snowfall />
            </AdminNotificationsProvider>
          </ThemeProvider>
        </MotionConfig>
      </LazyMotion>
    </QueryClientProvider>
  </StrictMode>,
)
