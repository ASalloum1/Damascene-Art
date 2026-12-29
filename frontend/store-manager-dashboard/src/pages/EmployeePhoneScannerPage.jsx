import TruncatedValue from '../../../shared/TruncatedValue.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, BatteryCharging, Camera, CameraOff, CheckCircle2, Pause, Play, QrCode, ShieldCheck, Store, Unlink, Volume2, VolumeX, WifiOff, XCircle } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { formatDocumentTitle } from '../../../shared/staffRouter.mjs';
import { staffSession } from '../../../shared/browserStaffSession.mjs';
import { isOnlineManager, isStoreManager } from '../utils/storeApi.js';
import { toLatinNum } from '../utils/formatters.js';
import Button from '../components/ui/Button.jsx';
import ConfirmModal from '../components/ui/ConfirmModal.jsx';
import PosCouponPanel from './PosCouponPanel.jsx';
import DisabledBranchNotice from '../components/DisabledBranchNotice.jsx';
import styles from './PhonePairing.module.css';
import './EmployeePhoneScannerPage.css';
import { usePairingTheme } from './usePairingTheme.js';
import { playScanTone } from '../utils/scanSound.js';
import { createScanPresentation, isStoreLabel, notStoreLabelMessage } from '../utils/scanPresentation.js';
import { getCameraSource, openScannerCamera, rememberSuccessfulCamera } from '../utils/scannerCamera.js';

const TOKEN_KEY = 'damascene-phone-scanner-token';
const retryable = new Set(['NotFoundException', 'ChecksumException', 'FormatException']);
const FEEDBACK_CLASS = { success: styles.feedbackSuccess, warning: styles.feedbackWarning, error: styles.feedbackError };
const FEEDBACK_ICON = { success: CheckCircle2, warning: AlertTriangle, error: XCircle };

/** R-PH (#90) phone banner: a kind-coloured title with one line of detail. */
const note = (kind, title, detail = '') => ({ kind, title, detail });
const storeBusy = (english) => (english ? 'The store is busy right now.' : 'المتجر مشغول الآن.');

function readinessReasonMessage(readiness, lang = 'ar') {
  const isEn = lang === 'en';
  switch (readiness) {
    case 'review':
      return isEn
        ? 'Laptop POS is currently reviewing invoice prices. Finish or return to the invoice before scanning.'
        : 'اللابتوب الآن في مراجعة الأسعار. لم يُضف المنتج: عُد إلى الفاتورة على اللابتوب، ثم أعد المسح.';
    case 'receipt':
      return isEn
        ? 'Laptop POS is displaying a printed receipt. Start a new sale on the laptop before scanning.'
        : 'شاشة اللابتوب تعرض إيصال الفاتورة حالياً. ابدأ بيعاً جديداً على اللابتوب قبل المسح.';
    case 'confirmed':
      return isEn
        ? 'The previous sale is already confirmed. Start a new sale on the laptop to continue scanning.'
        : 'تم تثبيت الفاتورة السابقة على اللابتوب. اضغط «بيع جديد» هناك قبل مسح منتجات جديدة.';
    case 'away':
      return isEn
        ? 'Point of Sale is not open on the laptop. Open it before scanning.'
        : 'شاشة «البيع الحضوري» غير مفتوحة على اللابتوب حالياً. افتح شاشة البيع أولاً ثم أعد المسح.';
    case 'logged_out':
      return isEn
        ? 'Laptop session is signed out. Your 7-day pairing stays saved, and scanning resumes once the manager signs in and opens POS.'
        : 'سُجّل الخروج من اللابتوب. يبقى هاتفك مربوطاً، ويعود المسح بعد تسجيل الدخول وفتح «بيع حضوري».';
    case 'offline':
      return isEn
        ? 'The laptop has lost its live connection. Wait for it to reconnect before scanning.'
        : 'انقطع اتصال اللابتوب بالإنترنت. انتظر حتى يعود، ثم أعد المسح.';
    default:
      return isEn ? 'Waiting for the laptop POS.' : 'بانتظار شاشة البيع على اللابتوب.';
  }
}

