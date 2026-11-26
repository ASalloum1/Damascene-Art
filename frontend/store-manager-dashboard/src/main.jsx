import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/global.css'
import App from './App.jsx'
const protoParam = import.meta.env.DEV ? new URLSearchParams(location.search).get('prototype') : null
const Prototype = (
  protoParam === 'product-management' ||
  protoParam === 'restock-review' ||
  protoParam === 'qr-phone-pairing'
)
  ? lazy(() => import('./pages/ProductsManagementIntegrationPrototype.jsx'))
  : protoParam === 'qr-phone-scanner'
    ? lazy(() => import('./pages/EmployeePhoneScannerStandalonePage.jsx'))
    : null

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {Prototype ? <Suspense fallback={<p>عم نفتح المعاينة…</p>}><Prototype /></Suspense> : <App />}
  </StrictMode>,
)
