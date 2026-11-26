// Standalone Employee Personal Phone QR Scanner route (?prototype=qr-phone-scanner)
// Renders the lightweight 390x844 pos:scan-only screen with live BroadcastChannel sync
// to any open Laptop POS A tab, or standalone interactive simulation when opened directly.
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Globe, Moon, Sun } from 'lucide-react';
import EmployeePhoneScannerPrototype from './EmployeePhoneScannerPrototype.jsx';
import { displayName, displaySite, qrCodeFor } from './qrLabelPrototypeUtils.jsx';
import {
  PAIRING_VALIDITY_DAYS,
  createSyncBridge,
  readSyncSnapshot,
} from './phonePairingPrototypeState.js';
import qrStyles from './QrPosLabelsPrototype.module.css';
import styles from './PhonePairingPrototype.module.css';

const FALLBACK_PRODUCTS = [
  { id: 'DA-518', name: 'صندوق موزاييك يدوي', stock: 5 },
  { id: 'DA-409', name: 'صينية نحاس محفورة', stock: 4 },
  { id: 'DA-312', name: 'مزهرية زجاج منفوخ', stock: 3 },
  { id: 'DA-205', name: 'طاولة زهر مطعّمة', stock: 6 },
];

function readInitialTheme() {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export default function EmployeePhoneScannerStandalonePage() {
  const [lang, setLang] = useState(() => (new URLSearchParams(window.location.search).get('lang') === 'en' ? 'en' : 'ar'));
  const [theme, setTheme] = useState(() => {
    const param = new URLSearchParams(window.location.search).get('theme');
    return param === 'dark' || param === 'light' ? param : readInitialTheme();
  });
  const [snapshot, setSnapshot] = useState(() => readSyncSnapshot());
  const [localPhone, setLocalPhone] = useState(() => ({
    id: 'phone-standalone-1',
    autoName: 'iPhone 15 · Safari',
    nickname: 'هاتف أحمد',
    pairedAt: Date.now(),
    expiresAt: Date.now() + PAIRING_VALIDITY_DAYS * 24 * 60 * 60 * 1000,
    lastScanAt: null,
    scanCount: 0,
    cameraPaused: false,
    pauseReason: 'manual',
  }));
  const [localCart, setLocalCart] = useState({});
  const bridgeRef = useRef(null);

  const isEn = lang === 'en';

  useEffect(() => {
    document.body.dataset.theme = theme;
    return () => { delete document.body.dataset.theme; };
  }, [theme]);

  useEffect(() => {
    document.documentElement.dir = isEn ? 'ltr' : 'rtl';
    document.documentElement.lang = lang;
    document.title = isEn
      ? 'Damascene Art: Employee QR Scanner'
      : 'الفن الدمشقي: قارئ QR على هاتف الموظف';
  }, [lang, isEn]);

  useEffect(() => {
    const bridge = createSyncBridge((msg) => {
      if (msg?.type === 'snapshot' && msg.payload) {
        setSnapshot(msg.payload);
      }
    });
    bridgeRef.current = bridge;
    bridge.post({ type: 'request_snapshot' });
    return () => bridge.close();
  }, []);

  const products = snapshot?.products?.length ? snapshot.products : FALLBACK_PRODUCTS;
  const pairedPhones = snapshot ? snapshot.pairedPhones : (localPhone ? [localPhone] : []);
  const activePhoneId = snapshot?.activePreviewPhoneId || pairedPhones[0]?.id || null;
  const laptopReadiness = snapshot?.laptopReadiness || 'ready';
  const cartQuantities = snapshot?.cartQuantities || localCart;
  const locationName = displaySite('الميدان', lang);

  function handleScan(phoneId, code) {
    if (snapshot) {
      bridgeRef.current?.post({ type: 'phone_scan', phoneId, code });
    }
    if (laptopReadiness !== 'ready') {
      return { status: 'not_ready', readiness: laptopReadiness };
    }
    const normalized = String(code).trim().toUpperCase().replace(/^QR-/, '');
    const product = products.find((p) => p.id.toUpperCase() === normalized || qrCodeFor(p.id).toUpperCase() === `QR-${normalized}`);
    if (!product) {
      return { status: 'not_found' };
    }
    const currentQty = cartQuantities[product.id] || 0;
    const available = product.stock || 0;
    if (currentQty >= available) {
      return { status: 'stock_limit', productName: displayName(product, lang), available, quantity: currentQty };
    }
    const nextQty = currentQty + 1;
    if (snapshot) {
      setSnapshot((prev) => (prev ? {
        ...prev,
        cartQuantities: { ...(prev.cartQuantities || {}), [product.id]: nextQty },
        pairedPhones: (prev.pairedPhones || []).map((p) => (
          p.id === phoneId ? { ...p, lastScanAt: Date.now(), scanCount: (p.scanCount || 0) + 1 } : p
        )),
      } : prev));
    } else {
      setLocalCart((prev) => ({ ...prev, [product.id]: nextQty }));
      setLocalPhone((prev) => (prev ? { ...prev, lastScanAt: Date.now(), scanCount: prev.scanCount + 1 } : prev));
    }
    return {
      status: currentQty > 0 ? 'incremented' : 'added',
      productName: displayName(product, lang),
      quantity: nextQty,
    };
  }

  function handleToggleCameraPause(phoneId, paused, reason) {
    if (snapshot) {
      bridgeRef.current?.post({ type: 'phone_pause', phoneId, paused, reason });
      setSnapshot((prev) => (prev ? {
        ...prev,
        pairedPhones: (prev.pairedPhones || []).map((p) => (
          p.id === phoneId ? { ...p, cameraPaused: paused, pauseReason: reason } : p
        )),
      } : prev));
    } else {
      setLocalPhone((prev) => (prev ? { ...prev, cameraPaused: paused, pauseReason: reason } : prev));
    }
  }

  function handleEndPairing(phoneId) {
    if (snapshot) {
      bridgeRef.current?.post({ type: 'phone_unpair', phoneId });
      setSnapshot((prev) => {
        if (!prev) return prev;
        const nextPhones = (prev.pairedPhones || []).filter((p) => p.id !== phoneId);
        return {
          ...prev,
          pairedPhones: nextPhones,
          activePreviewPhoneId: nextPhones[0]?.id || null,
        };
      });
    } else {
      setLocalPhone(null);
    }
  }

  return (
    <div className={`${qrStyles.prototypeRoot} ${styles.standalonePage}`} data-theme={theme} dir={isEn ? 'ltr' : 'rtl'}>
      <div className={styles.standaloneTopControls}>
        <a
          href="/?prototype=qr-phone-pairing"
          className={qrStyles.controlPill}
          style={{ textDecoration: 'none' }}
        >
          {isEn ? <ArrowLeft size={14} aria-hidden="true" /> : <ArrowRight size={14} aria-hidden="true" />}
          <span>{isEn ? 'Laptop POS A' : 'شاشة اللابتوب'}</span>
        </a>
        <div className={qrStyles.topbarControls}>
          <button
            type="button"
            className={qrStyles.controlPill}
            onClick={() => setLang((c) => (c === 'ar' ? 'en' : 'ar'))}
            aria-label={isEn ? 'Switch language to Arabic' : 'التبديل إلى الإنكليزية'}
          >
            <Globe size={14} aria-hidden="true" />
            <span>{isEn ? 'العربية' : 'English'}</span>
          </button>
          <button
            type="button"
            className={qrStyles.controlPill}
            onClick={() => setTheme((c) => (c === 'light' ? 'dark' : 'light'))}
            aria-label={isEn ? 'Toggle light/dark theme' : 'تبديل المظهر الفاتح والداكن'}
          >
            {theme === 'dark' ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
            <span>{theme === 'dark' ? (isEn ? 'Light' : 'فاتح') : (isEn ? 'Dark' : 'داكن')}</span>
          </button>
        </div>
      </div>

      <EmployeePhoneScannerPrototype
        lang={lang}
        locationName={locationName}
        products={products}
        pairedPhones={pairedPhones}
        activePhoneId={activePhoneId}
        laptopReadiness={laptopReadiness}
        onScanFromPhone={handleScan}
        onToggleCameraPause={handleToggleCameraPause}
        onEndPairing={handleEndPairing}
        onRequestPairFromLaptop={() => {
          window.location.href = '/?prototype=qr-phone-pairing';
        }}
        cartQuantities={cartQuantities}
        standalone
      />
    </div>
  );
}
