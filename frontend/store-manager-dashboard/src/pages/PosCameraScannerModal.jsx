import { useEffect, useRef, useState } from 'react';
import { Camera, CircleAlert, ScanLine } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import styles from './PosCameraScannerModal.module.css';

const RETRYABLE_SCAN_ERRORS = new Set(['NotFoundException', 'ChecksumException', 'FormatException']);

function formatCameraCurrency(amount, english) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return '—';
  const formatted = Number(amount).toLocaleString('en-US');
  return english ? `$${formatted}` : `${formatted} $`;
}

export default function PosCameraScannerModal({ isOpen, onClose, onCode, total, totalUnits, english, theme }) {
  const videoRef = useRef(null);
  const onCodeRef = useRef(onCode);
  const lastCodeRef = useRef('');
  const missingSinceRef = useRef(null);
  const [cameraState, setCameraState] = useState('starting');
  const [message, setMessage] = useState('');
  onCodeRef.current = onCode;

  useEffect(() => {
    if (!isOpen) return undefined;
    let disposed = false;
    let controls;
    const videoElement = videoRef.current;
    lastCodeRef.current = '';
    missingSinceRef.current = null;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraState('unavailable');
        return;
      }

      try {
        const { BrowserQRCodeReader } = await import('@zxing/browser');
        if (disposed) return;
        const reader = new BrowserQRCodeReader();
        controls = await reader.decodeFromVideoDevice(undefined, videoElement, (result, error) => {
          if (error && !RETRYABLE_SCAN_ERRORS.has(error.name)) {
            console.error('PosCameraScannerModal.decode: failed', { name: error.name });
            setCameraState('error');
            return;
          }

          if (!result && error && error.name !== 'NotFoundException') return;

          if (!result) {
            if (!lastCodeRef.current) return;
            const now = Date.now();
            if (missingSinceRef.current === null) {
              missingSinceRef.current = now;
            } else if (now - missingSinceRef.current >= 700) {
              lastCodeRef.current = '';
              missingSinceRef.current = null;
            }
            return;
          }
          missingSinceRef.current = null;

          const code = result.getText().trim();
          if (code === lastCodeRef.current) return;
          lastCodeRef.current = code;
          if (!/^QR-DA-\d{3,}$/i.test(code)) {
            setMessage(english ? 'This code is not a Damascene Art product label.' : 'هذا الرمز ليس ملصق صنف من الفن الدمشقي.');
            return;
          }
          setMessage(english ? `Scanned ${code}` : `تم مسح ${code}`);
          onCodeRef.current(code);
        });
        if (disposed) controls.stop();
        else setCameraState('ready');
      } catch (error) {
        if (!disposed) {
          console.error('PosCameraScannerModal.startCamera: failed', { name: error?.name });
          setCameraState('error');
        }
      }
    }

    startCamera();
    return () => {
      disposed = true;
      controls?.stop();
      lastCodeRef.current = '';
      missingSinceRef.current = null;
      videoElement?.srcObject?.getTracks().forEach((track) => track.stop());
    };
  }, [english, isOpen]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={english ? 'Scan products with your camera' : 'مسح الأصناف بكاميرا الهاتف'}
      size="md"
      theme={theme}
      variant="approved-qr"
      dir={english ? 'ltr' : 'rtl'}
      closeLabel={english ? 'Close' : 'إغلاق'}
      footer={(
        <footer className={styles.footer}>
          <div className={styles.cameraRunningBar} aria-live="polite">
            <span>{english
              ? `Invoice: ${Number(totalUnits).toLocaleString('en-US')} ${Number(totalUnits) === 1 ? 'unit' : 'units'}`
              : `الفاتورة الحالية: ${Number(totalUnits).toLocaleString('en-US')} قطعة`}</span>
            <strong>{formatCameraCurrency(total, english)}</strong>
          </div>
          <Button fullWidth onClick={onClose}>{english ? 'Finish scanning and return to invoice' : 'إنهاء المسح والعودة للفاتورة'}</Button>
        </footer>
      )}
    >
      <div className={styles.content} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
        <div className={styles.cameraFrame}>
          <div className={styles.videoRegion}>
            <video ref={videoRef} className={styles.video} muted playsInline aria-label={english ? 'Live camera view' : 'عرض الكاميرا المباشر'} />
            {cameraState !== 'ready' ? (
              <div className={styles.cameraState} role={cameraState === 'error' || cameraState === 'unavailable' ? 'alert' : 'status'}>
                {cameraState === 'starting' ? <Camera size={23} aria-hidden="true" /> : <CircleAlert size={23} aria-hidden="true" />}
                <span>{cameraState === 'starting'
                  ? (english ? 'Starting camera…' : 'جارٍ تشغيل الكاميرا…')
                  : cameraState === 'unavailable'
                    ? (english ? 'Camera access is not available in this browser.' : 'الوصول للكاميرا غير متاح في هذا المتصفح.')
                    : (english ? 'Allow camera access and try again.' : 'اسمح بالوصول للكاميرا ثم أعد المحاولة.')}</span>
              </div>
            ) : <ScanLine className={styles.scanMark} size={26} aria-hidden="true" />}
          </div>
          <p className={styles.helper}>{english ? 'Keep the camera open to scan several product labels. The invoice updates after each valid scan.' : 'اترك الكاميرا مفتوحة لمسح عدة ملصقات، تتحدث الفاتورة بعد كل مسح صالح.'}</p>
        </div>
        {message ? <p className={styles.scanMessage} role="status">{message}</p> : null}
      </div>
    </Modal>
  );
}
