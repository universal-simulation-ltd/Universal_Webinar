// Practice mode (SDK 0.274.0+): must run before anything reads storage.
import '@unisim/sdk/practice-boot'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { UniversalProvider, installBoxStyles, installButtonStyles } from '@unisim/sdk'
import App from './App'
import { UsageTracker } from '@unisim/sdk'
import { AuthProvider } from './lib/auth'
import { I18nRoot } from './i18n'
import './index.css'

console.log(`build: ${import.meta.env.VITE_BUILD_SHA}`)

// Fall back to the REAL public suite project when the platform Supabase env
// vars aren't set at build time (publishable anon key — safe to ship; RLS is the
// security boundary). The previous localhost fallback kept the tree mounted but
// left the SDK on a dead project, so the suite session never resolved and the
// navbar showed no profile/avatar on the deployed site. Env vars override.
const universalConfig = {
  supabaseUrl:
    import.meta.env.VITE_PLATFORM_SUPABASE_URL || 'https://rygfxgalojojppxmhddo.supabase.co',
  supabaseAnonKey:
    import.meta.env.VITE_PLATFORM_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ5Z2Z4Z2Fsb2pvanBweG1oZGRvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg3NTY4MjUsImV4cCI6MjA5NDMzMjgyNX0.hLy_vt9vY_rdPKF3nL32yAuMCD604E3CH5VM7D7CaNE',
  product: 'webinar' as const,
  // The SDK's free Universal ID card after two minutes: never while joining, watching or
  // running a webinar.
  guestPrompt: () => !/\/(w|replay)\//.test(window.location.pathname),
  cookieDomain: import.meta.env.PROD ? '.unisim.co.uk' : undefined,
}

// The suite's key buttons (SDK 0.216, BRANDING.md → Buttons): ui/button.tsx
// maps the shadcn variants onto them. index.css layers Tailwind 3's preflight
// so it can't strip them. Webinar has no tab trays.
installButtonStyles()
// The suite's box marks (BRANDING.md → Boxes), used as class strings
// (u-box u-box--orbit / --key / --frame): the sheet goes in once.
installBoxStyles()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UniversalProvider config={universalConfig}>
      <I18nRoot>
      <UsageTracker />
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'} useTransitions={false}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
      </I18nRoot>
    </UniversalProvider>
  </StrictMode>,
)