function formatClockTime(ts, lang = 'ar') {
  if (!ts) return lang === 'en' ? 'No scans yet' : 'لم يمسح بعد';
  const date = new Date(ts);
  const hours = date.getHours();
  const mins = String(date.getMinutes()).padStart(2, '0');
  const secs = String(date.getSeconds()).padStart(2, '0');
  const h12 = String(hours % 12 || 12).padStart(2, '0');
  const suffix = lang === 'en' ? (hours >= 12 ? 'PM' : 'AM') : (hours >= 12 ? 'م' : 'ص');
  return `${h12}:${mins}:${secs} ${suffix}`;
}

function RecentScans({ scanHistory, lang }) {
  const isEn = lang === 'en';
  return (
    <div className={styles.recentScansBox}>
      <div className={styles.recentScansHeader}>
        <h2 id="recent-scans">{isEn ? 'Recent scans from this phone' : 'آخر المسوحات من هذا الهاتف'}</h2>
        <span>{toLatinNum(scanHistory.length)}</span>
      </div>
      <ul aria-labelledby="recent-scans" className={styles.recentScansList}>
        {scanHistory.map((entry) => (
          <li key={entry.id} className={styles.recentScanRow}>
            <span className={styles.recentScanName}>
              {entry.status === 'ok' ? (
                <CheckCircle2 size={14} className={styles.iconOk} aria-hidden="true" />
              ) : entry.status === 'rejected' ? (
                <XCircle size={14} className={styles.iconErr} aria-hidden="true" />
              ) : (
                <AlertTriangle size={14} className={styles.iconWarn} aria-hidden="true" />
              )}
              <span><bdi>{entry.name}</bdi></span>
            </span>
            <span className={styles.recentScanMeta}>
              {entry.status === 'ok'
                ? (isEn ? `Qty ${toLatinNum(entry.qty)}` : `الكمية ${toLatinNum(entry.qty)}`)
                : entry.note}
              {' · '}
              <span><bdi dir="ltr">{formatClockTime(entry.at, lang)}</bdi></span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

async function automaticDeviceName() {
  // Save just a model or a broad device description. The editable label stays independent.
  try {
    const hints = await navigator.userAgentData?.getHighEntropyValues?.(['model']);
    if (hints?.model?.trim()) return hints.model.trim().slice(0, 80);
  } catch {
    // Pairing also works when client hints are denied.
  }
  const agent = navigator.userAgent;
  const android = agent.match(/Android [^;)]*;\s*(?:[a-z]{2}-[a-z]{2};\s*)?([^;)]+?)(?: Build\/[^;)]*)?[;)]/i);
  const model = android?.[1]?.trim();
  if (model && model !== 'K') return model.slice(0, 80);
  const family = /iPhone/i.test(agent) ? 'iPhone' : /iPad/i.test(agent) ? 'iPad' : /Android/i.test(agent) ? 'Android' : 'Browser';
  const browser = /Firefox|FxiOS/i.test(agent) ? 'Firefox' : /Edg/i.test(agent) ? 'Edge' : /Chrome|CriOS/i.test(agent) ? 'Chrome' : /Safari/i.test(agent) ? 'Safari' : '';
  return browser ? family + ' · ' + browser : family;
}

async function phoneRequest(path, token, options = {}) {
  const response = await fetch(`/api/pos/${path}`, {
    method: options.method || 'GET', credentials: 'omit', cache: 'no-store',
    headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });
  const body = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    const error = new Error('Phone scanner request failed');
    error.status = response.status;
    error.body = body;
    if (path === 'phone/scans' && response.status === 409 && (body?.readiness || body?.message === 'POS is not ready.')) {
      error.readiness = body.readiness || 'unknown';
    }
    throw error;
  }
  return body;
}

