import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { clearLegacyBrowserCredentials } from '../../shared/legacyBrowserCredentials.mjs'
import '../../shared/fonts/plexArabic.js'
import './styles/tokens.css'
import './styles/global.css'
import '../../shared/staffDialogHeader.css'
import '../../shared/staffModal.css'
import App from './App.jsx'

clearLegacyBrowserCredentials()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
