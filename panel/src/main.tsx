import {StrictMode} from 'react'
import {createRoot} from 'react-dom/client'
import {AuthProvider} from '@/app/providers/AuthProvider'
import {BusyProvider} from '@/app/providers/BusyProvider'
import {PreferenceSync} from '@/app/providers/PreferenceSync'
import {ThemeProvider} from '@/app/providers/ThemeProvider'
import {WorkspaceProvider} from '@/app/providers/WorkspaceProvider'
import {AppRouter} from '@/app/router/router'
import {LoadingOverlay} from '@/components/shared/LoadingOverlay'
import {Toaster} from '@/components/ui/sonner'
import '@/lib/i18n'
import '@/styles/index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <BusyProvider>
        <AuthProvider>
          <PreferenceSync />
          <WorkspaceProvider>
            <AppRouter />
            <LoadingOverlay />
            <Toaster />
          </WorkspaceProvider>
        </AuthProvider>
      </BusyProvider>
    </ThemeProvider>
  </StrictMode>,
)
