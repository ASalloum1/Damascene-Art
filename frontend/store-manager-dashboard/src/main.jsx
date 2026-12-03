import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { clearLegacyBrowserCredentials } from '../../shared/legacyBrowserCredentials.mjs'
import './styles/tokens.css'
import './styles/global.css'
import App from './App.jsx'

clearLegacyBrowserCredentials()

const Prototype = import.meta.env.DEV && location.pathname.endsWith('/prototype/online-order')
  ? lazy(() => import('./pages/OnlineOrderPrototype.jsx')) : null

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {Prototype ? <Suspense fallback={<p>جارٍ فتح النموذج…</p>}><Prototype /></Suspense> : <App />}
  </StrictMode>,
)
