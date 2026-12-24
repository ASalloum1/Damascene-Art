import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { clearLegacyBrowserCredentials } from '../../shared/legacyBrowserCredentials.mjs';
import '../../shared/fonts/tajawal.js';
import './styles/tokens.css';
import './styles/global.css';
import { ToastProvider } from './components/Toast.jsx';
import App from './App.jsx';
import { captureGoogleReturn } from './pages/customerAccount/login/googleReturnAddress.js';

clearLegacyBrowserCredentials();
captureGoogleReturn();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </StrictMode>
);
