import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { clearLegacyBrowserCredentials } from '../../shared/legacyBrowserCredentials.mjs'
import { typeLatinDigits } from '../../shared/latinDigitKeys.mjs'
import '../../shared/fonts/plexArabic.js'
import './styles/tokens.css'
import './styles/global.css'
import '../../shared/staffDialogHeader.css'
import '../../shared/staffModal.css'
import App from './App.jsx'

clearLegacyBrowserCredentials()
typeLatinDigits()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
