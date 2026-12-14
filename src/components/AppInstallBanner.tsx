import { useEffect, useState } from 'react'
import { Download, Share, X } from 'lucide-react'

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches
    || ('standalone' in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
}

export default function AppInstallBanner() {
  const [visible, setVisible] = useState(() => !isStandalone())
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [showInstructions, setShowInstructions] = useState(false)
  const [isIOS, setIsIOS] = useState(false)

  useEffect(() => {
    setIsIOS(/iphone|ipad|ipod/i.test(navigator.userAgent))
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    const handleInstalled = () => {
      setVisible(false)
      setInstallPrompt(null)
    }
    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  async function install() {
    if (!installPrompt) {
      setShowInstructions(true)
      return
    }
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    setInstallPrompt(null)
    if (choice.outcome === 'accepted') setVisible(false)
    else setShowInstructions(true)
  }

  if (!visible) return null

  return <aside role="region" aria-label="Install Immy Drinks" className="fixed inset-x-3 top-3 z-[80] mx-auto flex max-w-lg items-start gap-3 rounded-2xl border border-[#dce8dd] bg-[#fffdf8]/[.98] p-3.5 text-[#314c35] shadow-[0_12px_40px_rgba(34,65,47,.2)] backdrop-blur-xl sm:inset-x-5 sm:p-4">
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e8f2e8] text-[#176b3a]"><Download size={19} /></span>
    <div className="min-w-0 flex-1">
      <p className="text-sm font-semibold">Install Immy Drinks</p>
      <p className="mt-0.5 text-xs leading-5 text-[#718278]">Add the app to your home screen for quick access and order updates.</p>
      {showInstructions && <p role="status" className="mt-2 rounded-lg bg-[#f1f5ef] px-2.5 py-2 text-[11px] leading-5 text-[#526b5b]">{isIOS ? <>Tap <Share size={12} className="mx-0.5 inline" /> Share, then choose <strong>Add to Home Screen</strong>.</> : <>Open your browser menu and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</>}</p>}
    </div>
    <button type="button" onClick={() => void install()} className="shrink-0 rounded-full bg-[#176b3a] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#12542e]">Install</button>
    <button type="button" onClick={() => setVisible(false)} aria-label="Dismiss install banner" className="grid size-8 shrink-0 place-items-center rounded-full text-[#718278] transition hover:bg-[#eef2eb]"><X size={16} /></button>
  </aside>
}