export default function EmployeePhoneScannerPage() {
  const { preferences } = useAuthPreferences();
  usePairingTheme(preferences.theme);
  const english = preferences.language === 'en';
  useEffect(() => {
    document.title = formatDocumentTitle(english ? 'Employee QR Scanner' : 'قارئ QR على هاتف الموظف', english ? 'Branch Dashboard' : 'لوحة الفرع', preferences.language);
  }, [english, preferences.language]);
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [device, setDevice] = useState(null);
  const [paused, setPaused] = useState(false);
  const [pauseReason, setPauseReason] = useState('manual');
  const [visible, setVisible] = useState(!document.hidden);
  const [sound, setSound] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [scanHistory, setScanHistory] = useState([]);
  const [scanFeedback, setFeedback] = useState(null);
  // Set while heartbeats fail and cleared by the next one that succeeds; shown instead of scan feedback.
  const [pairingError, setPairingError] = useState('');
  const [stockAlert, setStockAlert] = useState('');
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef(null);
  const presentationRef = useRef(null);
  if (!presentationRef.current) presentationRef.current = createScanPresentation();
  const readerGenerationRef = useRef(0);
  const feedbackSequenceRef = useRef(0);
  const soundRef = useRef(sound);
  const englishRef = useRef(english);
  const audioRef = useRef(null);
  soundRef.current = sound;
  englishRef.current = english;

  const unlockAudio = useCallback(() => {
    if (!soundRef.current || !window.AudioContext) return;
    try {
      const audio = audioRef.current || new window.AudioContext();
      audioRef.current = audio;
      if (audio.state === 'suspended') audio.resume().catch(() => {});
    } catch { /* Audio is optional when unavailable. */ }
  }, []);

  useEffect(() => {
    document.addEventListener('pointerdown', unlockAudio);
    document.addEventListener('keydown', unlockAudio);
    return () => {
      document.removeEventListener('pointerdown', unlockAudio);
      document.removeEventListener('keydown', unlockAudio);
      audioRef.current?.close().catch(() => {});
      audioRef.current = null;
    };
  }, [unlockAudio]);

  useEffect(() => {
    const code = window.location.hash.slice(1);
    if (!code) return;
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    const agent = navigator.userAgent;
    const label = /iPhone/i.test(agent) ? 'iPhone' : /Android/i.test(agent) ? 'Android phone' : (english ? 'Employee phone' : 'هاتف الموظف');
    automaticDeviceName()
      .then((deviceName) => phoneRequest('phone-pairings', null, { method: 'POST', body: { code, label, device_name: deviceName } }))
      .then((data) => { localStorage.setItem(TOKEN_KEY, data.token); setToken(data.token); })
      .catch((error) => setFeedback(error.status === 503
        ? note('warning', storeBusy(english), english ? 'The code still works. Scan it again.' : 'الرمز ما زال صالحاً. امسحه مرة أخرى.')
        : note('error', english ? 'This code does not work or has expired.' : 'هذا الرمز لا يعمل أو انتهت مدته.', english ? 'Open a new code on the laptop and scan it.' : 'افتح رمزاً جديداً على اللابتوب ثم امسحه.')));
  }, [english]);

  useEffect(() => {
    if (!token) return;
    const refresh = () => {
      if (document.hidden) return;
      phoneRequest('phone/heartbeat', token, { method: 'POST' }).then((data) => { setDevice(data); setPairingError(''); }).catch((error) => {
        console.error('EmployeePhoneScannerPage.heartbeat: failed', { status: error?.status });
        if (error.status === 401) {
          // The grant was revoked or expired: back to the pairing step.
          localStorage.removeItem(TOKEN_KEY); setToken(null); setDevice(null); setScanHistory([]); setFeedback(null);
          setPairingError(english ? 'This phone is no longer paired.' : 'انتهى ربط هذا الهاتف.');
          return;
        }
        setPairingError(english ? 'Phone pairing is unavailable.' : 'الربط غير متاح حالياً.');
      });
    };
    refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => window.clearInterval(timer);
  }, [token, english]);

  useEffect(() => {
    const stop = () => { videoRef.current?.srcObject?.getTracks().forEach((track) => track.stop()); setPauseReason('background'); setPaused(true); };
    const onVisibility = () => { setVisible(!document.hidden); if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', stop);
    return () => { document.removeEventListener('visibilitychange', onVisibility); window.removeEventListener('pagehide', stop); };
  }, []);

  const scan = useCallback(async (code) => {
    const normalized = code.trim().toUpperCase();
    const generation = readerGenerationRef.current;
    const sequence = ++feedbackSequenceRef.current;
    setStockAlert('');
    if (!isStoreLabel(normalized)) {
      setFeedback(note('warning', notStoreLabelMessage(english)));
      return;
    }
    const requestId = crypto.randomUUID();
    const at = Date.now();
    const record = (entry) => {
      setScanHistory((previous) => [{ id: requestId, sequence, at, name: normalized, ...entry }, ...previous]
        .sort((a, b) => b.sequence - a.sequence).slice(0, 5));
    };
    const notReady = (reason) => {
      record({ status: 'rejected', note: english ? 'Laptop not ready' : 'اللابتوب غير جاهز' });
      if (sequence === feedbackSequenceRef.current) {
        setFeedback(note('error', english ? 'Laptop POS is not ready' : 'شاشة البيع الحضوري غير جاهزة', readinessReasonMessage(reason, english ? 'en' : 'ar')));
      }
    };
    try {
      await phoneRequest('phone/scans', token, { method: 'POST', body: { request_id: requestId, code: normalized } });
      let result;
      for (let attempt = 0; attempt < 20; attempt++) {
        await new Promise((resolve) => window.setTimeout(resolve, 500));
        result = await phoneRequest(`phone/scans/${requestId}`, token);
        if (result.status !== 'pending') break;
      }
      if (generation !== readerGenerationRef.current) return;
      if (result?.result?.outcome === 'added') {
        record({ name: result.result.name, status: 'ok', qty: result.result.quantity });
        if (sequence === feedbackSequenceRef.current) setFeedback(note('success', english ? <>Added: <bdi>{result.result.name}</bdi></> : <>تمت الإضافة: <bdi>{result.result.name}</bdi></>, english ? `Quantity on laptop invoice: ${result.result.quantity} (${normalized})` : `الكمية في فاتورة اللابتوب: ${result.result.quantity} (${normalized})`));
        navigator.vibrate?.(100);
        if (soundRef.current && window.AudioContext) {
          try {
            unlockAudio();
            if (audioRef.current?.state === 'running') playScanTone(audioRef.current);
          } catch { /* Sound is optional when the browser blocks audio. */ }
        }
      } else if (result?.result?.outcome === 'stock_limit') {
        const limit = toLatinNum(result.result.quantity ?? 0);
        record({ name: result.result.name || normalized, status: 'warn', note: english ? 'Max ' + limit : 'الحد الأقصى ' + limit });
        if (sequence !== feedbackSequenceRef.current) return;
        setStockAlert(result.result.name || '');
        setFeedback(note('warning', english ? 'Branch stock limit reached' : 'بلغت الحد المتاح بالمخزون', english ? <>All available stock of <bdi>{result.result.name || normalized}</bdi> is on the invoice.</> : <>الرصيد المتاح لـ «<bdi>{result.result.name || normalized}</bdi>» مضاف بالكامل للفاتورة.</>));
      } else if (result?.result?.outcome === 'not_found') {
        record({ status: 'warn', note: english ? 'Unknown code' : 'رمز غير معروف' });
        if (sequence !== feedbackSequenceRef.current) return;
        setFeedback(note('warning', english ? 'Item code not found in branch' : 'المنتج غير موجود في هذا الفرع', english ? `Code ${normalized} is not in this branch's catalog.` : `الرمز ${normalized} غير موجود في كتالوج الفرع.`));
      } else {
        notReady();
      }
    } catch (error) {
      if (generation !== readerGenerationRef.current) return;
      if (error.body?.code === 'branch_disabled') {
        setDevice((current) => current && { ...current, ready: false, branch_disabled: true });
        return;
      }
      if (error.readiness) return notReady(error.readiness);
      if (sequence !== feedbackSequenceRef.current) return;
      if (error.status === 401) { localStorage.removeItem(TOKEN_KEY); setToken(null); setDevice(null); setScanHistory([]); }
      setFeedback(error.status === 503
        ? note('warning', storeBusy(english), english ? 'The product was not added. Scan it again.' : 'لم يُضف المنتج. امسحه مرة أخرى.')
        : note('error', english ? 'Scan could not be accepted' : 'تعذّر قبول المسح', english ? 'Check the laptop POS.' : 'تحقق من شاشة البيع على اللابتوب.'));
    }
  }, [english, token, unlockAudio]);

  const scanRef = useRef(scan);
  scanRef.current = scan;
  const paired = Boolean(device && !device.branch_disabled);
  useEffect(() => {
    if (!paired || !token || paused || !visible) return undefined;
    const readerGeneration = readerGenerationRef;
    const presentation = presentationRef.current;
    const generation = ++readerGeneration.current;
    presentationRef.current.resetAbsence();
    let disposed = false;
    let controls;
    const video = videoRef.current;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(englishRef.current ? 'Camera access requires HTTPS.' : 'تتطلب الكاميرا اتصال HTTPS.');
      return undefined;
    }
    import('@zxing/browser').then(({ BrowserQRCodeReader }) => {
      if (disposed) return null;
      return openScannerCamera(navigator.mediaDevices, localStorage, () => !disposed && generation === readerGenerationRef.current).then(async (stream) => {
        if (!stream || disposed || generation !== readerGenerationRef.current) { stream?.getTracks().forEach((track) => track.stop()); return null; }
        const cameraSource = getCameraSource(stream);
        try {
          return await new BrowserQRCodeReader().decodeFromStream(stream, video, (result, error) => {
            if (disposed || generation !== readerGenerationRef.current) return;
            const code = presentationRef.current.observe(result?.getText(), error?.name, performance.now());
            if (code) {
              rememberSuccessfulCamera(localStorage, cameraSource);
              scanRef.current(code);
            } else if (error && !retryable.has(error.name)) setCameraError(englishRef.current ? 'Camera scan failed.' : 'تعذّر المسح بالكاميرا.');
          });
        } catch (error) { stream.getTracks().forEach((track) => track.stop()); throw error; }
      });
    }).then((value) => { if (disposed || generation !== readerGenerationRef.current) value?.stop(); else controls = value; }).catch(() => {
      if (!disposed && generation === readerGenerationRef.current) setCameraError(englishRef.current ? 'Allow camera access and try again.' : 'اسمح بالوصول للكاميرا ثم حاول مجدداً.');
    });
    return () => { disposed = true; readerGeneration.current++; presentation.resetAbsence(); controls?.stop(); video?.srcObject?.getTracks().forEach((track) => track.stop()); };
  }, [paired, token, paused, visible]);

  async function changeCoupon(code) {
    const updated = await phoneRequest('phone/coupon', token, {
      method: 'PUT',
      body: { generation: device.generation, revision: device.revision, coupon_code: code },
    });
    setDevice((current) => current && current.generation === device.generation && current.revision < updated.revision
      ? { ...current, ...updated } : current);
  }

  async function endPairing() {
    setDisconnecting(true);
    try { await phoneRequest('phone', token, { method: 'DELETE' }); }
    catch (error) {
      if (error.status !== 401) {
        setConfirm(false);
        setFeedback(note('error', english ? 'Could not end pairing.' : 'تعذّر إنهاء الربط.'));
        return;
      }
    } finally {
      setDisconnecting(false);
    }
    localStorage.removeItem(TOKEN_KEY); setToken(null); setDevice(null); setScanHistory([]); setConfirm(false); setFeedback(null);
  }

  function toggleSound() {
    soundRef.current = !soundRef.current;
    setSound(soundRef.current);
    if (soundRef.current) unlockAudio();
  }

  async function openPairing() {
    await staffSession.check();
    const { user, status } = staffSession.snapshot();
    if (status === 'ready' && isStoreManager(user) && !isOnlineManager(user)) {
      window.location.assign(import.meta.env.BASE_URL + 'pos#pair-phone');
      return;
    }
    setPairingError('');
    setFeedback(note('warning', english ? 'On the laptop, open Point of Sale and select Pair phone scanner.' : 'على اللابتوب، افتح «بيع حضوري» واختر «ربط الهاتف كقارئ».'));
  }

  const resume = () => { setCameraError(''); setPaused(false); };
  const feedback = pairingError ? note('error', pairingError) : scanFeedback;
  const FeedbackIcon = feedback ? FEEDBACK_ICON[feedback.kind] : null;
  return <section className={`${styles.phoneViewport} ${styles.phoneViewportStandalone} employeePhoneViewport`} dir={english ? 'ltr' : 'rtl'} data-staff-theme={preferences.theme}>
    <header className={styles.phoneHeader}><div className={styles.phoneHeaderPrimary}><h1 className={styles.phoneTitle}>{device?.label ? <TruncatedValue>{device.label}</TruncatedValue> : (english ? 'Employee QR Scanner' : 'قارئ QR على هاتف الموظف')}</h1>{device?.store_name ? <span className={styles.phoneBranchSub}><Store size={12} /><bdi>{device.store_name}</bdi></span> : null}</div>{device ? <div className={styles.phoneHeaderTools}><span className={`${styles.phoneHeaderStatus} ${!device.ready ? styles.phoneHeaderStatusWarn : paused ? styles.phoneHeaderStatusPaused : ''}`}><span className={styles.phoneHeaderStatusDot} />{!device.ready ? (english ? 'Waiting' : 'بانتظار اللابتوب') : paused ? (english ? 'Paused' : 'متوقف') : (english ? 'Connected' : 'متصل')}</span><button type="button" className={styles.phoneIconBtn} onClick={toggleSound} aria-pressed={!sound} aria-label={sound ? (english ? 'Mute scan sound' : 'كتم صوت المسح') : (english ? 'Enable scan sound' : 'تفعيل صوت المسح')}>{sound ? <Volume2 size={16} /> : <VolumeX size={16} />}</button></div> : null}</header>
    <div className={`${styles.phoneBody} employeePhoneBody`}>
      {device?.branch_disabled ? <DisabledBranchNotice /> : device ? <>
        <div className={`${styles.cameraStage} ${paused ? styles.cameraStagePaused : ''} employeeCameraStage`}>
          <div className={styles.cameraStageTop}><span className={styles.cameraLivePill}><span className={`${styles.liveDot} ${paused ? styles.liveDotOff : ''}`} />{paused ? (english ? 'Camera released' : 'الكاميرا متوقفة') : (english ? 'Continuous scan' : 'مسح متتالي')}</span></div>
          {paused ? <div className={styles.cameraPausedOverlay} role="group" aria-label={english ? 'Camera released' : 'الكاميرا متوقفة'}>
            <CameraOff size={28} aria-hidden="true" />
            <strong>{pauseReason === 'background' ? (english ? 'The camera stopped by itself' : 'توقفت الكاميرا وحدها') : (english ? 'Camera paused to save battery' : 'الكاميرا متوقفة مؤقتاً')}</strong>
            <p>{pauseReason === 'background'
              ? (english ? 'It stops when you open another app or lock the screen. The phone stays paired.' : 'تتوقف الكاميرا حين تفتح تطبيقاً آخر أو تقفل الشاشة. يبقى الهاتف مربوطاً.')
              : (english ? 'It is off to save the battery. The phone stays paired.' : 'أُوقفت لتوفير البطارية. يبقى الهاتف مربوطاً.')}</p>
            <Button size="sm" icon={Play} onClick={resume}>{english ? 'Resume Scanning' : 'استئناف المسح'}</Button>
          </div> : null}
          <div className="employeeCameraView" hidden={paused}>{stockAlert ? <div className="employeeStockAlert" role="alert"><AlertTriangle size={21} aria-hidden="true" /><div><strong>{stockAlert}</strong><span>{english ? 'Reached available quantity at this branch' : 'وصلت إلى الكمية المتاحة في هذا الفرع'}</span></div></div> : null}<video ref={videoRef} muted playsInline aria-label={english ? 'Live camera view' : 'عرض الكاميرا المباشر'} /><div className={`${styles.reticleCorners} employeeReticle`} aria-hidden="true"><span /><span /><span /><span /></div></div>
          {paused ? null : <div className={styles.viewfinderCaption}><Camera size={16} />{device.ready ? (english ? 'Aim at a product QR label' : 'وجّه الكاميرا لملصق المنتج') : (english ? 'Camera active, waiting for the laptop POS screen' : 'الكاميرا تعمل بانتظار جاهزية شاشة البيع على اللابتوب')}</div>}
        </div>
        {cameraError ? <p role="alert">{cameraError}</p> : null}
      </> : <div className={styles.unpairedPhoneState}>
        <div className={styles.unpairedIconCircle} aria-hidden="true"><WifiOff size={28} /></div>
        <h2>{english ? 'Phone not paired yet' : 'الهاتف غير مربوط بعد'}</h2>
        <p>{english ? 'On the laptop, open Point of Sale and press “Pair phone scanner”. Then point this phone’s camera at the code that appears.' : 'على اللابتوب افتح «بيع حضوري» واضغط «ربط الهاتف كقارئ»، ثم وجّه كاميرا هذا الهاتف إلى الرمز الذي يظهر.'}</p>
        <ul className={styles.unpairedPoints}>
          <li><ShieldCheck size={15} aria-hidden="true" /><span>{english ? 'It stays paired for 7 days. It scans products and enters a coupon: no prices and no confirming a sale' : 'يبقى مربوطاً 7 أيام. يمسح المنتجات ويُدخل الكوبون: لا أسعار ولا تثبيت بيع'}</span></li>
          <li><BatteryCharging size={15} aria-hidden="true" /><span>{english ? 'The camera stops when you leave the page or lock the screen' : 'تتوقف الكاميرا عند الخروج من الصفحة أو قفل الشاشة'}</span></li>
        </ul>
        <Button fullWidth icon={QrCode} onClick={openPairing}>
          {english ? 'Open the code on the laptop' : 'فتح الرمز على اللابتوب'}
        </Button>
      </div>}
      {feedback ? <div className={`${styles.phoneFeedbackBanner} ${FEEDBACK_CLASS[feedback.kind]}`} role={feedback.kind === 'error' ? 'alert' : 'status'}><div className={styles.feedbackIcon} aria-hidden="true"><FeedbackIcon size={18} /></div><div className={styles.feedbackText}><strong>{feedback.title}</strong>{feedback.detail ? <span>{feedback.detail}</span> : null}</div></div> : null}
      {device?.ready || device?.branch_disabled ? (
        <PosCouponPanel
          disabled={device.branch_disabled}
          key={device.coupon_code ?? 'empty'}
          english={english}
          appliedCoupon={device.coupon_code ? { code: device.coupon_code } : null}
          onChange={changeCoupon}
        />
      ) : null}
      {device && scanHistory.length > 0 ? <RecentScans scanHistory={scanHistory} lang={preferences.language} /> : null}
    </div>
    {device ? <footer className={styles.phoneFooter}><div className={styles.phoneFooterButtons}><Button disabled={device.branch_disabled} className={styles.phonePrimaryControl} size="sm" variant={paused ? 'primary' : 'outline'} icon={paused ? Play : Pause} onClick={() => { if (paused) resume(); else { setPauseReason('manual'); setPaused(true); } }}>{paused ? (english ? 'Resume scanning' : 'استئناف المسح') : (english ? 'Pause camera' : 'إيقاف الكاميرا مؤقتاً')}</Button><Button className={styles.disconnectBtn} size="sm" variant="outline" icon={Unlink} onClick={() => setConfirm(true)}>{english ? 'End pairing' : 'إنهاء الربط'}</Button></div></footer> : null}
    {device && confirm && (
      <ConfirmModal
        isOpen
        focusCancel
        title={english ? 'End pairing' : 'إنهاء الربط'}
        message={english
          ? 'End pairing for this phone? You will need a new QR from the laptop to reconnect.'
          : 'هل تنهي ربط هذا الهاتف؟ لربطه من جديد تمسح رمزاً جديداً من اللابتوب.'}
        confirmLabel={english ? 'Confirm end pairing' : 'تأكيد إنهاء الربط'}
        cancelLabel={english ? 'Cancel' : 'تراجع'}
        loading={disconnecting}
        onClose={() => setConfirm(false)}
        onConfirm={endPairing}
      />
    )}
  </section>;
}
