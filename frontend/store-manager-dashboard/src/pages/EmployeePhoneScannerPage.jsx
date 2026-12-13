import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, Pause, Play, Store, Unlink, Volume2, VolumeX } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import Button from '../components/ui/Button.jsx';
import styles from './PhonePairing.module.css';
import './EmployeePhoneScannerPage.css';
import { usePairingTheme } from './usePairingTheme.js';
import { playScanTone } from '../utils/scanSound.js';
import { createScanPresentation, isStoreLabel, notStoreLabelMessage } from '../utils/scanPresentation.js';
import { getCameraSource, openScannerCamera, rememberSuccessfulCamera } from '../utils/scannerCamera.js';

const TOKEN_KEY = 'damascene-phone-scanner-token';
const retryable = new Set(['NotFoundException', 'ChecksumException', 'FormatException']);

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
    throw error;
  }
  return body;
}

export default function EmployeePhoneScannerPage() {
  const { preferences } = useAuthPreferences();
  usePairingTheme(preferences.theme);
  const english = preferences.language === 'en';
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [device, setDevice] = useState(null);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(!document.hidden);
  const [sound, setSound] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const [feedback, setFeedback] = useState('');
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
    phoneRequest('phone-pairings', null, { method: 'POST', body: { code, label } })
      .then((data) => { localStorage.setItem(TOKEN_KEY, data.token); setToken(data.token); })
      .catch(() => setFeedback(english ? 'Pairing code is invalid or expired.' : 'رمز الاقتران غير صالح أو انتهت صلاحيته.'));
  }, [english]);

  useEffect(() => {
    if (!token) return;
    const refresh = () => {
      if (document.hidden) return;
      phoneRequest('phone/heartbeat', token, { method: 'POST' }).then((data) => { setDevice(data); setPairingError(''); }).catch((error) => {
        console.error('EmployeePhoneScannerPage.heartbeat: failed', { status: error?.status });
        if (error.status === 401) {
          // The grant was revoked or expired: back to the pairing step.
          localStorage.removeItem(TOKEN_KEY); setToken(null); setDevice(null); setFeedback('');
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
    const stop = () => { videoRef.current?.srcObject?.getTracks().forEach((track) => track.stop()); setPaused(true); };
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
      setFeedback(notStoreLabelMessage(english));
      return;
    }
    const requestId = crypto.randomUUID();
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
        if (sequence === feedbackSequenceRef.current) setFeedback(`${result.result.name}: ${result.result.quantity}`);
        navigator.vibrate?.(100);
        if (soundRef.current && window.AudioContext) {
          try {
            unlockAudio();
            if (audioRef.current?.state === 'running') playScanTone(audioRef.current);
          } catch { /* Sound is optional when the browser blocks audio. */ }
        }
      } else if (sequence !== feedbackSequenceRef.current) return;
      else if (result?.result?.outcome === 'stock_limit') {
        setStockAlert(result.result.name || '');
        setFeedback(english ? 'The available stock limit has been reached.' : 'وصلت إلى الكمية المتاحة في الفرع.');
      } else if (result?.result?.outcome === 'not_found') {
        setFeedback(english ? 'No branch product matches this code.' : 'لا يوجد صنف مطابق لهذا الرمز في الفرع.');
      } else {
        setFeedback(english ? 'Waiting for the laptop POS.' : 'بانتظار شاشة البيع على اللابتوب.');
      }
    } catch (error) {
      if (generation !== readerGenerationRef.current || sequence !== feedbackSequenceRef.current) return;
      if (error.status === 401) { localStorage.removeItem(TOKEN_KEY); setToken(null); setDevice(null); }
      setFeedback(english ? 'Scan could not be accepted. Check the laptop POS.' : 'تعذّر قبول المسح، تحقق من شاشة البيع على اللابتوب.');
    }
  }, [english, token, unlockAudio]);

  const scanRef = useRef(scan);
  scanRef.current = scan;
  const paired = Boolean(device);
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

  async function endPairing() {
    try { await phoneRequest('phone', token, { method: 'DELETE' }); }
    catch (error) { if (error.status !== 401) { setFeedback(english ? 'Could not end pairing.' : 'تعذّر إنهاء الربط.'); return; } }
    localStorage.removeItem(TOKEN_KEY); setToken(null); setDevice(null); setConfirm(false);
  }

  function toggleSound() {
    soundRef.current = !soundRef.current;
    setSound(soundRef.current);
    if (soundRef.current) unlockAudio();
  }

  return <section className={`${styles.phoneViewport} ${styles.phoneViewportStandalone} employeePhoneViewport`} dir={english ? 'ltr' : 'rtl'} data-staff-theme={preferences.theme}>
    <header className={styles.phoneHeader}><div className={styles.phoneHeaderPrimary}><h1 className={styles.phoneTitle}>{device?.label || (english ? 'Employee QR Scanner' : 'قارئ QR على هاتف الموظف')}</h1><span className={styles.phoneBranchSub}><Store size={12} />{device?.store_name}</span></div>{device ? <div className={styles.phoneHeaderTools}><span className={`${styles.phoneHeaderStatus} ${!device.ready ? styles.phoneHeaderStatusWarn : paused ? styles.phoneHeaderStatusPaused : ''}`}><span className={styles.phoneHeaderStatusDot} />{!device.ready ? (english ? 'Waiting' : 'بانتظار اللابتوب') : paused ? (english ? 'Paused' : 'متوقف') : (english ? 'Connected' : 'متصل')}</span><button type="button" className={styles.phoneIconBtn} onClick={toggleSound} aria-label={sound ? (english ? 'Mute scan sound' : 'كتم صوت المسح') : (english ? 'Enable scan sound' : 'تفعيل صوت المسح')}>{sound ? <Volume2 size={16} /> : <VolumeX size={16} />}</button></div> : null}</header>
    <div className={`${styles.phoneBody} employeePhoneBody`}>{device ? <><div className={`${styles.cameraStage} employeeCameraStage`}><div className={styles.cameraStageTop}><span className={styles.cameraLivePill}><span className={styles.liveDot} />{paused ? (english ? 'Camera released' : 'الكاميرا متوقفة') : (english ? 'Continuous scan' : 'مسح متتالي')}</span></div><div className="employeeCameraView">{stockAlert ? <div className="employeeStockAlert" role="alert"><AlertTriangle size={21} aria-hidden="true" /><div><strong>{stockAlert}</strong><span>{english ? 'Reached available quantity at this branch' : 'وصلت إلى الكمية المتاحة في هذا الفرع'}</span></div></div> : null}<video ref={videoRef} muted playsInline aria-label={english ? 'Live camera view' : 'عرض الكاميرا المباشر'} /><div className={`${styles.reticleCorners} employeeReticle`} aria-hidden="true"><span /><span /><span /><span /></div></div><div className={styles.viewfinderCaption}><Camera size={16} />{english ? 'Aim at a product QR label' : 'وجّه الكاميرا لملصق الصنف'}</div></div>{cameraError ? <p role="alert">{cameraError}</p> : null}</> : <p>{english ? 'Scan a pairing QR from the laptop to begin.' : 'امسح رمز الاقتران من اللابتوب للبدء.'}</p>}{pairingError || feedback ? <div className={styles.phoneFeedbackBanner} role="status">{pairingError || feedback}</div> : null}</div>
    {device ? <footer className={styles.phoneFooter}>{confirm ? <div className={styles.phoneConfirmUnpair} role="alert"><span>{english ? 'End pairing for this phone?' : 'إنهاء الربط لهذا الهاتف؟'}</span><Button size="sm" variant="danger" onClick={endPairing}>{english ? 'Confirm' : 'تأكيد'}</Button><Button size="sm" variant="outline" onClick={() => setConfirm(false)}>{english ? 'Cancel' : 'تراجع'}</Button></div> : <div className={styles.phoneFooterButtons}><Button className={styles.phonePrimaryControl} size="sm" variant="outline" icon={paused ? Play : Pause} onClick={() => { setCameraError(''); setPaused(!paused); }}>{paused ? (english ? 'Resume scanning' : 'استئناف المسح') : (english ? 'Pause camera' : 'إيقاف الكاميرا مؤقتاً')}</Button><Button className={styles.disconnectBtn} size="sm" variant="outline" icon={Unlink} onClick={() => setConfirm(true)}>{english ? 'End pairing' : 'إنهاء الربط'}</Button></div>}</footer> : null}
  </section>;
}
