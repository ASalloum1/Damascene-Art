import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/global.css'
import App from './App.jsx'

const protoParam = import.meta.env.DEV ? new URLSearchParams(location.search).get('prototype') : null
const isPrototypeRoute = import.meta.env.DEV && (
  protoParam === 'manager-home'
  || protoParam === 'treasury-withdrawal'
  || location.pathname.endsWith('/prototype/manager-home')
  || location.pathname.endsWith('/prototype/treasury-withdrawal')
)
const Prototype = isPrototypeRoute
  ? lazy(() => import('./pages/ManagerHomePrototype.jsx'))
  : null

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {Prototype ? <Suspense fallback={<p>جارٍ فتح النموذج…</p>}><Prototype /></Suspense> : <App />}
  </StrictMode>,
)
