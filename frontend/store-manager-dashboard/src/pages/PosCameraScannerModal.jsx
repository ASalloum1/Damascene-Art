import { formatCurrency } from '../utils/formatters.js';
import { useEffect, useRef, useState } from 'react';
import { countWords } from '../../../shared/countWords.mjs';
import { Camera, CircleAlert, ScanLine } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import styles from './PosCameraScannerModal.module.css';
import { isStoreLabel, notStoreLabelMessage } from '../utils/scanPresentation.js';

const RETRYABLE_SCAN_ERRORS = new Set(['NotFoundException', 'ChecksumException', 'FormatException']);

export default function PosCameraScannerModal({ isOpen, onClose, onCode, total, totalUnits, english, theme }) {
  // The window draws its content one step after it opens, so the camera waits for the picture to stand in the page.
  const [videoElement, setVideoElement] = useState(null);
  const onCodeRef = useRef(onCode);
  const lastCodeRef = useRef('');
  const missingSinceRef = useRef(null);
  const [cameraState, setCameraState] = useState('starting');
  const [message, setMessage] = useState('');
  onCodeRef.current = onCode;

  useEffect(() => {
    if (!isOpen || !videoElement) return undefined;
    let disposed = false;
    let controls;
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
          if (!isStoreLabel(code)) {
            setMessage(notStoreLabelMessage(english));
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
      videoElement.srcObject?.getTracks().forEach((track) => track.stop());
    };
  }, [english, isOpen, videoElement]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={english ? 'Continuous Mobile Camera Scan' : 'مسح QR المتتالي بكاميرا الهاتف'}
      size="md"
      theme={theme}
      variant="approved-qr"
      dir={english ? 'ltr' : 'rtl'}
      closeLabel={english ? 'Close' : 'إغلاق'}
      footer={(
        <footer className={styles.footer}>
          <div className={styles.cameraRunningBar} aria-live="polite">
            <span>{english
              ? `Invoice: ${countWords('piece', totalUnits, 'en')}`
              : `الفاتورة الحالية: ${countWords('piece', totalUnits)}`}</span>
            <strong><bdi dir="ltr">{formatCurrency(total)}</bdi></strong>
          </div>
          <Button fullWidth onClick={onClose}>{english ? 'Done Scanning, Return to Invoice' : 'إنهاء المسح والعودة للفاتورة'}</Button>
        </footer>
      )}
    >
      <div className={styles.content} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
        <div className={styles.cameraFrame}>
          <div className={styles.videoRegion}>
            <video ref={setVideoElement} className={styles.video} muted playsInline aria-label={english ? 'Live camera view' : 'عرض الكاميرا المباشر'} />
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
