import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/global.css'
import App from './App.jsx'

const protoParam = import.meta.env.DEV ? new URLSearchParams(location.search).get('prototype') : null
const Prototype = import.meta.env.DEV && (protoParam === 'manager-home' || location.pathname.endsWith('/prototype/manager-home'))
  ? lazy(() => import('./pages/ManagerHomePrototype.jsx'))
  : null

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {Prototype ? <Suspense fallback={<p>جارٍ فتح النموذج…</p>}><Prototype /></Suspense> : <App />}
  </StrictMode>,
)
